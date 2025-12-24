// src/hybrid/hybridRouter.js

import express from "express";
import prismaPkg from "../../prisma/generated/prisma/index.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { schemaSummary } from "./schemaSummary.js";
import hydrateHit from "./hydrateHit.js";
import { validateSafeSQL } from "./sqlValidator.js";
import { parameterizeSQL } from "./sqlParameterizer.js";
import { finalNaturalAnswer } from "./finalAnswerLLM.js";
import { generateSessionId, getOrCreateSession, extendSession, storeChat } from "./sessionManager.js";
import { getConversationHistory, buildSQLContext } from "./memoryContextBuilder.js";
import { apiKeyAuth } from "../middleware/apiKeyAuth.js";

const { PrismaClient } = prismaPkg;
const prisma = new PrismaClient();

const router = express.Router();

// Apply API key authentication to all routes in this router
router.use(apiKeyAuth);

/* =====================================================
   GLOBAL FIX: Convert BigInt → Number, Date → ISO string recursively
===================================================== */
function convertBigInt(obj) {
  if (Array.isArray(obj)) {
    return obj.map(convertBigInt);
  } else if (obj instanceof Date) {
    return obj.toISOString();
  } else if (obj && typeof obj === "object") {
    const out = {};
    for (const key in obj) {
      const val = obj[key];
      if (val instanceof Date) {
        out[key] = val.toISOString();
      } else {
        out[key] =
          typeof val === "bigint"
            ? Number(val)
            : convertBigInt(val);
      }
    }
    return out;
  }
  return obj;
}

/* =====================================================
   GEMINI HELPERS
===================================================== */
function getModel(modelName, config = {}) {
  return new GoogleGenerativeAI(process.env.GEMINI_API_KEY).getGenerativeModel(
    {
      model: modelName,
      ...config
    }
  );
}

/* =====================================================
   0. ANALYZE QUESTION WITH THINKING (Confirmation Step)
===================================================== */
async function analyzeQuestionWithThinking(question, conversationContext = '') {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-pro",
  });

  const prompt = `You are a reasoning-first SQL assistant. Analyze the user's question and provide a structured analysis.

USER QUESTION: ${question}
${conversationContext ? `\nCONVERSATION CONTEXT:\n${conversationContext}\n` : ''}

SCHEMA SUMMARY:
${schemaSummary}

TASK:
1. Analyze the user's intent - what are they trying to find?
2. Identify any typos or spelling mistakes (e.g., "crnell" → "Cornell")
3. Make reasonable assumptions (e.g., if they ask about "CCXO Program", assume latest cohort)
4. Rephrase the question clearly
5. Explain how you will query the database

OUTPUT FORMAT (JSON):
{
  "analysis": "Brief analysis of what the user is asking for",
  "assumptions": ["Assumption 1", "Assumption 2"],
  "corrections": [{"original": "crnell", "corrected": "Cornell"}],
  "rephrasedQuestion": "Clear rephrased version of the question",
  "queryPlan": "How I will query the database to answer this"
}

Return ONLY valid JSON, no markdown.`;

  try {
    const requestOptions = {
      generationConfig: {
        thinkingConfig: {
          includeThoughts: true,
          thinkingBudget: -1
        }
      }
    };
    
    const response = await model.generateContent(prompt, requestOptions);

    let thoughts = "";
    let answer = "";

    // Extract thoughts and answer from response
    for (const candidate of response.response.candidates || []) {
      for (const part of candidate.content.parts || []) {
        if (part.text) {
          if (part.thought) {
            thoughts += part.text;
          } else {
            answer += part.text;
          }
        }
      }
    }

    // Parse JSON answer
    let analysisData;
    try {
      // Clean JSON if wrapped in markdown
      const cleanedAnswer = answer.replace(/```json|```/g, "").trim();
      analysisData = JSON.parse(cleanedAnswer);
    } catch (parseError) {
      // Fallback if JSON parsing fails
      analysisData = {
        analysis: answer || "Analyzing question...",
        assumptions: [],
        corrections: [],
        rephrasedQuestion: question,
        queryPlan: "Will generate SQL query based on schema"
      };
    }

    return {
      ...analysisData,
      thoughts: thoughts || "Thinking about the question..."
    };
  } catch (error) {
    console.error("Error in analyzeQuestionWithThinking:", error);
    return {
      analysis: "Analyzing your question...",
      assumptions: [],
      corrections: [],
      rephrasedQuestion: question,
      queryPlan: "Will generate SQL query",
      thoughts: "Processing..."
    };
  }
}

/* =====================================================
   1. GENERATE INITIAL SQL USING GEMINI WITH THINKING
===================================================== */
async function generateSQLLLM(question, conversationContext = '', thoughts = '') {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-pro",
  });

  const prompt = `
You are an expert PostgreSQL SQL generator for the Xite database.

ALLOWED SCHEMA (DO NOT DEVIATE)
Use ONLY the tables and columns described in the following schema.
All table and column names MUST:
- Match exactly the names from the schemaSummary.
- Be wrapped in double quotes, e.g. "Program", "name", "status".
SCHEMA SUMMARY:
${schemaSummary}
${conversationContext ? `\n${conversationContext}\n` : ''}

HUMAN-USABILITY: IDENTIFIERS (MANDATORY - NO EXCEPTIONS)
====================================================
CRITICAL RULE: The user is not a DB expert. 
Even if they ask for ONLY:
- A count ("how many", "number of")
- A date ("start date", "end date", "when")
- A single field (status, type, amount, description)
- An aggregation (sum, average, max, min)

YOU MUST ALWAYS include a human-friendly identifier column in the SELECT list.

IDENTIFIER MAPPING:
- Programs → "Program"."name" AS "program_name"
- Cohorts → "Cohort"."name" AS "cohort_name" (+ "Program"."name" if joined)
- Faculty → "Faculty"."name" AS "faculty_name" (+ "Faculty"."title" if available)
- Sections → section "title" field (+ "Cohort"."name" if available)
- Lists → "List"."name" AS "list_name"
- Currency → "Currency"."name" AS "currency_name" OR "Currency"."code"
- Fees → "Cohort"."name" AS "cohort_name" (via join)
- Academic Partners → "AcademicPartner"."name" AS "partner_name"
- Enterprises → "Enterprise"."name" AS "enterprise_name"
- Curriculum Items/Sessions → "title" field (+ related names if available)

EXAMPLES:

User: "How many cohorts?"
❌ WRONG: SELECT COUNT(*) FROM "Cohort"
✅ CORRECT: SELECT "Cohort"."name" AS "cohort_name", COUNT(*) AS "count" 
            FROM "Cohort" GROUP BY "Cohort"."name"

User: "Start dates"
❌ WRONG: SELECT "start_date" FROM "Cohort"
✅ CORRECT: SELECT "Cohort"."name" AS "cohort_name", "Cohort"."start_date" 
            FROM "Cohort"

User: "Program status"
❌ WRONG: SELECT "status" FROM "Program"
✅ CORRECT: SELECT "Program"."name" AS "program_name", "Program"."status" 
            FROM "Program"

User: "Total fees" or "programs with fees"
❌ WRONG: SELECT SUM("amount") FROM "CohortFee"
❌ WRONG: JOIN "CohortFee" ON "Cohort"."id" = "CohortFee"."id"
✅ CORRECT: SELECT "Program"."name" AS "program_name",
            "Cohort"."name" AS "cohort_name", 
            "CohortFee"."amount", "Currency"."symbol"
            FROM "CohortFee" 
            JOIN "_CohortToCohortFee" ON "_CohortToCohortFee"."B" = "CohortFee"."id"
            JOIN "Cohort" ON "_CohortToCohortFee"."A" = "Cohort"."id"
            JOIN "Program" ON "Cohort"."program_id" = "Program"."id"
            JOIN "Currency" ON "CohortFee"."currency_id" = "Currency"."id"
            
CRITICAL: CohortFee ↔ Cohort is MANY-TO-MANY. 
You MUST use the junction table "_CohortToCohortFee" with columns "A" (Cohort id) and "B" (CohortFee id).

THIS IS NOT OPTIONAL - EVERY QUERY MUST HAVE AN IDENTIFIER.

FUZZY TEXT MATCHING & TYPOS (OPTION A)
The user might type:
- Abbreviations (e.g. "cornell ai prog")
- Typos (e.g. "cornel cheif ai program")
- Partial names.

To handle this, whenever the user seems to refer to:
- Program names / cohort names / faculty names / academic partners,
you SHOULD:

1) Break the user question into lowercased keywords.
2) For each relevant table, use ILIKE and %keyword% on text-like columns:

Example fuzzy condition for a program search:
  WHERE
    "Program"."name" ILIKE '%cornell%'
 AND "Program"."short_name" ILIKE '%cornell%'
 AND "Program"."description" ILIKE '%cornell%'

You do NOT need to perfectly parse every keyword,
but you SHOULD use ILIKE on plausible text fields instead of exact equality.


STRICT ENUM RULES
PostgreSQL enums MUST be cast when compared, e.g.:

  "Program"."status" = 'ACTIVE'::"ProgramStatus"
  "Cohort"."status" = 'PLANNING'::"WorkStatus"
  "Faculty"."faculty_type" = 'COACH'::"FacultyType"

Do NOT compare enum columns without the proper cast.

STRICT SQL RULES
- Only generate SELECT statements.
- Use ONLY tables and columns described in schemaSummary.
- NEVER invent tables or columns.
- ALWAYS wrap identifiers (tables and columns) in double quotes.
- NEVER pluralize table names:
    "Program" ✅
    "Programs" ❌
- Do NOT include comments or markdown in the output.
- Output MUST be pure SQL.

============================================================
TASK
============================================================
User question:
${question}

Generate a single SELECT statement that:
- Is valid PostgreSQL.
- Obeys all rules above.
- MANDATORY: Includes at least one human-friendly identifier column 
  ("name"/"title"/"program_name"/"cohort_name"/etc) in the SELECT list.
- Even if the user only asks for a count, date, or single field, 
  you MUST include the identifier.
- For deep queries (curriculum, sessions, faculty), include identifiers 
  from all relevant levels (program name, cohort name, section title, etc.).
`;

  // Add analysis thoughts to context if available
  const enhancedPrompt = thoughts 
    ? `${prompt}\n\nANALYSIS FROM PREVIOUS STEP:\n${thoughts}\n\nUse this analysis to generate the SQL query.`
    : prompt;

  try {
    const sqlRequestOptions = {
      generationConfig: {
        thinkingConfig: {
          includeThoughts: true,
          thinkingBudget: -1
        }
      }
    };
    
    const response = await model.generateContent(enhancedPrompt, sqlRequestOptions);

    let sqlThoughts = "";
    let sql = "";

    // Extract thoughts and SQL from response
    for (const candidate of response.response.candidates || []) {
      for (const part of candidate.content.parts || []) {
        if (part.text) {
          if (part.thought) {
            sqlThoughts += part.text;
          } else {
            sql += part.text;
          }
        }
      }
    }

    sql = sql.trim();
    sql = sql.replace(/```sql|```/g, "").trim();
    
    return { sql, thoughts: sqlThoughts || "" };
  } catch (error) {
    console.error("Error in generateSQLLLM:", error);
    // Fallback to non-thinking model
    const fallbackModel = getModel("gemini-2.0-flash");
    const resp = await fallbackModel.generateContent(enhancedPrompt);
    let sql = resp.response.text().trim();
    sql = sql.replace(/```sql|```/g, "").trim();
    return { sql, thoughts: "" };
  }
}

/* =====================================================
   2. EXECUTE SQL (BigInt-safe)
===================================================== */
async function trySQL(sql) {
  console.log("\n====================================================");
  console.log("🟦 EXECUTING SQL:");
  console.log(sql);
  console.log("====================================================");

  try {
    validateSafeSQL(sql);

    const { sql: safeSQL, values } = parameterizeSQL(sql); // currently no-op

    const rows = await prisma.$queryRawUnsafe(safeSQL, ...values);

    console.log("\n🟩 RAW SQL RESULT ROW COUNT:", rows.length);

    const cleaned = convertBigInt(rows);

    console.log("\n🟩 CLEANED ROWS (BigInt → Number):");
    console.log(JSON.stringify(cleaned, null, 2));

    return { ok: true, rows: cleaned };
  } catch (err) {
    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:207',message:'SQL execution error',data:{error:err.message,sql:sql,stack:err.stack},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,C'})}).catch(()=>{});
    // #endregion
    console.error("\n❌ SQL ERROR:", err);
    return { ok: false, error: err.message };
  }
}

/* =====================================================
   3. PGVECTOR SEMANTIC FALLBACK
===================================================== */
async function getEmbedding(text) {
  const model = getModel("text-embedding-004");
  const result = await model.embedContent(text);
  return result.embedding.values;
}

async function vectorFallback(question, k = 5) {
  console.log("\n🟧 Running semantic fallback…");

  const emb = await getEmbedding(question);
  const vectorLiteral = `'[${emb.join(",")}]'`;

  const sql = `
    SELECT id, type, ref_id, content,
           (embedding <-> ${vectorLiteral}::vector) AS score
    FROM "semantic_index"
    ORDER BY embedding <-> ${vectorLiteral}::vector
    LIMIT ${k};
  `;

  console.log("\n🟧 Vector SQL:\n", sql);

  const rows = await prisma.$queryRawUnsafe(sql);

  console.log("\n🟧 VECTOR HITS:");
  console.log(JSON.stringify(rows, null, 2));

  return rows;
}

/* =====================================================
   4. REFINE SQL USING CONTEXT (semantic hits)
===================================================== */
async function refineSQLWithContext(question, contextJSON, conversationContext = '') {
  const model = getModel("gemini-2.0-flash");

  const prompt = `
You are an expert PostgreSQL SQL generator for the Xite database.
This is the SECOND-PASS SQL REWRITE using semantic context.

============================================================
YOUR INPUTS
============================================================
1) User question:
${question}
${conversationContext ? `\n${conversationContext}\n` : ''}

2) Semantic hydrated context (REAL matched records):
${contextJSON}

This context contains TRUE table rows: Program, Cohort, Faculty, etc.
USE THESE EXACT NAMES to fix:
- Spelling mistakes
- Abbreviations
- Partial names
- User shortcuts (e.g., "cornell ai program" → "Cornell Chief AI Officer Program")

============================================================
STRICT SCHEMA RULES (DO NOT BREAK)
============================================================
Use ONLY tables + columns from schemaSummary.
ALL identifiers MUST be double-quoted.
NO invented columns.
NO invented tables.

SCHEMA SUMMARY:
${schemaSummary}

============================================================
IDENTIFIER RULES (MANDATORY - NO EXCEPTIONS)
============================================================
CRITICAL: Even if user asks for ONLY counts, dates, or single fields,
YOU MUST ALWAYS include identifier columns in SELECT.

For each entity type, ALWAYS include:

Program:
  - "Program"."name" AS "program_name"
  - Even for: "how many programs", "program status", "program dates"

Cohort:
  - "Cohort"."name" AS "cohort_name"
  - When joined: also "Program"."name" AS "program_name"
  - Even for: "how many cohorts", "cohort start date", "cohort status"

Faculty:
  - "Faculty"."name" AS "faculty_name"
  - Include "Faculty"."title" if available
  - Even for: "faculty count", "faculty type"

Sections (all types):
  - Section "title" field
  - Related "Cohort"."name" AS "cohort_name" if available
  - Related "Program"."name" AS "program_name" if available
  - Even for: "section count", "section visibility"

Lists:
  - "List"."name" AS "list_name"
  - Even for: "list count"

Currency:
  - "Currency"."name" AS "currency_name" OR "Currency"."code" AS "currency_code"
  - Even for: "currency count"

Fees:
  - "Program"."name" AS "program_name" (via Cohort → Program join)
  - "Cohort"."name" AS "cohort_name" (via junction table join)
  - "CohortFee"."amount"
  - "Currency"."symbol" or "Currency"."code"
  - Even for: "fee amount", "total fees"
  - CRITICAL: Use junction table "_CohortToCohortFee" for many-to-many join:
    JOIN "_CohortToCohortFee" ON "_CohortToCohortFee"."B" = "CohortFee"."id"
    JOIN "Cohort" ON "_CohortToCohortFee"."A" = "Cohort"."id"

Academic Partners:
  - "AcademicPartner"."name" AS "partner_name"
  - Even for: "partner count"

Enterprises:
  - "Enterprise"."name" AS "enterprise_name"
  - Even for: "enterprise count"

Curriculum Items/Sessions:
  - "title" field
  - Related cohort/program names if available
  - Even for: "curriculum count", "session count"

Microsite Pages:
  - "MicrositePages"."title" AS "page_title"
  - Related cohort/program names if available

Counts:
  - If returning a COUNT for a specific entity,
    ALWAYS also return that entity's identifier ("name" or "title")
  - Use GROUP BY to show breakdown by identifier

Dates:
  - If returning dates, ALWAYS include the entity's identifier
  - Format: SELECT "entity_name", "date_field"
  - CRITICAL: When comparing dates with string literals, you MUST cast to date:
    WHERE "Cohort"."start_date" = '2026-02-21'::date
    WHERE "Cohort"."start_date" >= '2026-01-01'::date
    WHERE "Cohort"."end_date" <= '2026-12-31'::date
  - For NOW() comparisons: WHERE "Cohort"."start_date" >= NOW()::date or CURRENT_DATE

DO NOT return IDs unless absolutely required (avoid them).
NEVER return only counts, dates, or single fields without identifiers.

============================================================
FUZZY + EXACT MATCHING
============================================================
You may:
- Use ILIKE '%keyword%' on ANY text column.
- Prefer using EXACT correct names found in semantic context.

Example:
User: "cornel ai program"
Context: "Cornell Chief AI Officer Program"

→ YOU MUST use:
  "Program"."name" ILIKE '%Cornell Chief AI Officer Program%'

============================================================
ENUM RULES
============================================================
When comparing enums, ALWAYS cast:
  "Program"."status" = 'ACTIVE'::"ProgramStatus"

============================================================
OUTPUT RULES
============================================================
- ONE clean SELECT statement only.
- No markdown, no extra explanation.
- Must return a human-usable result.
- Include at least ONE name column as identifier.
- NEVER hallucinate tables or columns.

============================================================
GENERATE THE FINAL SQL NOW
============================================================
Produce a single valid SQL SELECT statement.
`;

  const resp = await model.generateContent(prompt);
  let refinedSQL = resp.response.text().trim();
  refinedSQL = refinedSQL.replace(/```sql|```/g, "").trim();
  return refinedSQL;
}

/* =====================================================
   5. ANALYZE QUESTION ENDPOINT (Confirmation Step)
===================================================== */
router.post("/analyze", async (req, res) => {
  try {
    const { question, session_id, stream } = req.body;

    if (!question) {
      return res.status(400).json({ error: "Missing question" });
    }

    const sessionId = session_id || generateSessionId();
    const username = 'john';

    try {
      await getOrCreateSession(sessionId, username);
    } catch (sessionError) {
      console.error('Session management error (continuing anyway):', sessionError);
    }

    // Get conversation history for context
    let conversationHistory = [];
    let sqlContext = '';
    try {
      conversationHistory = await getConversationHistory(sessionId);
      sqlContext = buildSQLContext(conversationHistory);
    } catch (contextError) {
      console.error('Context retrieval error (continuing anyway):', contextError);
    }

    console.log("\n🔍 Analyzing question with thinking:", question);

    // If streaming requested, use streaming endpoint
    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({
        model: "gemini-2.5-pro",
      });

      const prompt = `You are a reasoning-first SQL assistant. Analyze the user's question and provide a structured analysis.

USER QUESTION: ${question}
${sqlContext ? `\nCONVERSATION CONTEXT:\n${sqlContext}\n` : ''}

SCHEMA SUMMARY:
${schemaSummary}

TASK:
1. Analyze the user's intent - what are they trying to find?
2. Identify any typos or spelling mistakes (e.g., "crnell" → "Cornell")
3. Make reasonable assumptions (e.g., if they ask about "CCXO Program", assume latest cohort)
4. Rephrase the question clearly
5. Explain how you will query the database

OUTPUT FORMAT (JSON):
{
  "analysis": "Brief analysis of what the user is asking for",
  "assumptions": ["Assumption 1", "Assumption 2"],
  "corrections": [{"original": "crnell", "corrected": "Cornell"}],
  "rephrasedQuestion": "Clear rephrased version of the question",
  "queryPlan": "How I will query the database to answer this"
}

Return ONLY valid JSON, no markdown.`;

      try {
        const streamRequestOptions = {
          generationConfig: {
            thinkingConfig: {
              includeThoughts: true,
              thinkingBudget: -1
            }
          }
        };
        
        const streamResult = await model.generateContentStream(prompt, streamRequestOptions);

        let thoughts = "";
        let answer = "";

        // @google/generative-ai SDK returns { stream: AsyncGenerator, response: Promise }
        const stream = streamResult.stream;

        for await (const chunk of stream) {
          for (const candidate of chunk.candidates || []) {
            for (const part of candidate.content.parts || []) {
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:917',message:'Part structure check',data:{hasText:!!part.text,hasThought:!!part.thought,partKeys:Object.keys(part),thoughtValue:part.thought,textPreview:part.text?.substring(0,30)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
              // #endregion
              if (part.text) {
                // For analysis: Send ALL chunks as thoughts to show incremental streaming
                // This matches user's example where thoughts appear character by character
                // We'll parse the final JSON at the end
                if (part.thought) {
                  // Explicit thought from Gemini
                  thoughts += part.text;
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:665',message:'Writing analysis thought chunk (explicit)',data:{textLength:part.text.length,accumulatedLength:thoughts.length,textPreview:part.text.substring(0,50)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
                  // #endregion
                  res.write(`event: thought\ndata: ${JSON.stringify(part.text)}\n\n`);
                  if (res.flush) res.flush();
                } else {
                  // All other text chunks - send as thoughts for incremental display
                  // This includes JSON chunks which will show the analysis being built
                  thoughts += part.text;
                  answer += part.text; // Also accumulate for final parsing
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:672',message:'Writing analysis thought chunk (all chunks)',data:{textLength:part.text.length,accumulatedLength:thoughts.length,textPreview:part.text.substring(0,50)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
                  // #endregion
                  res.write(`event: thought\ndata: ${JSON.stringify(part.text)}\n\n`);
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:675',message:'Analysis thought chunk written and flushed',data:{textLength:part.text.length,flushed:true},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
                  // #endregion
                  if (res.flush) res.flush();
                }
              }
            }
          }
        }

        // Parse final JSON
        let analysisData;
        try {
          const cleanedAnswer = answer.replace(/```json|```/g, "").trim();
          analysisData = JSON.parse(cleanedAnswer);
        } catch (parseError) {
          analysisData = {
            analysis: answer || "Analyzing question...",
            assumptions: [],
            corrections: [],
            rephrasedQuestion: question,
            queryPlan: "Will generate SQL query based on schema"
          };
        }

        res.write(`event: complete\ndata: ${JSON.stringify({ analysis: { ...analysisData, thoughts }, session_id: sessionId })}\n\n`);
        res.end();
      } catch (streamError) {
        console.error("Streaming error:", streamError);
        res.write(`event: error\ndata: ${JSON.stringify(streamError.message)}\n\n`);
        res.end();
      }
    } else {
      // Non-streaming response
      const analysis = await analyzeQuestionWithThinking(question, sqlContext);
      return res.json({
        analysis,
        session_id: sessionId,
      });
    }
  } catch (err) {
    console.error("❌ Analyze endpoint error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

/* =====================================================
   6. MAIN HYBRID ROUTE (Updated with Thinking)
===================================================== */

router.post("/search", async (req, res) => {
  try {
    const { question, session_id, stream } = req.body;

    if (!question) {
      return res.status(400).json({ error: "Missing question" });
    }

    // Session management
    const sessionId = session_id || generateSessionId();
    const username = 'john'; // Hardcoded as per requirements
    
    try {
      await getOrCreateSession(sessionId, username);
    } catch (sessionError) {
      console.error('Session management error (continuing anyway):', sessionError);
    }

    // Get conversation history for context
    let conversationHistory = [];
    let sqlContext = '';
    try {
      conversationHistory = await getConversationHistory(sessionId);
      sqlContext = buildSQLContext(conversationHistory);
    } catch (contextError) {
      console.error('Context retrieval error (continuing anyway):', contextError);
    }

    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:398',message:'Question received',data:{question,isFeeQuestion:question.toLowerCase().includes('fee')||question.toLowerCase().includes('fees'),sessionId,hasHistory:conversationHistory.length>0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B,C'})}).catch(()=>{});
    // #endregion

    console.log("\n====================================================");
    console.log("📝 Incoming Question:", question);
    console.log("🔑 Session ID:", sessionId);
    console.log("📚 Conversation History Length:", conversationHistory.length);
    console.log("====================================================");

    // If streaming requested, use streaming endpoint
    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      try {
        const analysisThoughts = req.body.analysisThoughts || '';
        
        // Stream SQL generation with thinking
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({
          model: "gemini-2.5-pro",
        });

        const prompt = `
You are an expert PostgreSQL SQL generator for the Xite database.

ALLOWED SCHEMA (DO NOT DEVIATE)
Use ONLY the tables and columns described in the following schema.
All table and column names MUST:
- Match exactly the names from the schemaSummary.
- Be wrapped in double quotes, e.g. "Program", "name", "status".
SCHEMA SUMMARY:
${schemaSummary}
${sqlContext ? `\n${sqlContext}\n` : ''}

HUMAN-USABILITY: IDENTIFIERS (MANDATORY - NO EXCEPTIONS)
====================================================
CRITICAL RULE: The user is not a DB expert. 
Even if they ask for ONLY:
- A count ("how many", "number of")
- A date ("start date", "end date", "when")
- A single field (status, type, amount, description)
- An aggregation (sum, average, max, min)

YOU MUST ALWAYS include a human-friendly identifier column in the SELECT list.

IDENTIFIER MAPPING:
- Programs → "Program"."name" AS "program_name"
- Cohorts → "Cohort"."name" AS "cohort_name" (+ "Program"."name" if joined)
- Faculty → "Faculty"."name" AS "faculty_name" (+ "Faculty"."title" if available)
- Sections → section "title" field (+ "Cohort"."name" if available)
- Lists → "List"."name" AS "list_name"
- Currency → "Currency"."name" AS "currency_name" OR "Currency"."code"
- Fees → "Cohort"."name" AS "cohort_name" (via join)
- Academic Partners → "AcademicPartner"."name" AS "partner_name"
- Enterprises → "Enterprise"."name" AS "enterprise_name"
- Curriculum Items/Sessions → "title" field (+ related names if available)

EXAMPLES:

User: "How many cohorts?"
❌ WRONG: SELECT COUNT(*) FROM "Cohort"
✅ CORRECT: SELECT "Cohort"."name" AS "cohort_name", COUNT(*) AS "count" 
            FROM "Cohort" GROUP BY "Cohort"."name"

User: "Start dates"
❌ WRONG: SELECT "start_date" FROM "Cohort"
✅ CORRECT: SELECT "Cohort"."name" AS "cohort_name", "Cohort"."start_date" 
            FROM "Cohort"

User: "Program status"
❌ WRONG: SELECT "status" FROM "Program"
✅ CORRECT: SELECT "Program"."name" AS "program_name", "Program"."status" 
            FROM "Program"

User: "Total fees" or "programs with fees"
❌ WRONG: SELECT SUM("amount") FROM "CohortFee"
❌ WRONG: JOIN "CohortFee" ON "Cohort"."id" = "CohortFee"."id"
✅ CORRECT: SELECT "Program"."name" AS "program_name",
            "Cohort"."name" AS "cohort_name", 
            "CohortFee"."amount", "Currency"."symbol"
            FROM "CohortFee" 
            JOIN "_CohortToCohortFee" ON "_CohortToCohortFee"."B" = "CohortFee"."id"
            JOIN "Cohort" ON "_CohortToCohortFee"."A" = "Cohort"."id"
            JOIN "Program" ON "Cohort"."program_id" = "Program"."id"
            JOIN "Currency" ON "CohortFee"."currency_id" = "Currency"."id"
            
CRITICAL: CohortFee ↔ Cohort is MANY-TO-MANY. 
You MUST use the junction table "_CohortToCohortFee" with columns "A" (Cohort id) and "B" (CohortFee id).

THIS IS NOT OPTIONAL - EVERY QUERY MUST HAVE AN IDENTIFIER.

FUZZY TEXT MATCHING & TYPOS (OPTION A)
The user might type:
- Abbreviations (e.g. "cornell ai prog")
- Typos (e.g. "cornel cheif ai program")
- Partial names.

To handle this, whenever the user seems to refer to:
- Program names / cohort names / faculty names / academic partners,
you SHOULD:

1) Break the user question into lowercased keywords.
2) For each relevant table, use ILIKE and %keyword% on text-like columns:

Example fuzzy condition for a program search:
  WHERE
    "Program"."name" ILIKE '%cornell%'
 AND "Program"."short_name" ILIKE '%cornell%'
 AND "Program"."description" ILIKE '%cornell%'

You do NOT need to perfectly parse every keyword,
but you SHOULD use ILIKE on plausible text fields instead of exact equality.


STRICT ENUM RULES
PostgreSQL enums MUST be cast when compared, e.g.:

  "Program"."status" = 'ACTIVE'::"ProgramStatus"
  "Cohort"."status" = 'PLANNING'::"WorkStatus"
  "Faculty"."faculty_type" = 'COACH'::"FacultyType"

Do NOT compare enum columns without the proper cast.

STRICT SQL RULES
- Only generate SELECT statements.
- Use ONLY tables and columns described in schemaSummary.
- NEVER invent tables or columns.
- ALWAYS wrap identifiers (tables and columns) in double quotes.
- NEVER pluralize table names:
    "Program" ✅
    "Programs" ❌
- Do NOT include comments or markdown in the output.
- Output MUST be pure SQL.

============================================================
TASK
============================================================
User question:
${question}
${analysisThoughts ? `\n\nANALYSIS FROM PREVIOUS STEP:\n${analysisThoughts}\n\nUse this analysis to generate the SQL query.` : ''}

Generate a single SELECT statement that:
- Is valid PostgreSQL.
- Obeys all rules above.
- MANDATORY: Includes at least one human-friendly identifier column 
  ("name"/"title"/"program_name"/"cohort_name"/etc) in the SELECT list.
- Even if the user only asks for a count, date, or single field, 
  you MUST include the identifier.
- For deep queries (curriculum, sessions, faculty), include identifiers 
  from all relevant levels (program name, cohort name, section title, etc.).
`;

        const streamRequestOptions = {
          generationConfig: {
            thinkingConfig: {
              includeThoughts: true,
              thinkingBudget: -1
            }
          }
        };
        
        const streamResult = await model.generateContentStream(prompt, streamRequestOptions);
        const stream = streamResult.stream;

        let sqlThoughts = "";
        let sql = "";

        for await (const chunk of stream) {
          // #region agent log
          fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:908',message:'Stream chunk received',data:{hasCandidates:!!chunk.candidates,candidateCount:chunk.candidates?.length||0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B'})}).catch(()=>{});
          // #endregion
          for (const candidate of chunk.candidates || []) {
            for (const part of candidate.content.parts || []) {
              // #region agent log
              fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:917',message:'Part structure check',data:{hasText:!!part.text,hasThought:!!part.thought,partKeys:Object.keys(part),thoughtValue:part.thought,textPreview:part.text?.substring(0,30)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
              // #endregion
              if (part.text) {
                // Check if it's a thought - Gemini might use different property names
                const isThought = part.thought === true || part.thought === 'true' || part.isThought === true || 
                                  (part.metadata && part.metadata.isThought) || 
                                  (candidate.content && candidate.content.role === 'model' && part.text && !part.text.trim().toUpperCase().startsWith('SELECT'));
                
                // #region agent log
                fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:925',message:'Thought detection',data:{isThought,partThought:part.thought,textStartsWithSelect:part.text.trim().toUpperCase().startsWith('SELECT'),textLength:part.text.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'})}).catch(()=>{});
                // #endregion
                
                if (isThought) {
                  sqlThoughts += part.text;
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:932',message:'Writing thought chunk',data:{textLength:part.text.length,accumulatedLength:sqlThoughts.length,textPreview:part.text.substring(0,50)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B'})}).catch(()=>{});
                  // #endregion
                  res.write(`event: sqlThought\ndata: ${JSON.stringify(part.text)}\n\n`);
                  // Force flush to ensure chunk is sent immediately
                  if (res.flush) res.flush();
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:937',message:'Thought chunk written and flushed',data:{textLength:part.text.length,flushed:true},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
                  // #endregion
                } else {
                  sql += part.text;
                  // #region agent log
                  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:941',message:'Writing SQL chunk',data:{textLength:part.text.length,accumulatedLength:sql.length,textPreview:part.text.substring(0,50)},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B'})}).catch(()=>{});
                  // #endregion
                  res.write(`event: sqlChunk\ndata: ${JSON.stringify(part.text)}\n\n`);
                  if (res.flush) res.flush();
                }
              }
            }
          }
        }

        sql = sql.trim();
        sql = sql.replace(/```sql|```/g, "").trim();
        sql = sql.replace(/;$/, "");

        // Execute SQL
        const sqlResult = await trySQL(sql);

        if (sqlResult.ok && sqlResult.rows.length > 0) {
          const cleaned = sqlResult.rows;
          const answerResult = await finalNaturalAnswer(
            question,
            sql,
            cleaned,
            null,
            conversationHistory
          );

          const answer = typeof answerResult === 'string' ? answerResult : answerResult.formattedAnswer;
          const rawResponse = typeof answerResult === 'string' ? answer : answerResult.rawResponse;

          // Store chat
          try {
            const thoughts = { sqlGeneration: sqlThoughts };
            await storeChat(sessionId, question, rawResponse, answer, sql, username, thoughts);
            await extendSession(sessionId);
          } catch (storageError) {
            console.error('Error storing chat (continuing anyway):', storageError);
          }

          res.write(`event: complete\ndata: ${JSON.stringify({ sql, answer, session_id: sessionId, thoughts: { sqlGeneration: sqlThoughts } })}\n\n`);
        res.end();
        return;
        }

        // Fallback to semantic search if SQL failed
        res.write(`event: status\ndata: ${JSON.stringify('SQL returned no results, using semantic fallback...')}\n\n`);
        if (res.flush) res.flush();
        
        const vectorHits = await vectorFallback(question);
        const strong = vectorHits.filter((h) => h.score < 1.5);

        if (strong.length === 0) {
          const noResultAnswer = "I couldn't find anything relevant for your question.";
          try {
            await storeChat(sessionId, question, null, noResultAnswer, null, username);
            await extendSession(sessionId);
          } catch (storageError) {
            console.error('Error storing chat (continuing anyway):', storageError);
          }
          
          res.write(`event: complete\ndata: ${JSON.stringify({ answer: noResultAnswer, session_id: sessionId })}\n\n`);
          res.end();
          return;
        }

        const hydrated = [];
        for (const hit of strong) {
          const obj = await hydrateHit(hit, prisma);
          hydrated.push(obj);
        }

        const contextJSON = JSON.stringify(convertBigInt(hydrated), null, 2);
        let refinedSQL = await refineSQLWithContext(question, contextJSON, sqlContext);
        refinedSQL = refinedSQL.replace(/;$/, "");

        const refinedResult = await trySQL(refinedSQL);
        const cleanedRefinedRows = refinedResult.ok ? refinedResult.rows : [];

        const answerResult = await finalNaturalAnswer(
          question,
          refinedSQL,
          cleanedRefinedRows,
          hydrated,
          conversationHistory
        );

        const answer = typeof answerResult === 'string' ? answerResult : answerResult.formattedAnswer;
        const rawResponse = typeof answerResult === 'string' ? answer : answerResult.rawResponse;

        try {
          const thoughts = { sqlGeneration: sqlThoughts };
          await storeChat(sessionId, question, rawResponse, answer, refinedSQL, username, thoughts);
          await extendSession(sessionId);
        } catch (storageError) {
          console.error('Error storing chat (continuing anyway):', storageError);
        }

        res.write(`event: complete\ndata: ${JSON.stringify({ refinedSQL, answer, session_id: sessionId, thoughts: { sqlGeneration: sqlThoughts } })}\n\n`);
        res.end();
        return;
      } catch (streamError) {
        console.error("Streaming error:", streamError);
        res.write(`event: error\ndata: ${JSON.stringify(streamError.message)}\n\n`);
        res.end();
        return;
      }
    }

    /* -------- STEP 1: INITIAL SQL FROM LLM WITH THINKING -------- */
    // Check if we have analysis thoughts from confirmation step
    const analysisThoughts = req.body.analysisThoughts || '';
    const sqlGenerationResult = await generateSQLLLM(question, sqlContext, analysisThoughts);
    let firstSQL = sqlGenerationResult.sql || '';
    const sqlGenerationThoughts = sqlGenerationResult.thoughts || '';
    firstSQL = firstSQL.replace(/;$/, "");

    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:409',message:'SQL generated',data:{sql:firstSQL,containsCohortFee:firstSQL.toLowerCase().includes('cohortfee'),containsJoin:firstSQL.toLowerCase().includes('join')},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,C'})}).catch(()=>{});
    // #endregion

    console.log("\n🟦 LLM SQL Attempt:");
    console.log(firstSQL);

    const sqlResult = await trySQL(firstSQL);

    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:415',message:'SQL execution result',data:{ok:sqlResult.ok,rowCount:sqlResult.rows?.length||0,hasError:!!sqlResult.error,error:sqlResult.error,firstRowKeys:sqlResult.rows?.[0]?Object.keys(sqlResult.rows[0]):[],hasIdentifier:sqlResult.rows?.[0]?Object.keys(sqlResult.rows[0]).some(k=>k.includes('name')||k.includes('title')):false},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B,C'})}).catch(()=>{});
    // #endregion

    /* -------- STEP 2: DIRECT SQL SUCCESS -------- */
    if (sqlResult.ok && sqlResult.rows.length > 0) {
      const cleaned = sqlResult.rows;

      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:418',message:'Before answer generation',data:{rowCount:cleaned.length,firstRow:cleaned[0],hasIdentifier:cleaned[0]?Object.keys(cleaned[0]).some(k=>k.includes('name')||k.includes('title')):false},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B,D'})}).catch(()=>{});
      // #endregion

      const answerResult = await finalNaturalAnswer(
        question,
        firstSQL,
        cleaned,
        null,
        conversationHistory
      );

      // Handle new return format {rawResponse, formattedAnswer}
      const answer = typeof answerResult === 'string' ? answerResult : answerResult.formattedAnswer;
      const rawResponse = typeof answerResult === 'string' ? answer : answerResult.rawResponse;

      // Store chat in database
      try {
        const thoughts = {
          sqlGeneration: sqlGenerationThoughts
        };
        await storeChat(sessionId, question, rawResponse, answer, firstSQL, username, thoughts);
        await extendSession(sessionId);
      } catch (storageError) {
        console.error('Error storing chat (continuing anyway):', storageError);
      }

      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:421',message:'Answer generated',data:{answer,answerLength:answer?.length||0,isEmpty:!answer||answer.trim().length===0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'D'})}).catch(()=>{});
      // #endregion

      return res.json({
        sql: firstSQL,
        answer,
        session_id: sessionId,
        thoughts: {
          sqlGeneration: sqlGenerationThoughts
        }
      });
    }

    console.log("\n⚠️ Direct SQL failed or returned no rows → Using semantic fallback");

    /* -------- STEP 3: SEMANTIC VECTOR SEARCH -------- */
    const vectorHits = await vectorFallback(question);
    const strong = vectorHits.filter((h) => h.score < 1.5);

    if (strong.length === 0) {
      const noResultAnswer = "I couldn't find anything relevant for your question.";
      
      // Store chat even for no results
      try {
        await storeChat(sessionId, question, null, noResultAnswer, null, username);
        await extendSession(sessionId);
      } catch (storageError) {
        console.error('Error storing chat (continuing anyway):', storageError);
      }
      
      return res.json({
        answer: noResultAnswer,
        session_id: sessionId,
      });
    }

    const hydrated = [];
    for (const hit of strong) {
      const obj = await hydrateHit(hit, prisma);
      hydrated.push(obj);
      console.log("\n💧 HYDRATED OBJECT:");
      console.log(JSON.stringify(obj, null, 2));
    }

    const contextJSON = JSON.stringify(convertBigInt(hydrated), null, 2);

    /* -------- STEP 4: REFINED SQL WITH CONTEXT -------- */
    let refinedSQL = await refineSQLWithContext(question, contextJSON, sqlContext);
    refinedSQL = refinedSQL.replace(/;$/, "");

    console.log("\n🟧 Refined SQL:");
    console.log(refinedSQL);

    const refinedResult = await trySQL(refinedSQL);
    const cleanedRefinedRows = refinedResult.ok ? refinedResult.rows : [];

    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:463',message:'Refined SQL result',data:{ok:refinedResult.ok,rowCount:cleanedRefinedRows.length,firstRow:cleanedRefinedRows[0],hasIdentifier:cleanedRefinedRows[0]?Object.keys(cleanedRefinedRows[0]).some(k=>k.includes('name')||k.includes('title')):false},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B,C'})}).catch(()=>{});
    // #endregion

    console.log("\n🟩 CLEANED REFINED SQL ROWS:");
    console.log(JSON.stringify(cleanedRefinedRows, null, 2));

    const answerResult = await finalNaturalAnswer(
      question,
      refinedSQL,
      cleanedRefinedRows,
      hydrated,
      conversationHistory
    );

    // Handle new return format {rawResponse, formattedAnswer}
    const answer = typeof answerResult === 'string' ? answerResult : answerResult.formattedAnswer;
    const rawResponse = typeof answerResult === 'string' ? answer : answerResult.rawResponse;

    // Store chat in database
    try {
      const thoughts = {
        sqlGeneration: sqlGenerationThoughts
      };
      await storeChat(sessionId, question, rawResponse, answer, refinedSQL, username, thoughts);
      await extendSession(sessionId);
    } catch (storageError) {
      console.error('Error storing chat (continuing anyway):', storageError);
    }

    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:469',message:'Final answer from refined SQL',data:{answer,answerLength:answer?.length||0,isEmpty:!answer||answer.trim().length===0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'D'})}).catch(()=>{});
    // #endregion

    return res.json({
      refinedSQL,
      answer,
      session_id: sessionId,
      thoughts: {
        sqlGeneration: sqlGenerationThoughts
      }
    });
  } catch (err) {
    // #region agent log
    fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'hybridRouter.js:480',message:'Error caught',data:{error:err.message,stack:err.stack},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,C'})}).catch(()=>{});
    // #endregion
    console.error("❌ Router error:", err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
