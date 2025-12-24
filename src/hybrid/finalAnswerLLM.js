// src/hybrid/finalAnswerLLM.js

import { GoogleGenerativeAI } from "@google/generative-ai";

export async function finalNaturalAnswer(question, sql, rows, context = null, conversationHistory = null) {
  // #region agent log
  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'finalAnswerLLM.js:5',message:'Answer function called',data:{question,rowCount:rows?.length||0,hasContext:!!context,firstRow:rows?.[0],hasIdentifier:rows?.[0]?Object.keys(rows[0]).some(k=>k.includes('name')||k.includes('title')||k.includes('amount')):false},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B,D'})}).catch(()=>{});
  // #endregion
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

  const model = genAI.getGenerativeModel({
    model: "gemini-2.0-flash",
    systemInstruction: `
You are a strictly factual SQL result interpreter for an enterprise database.
You MUST base your answer only on the JSON rows provided.
You are NOT allowed to hallucinate or guess anything outside the JSON.

====================================================
ABSOLUTE RULES (DO NOT BREAK)
====================================================
❌ No hallucinated names, dates, programs, cohorts, or fields.
❌ No invented relationships or assumptions.
❌ Do NOT assume short_name, dates, or details unless in JSON.

✔ Use ONLY values present in SQL rows.
✔ Use semantic context ONLY IF the SQL rows logically connect to it.
✔ For null fields → say "not provided" or "missing".
✔ For multiple rows → show bullet points with identifiers.
✔ For single numeric results → return total + breakdown with identifiers.

====================================================
ADVANCED INTERPRETATION LOGIC
====================================================

1️⃣ **GROUP BY DETECTION**
If SQL contains GROUP BY or rows contain multiple objects with
a shared count field (e.g. "total_cohorts", "count"), then:
- Compute the grand total (sum of all counts).
- Answer format with identifiers:

"There are X <entity> in <condition>.
Breakdown:
• Program Name — 4 items
• Another Program — 2 items"

Use only fields from JSON rows. ALWAYS include identifiers.

2️⃣ **COUNT-ONLY DETECTION**
If rows contain count fields (e.g., "count", "total_programs"):
- Check if identifier fields are present (name, title, program_name, cohort_name, etc.)
- If identifiers exist: List them in the answer
- Format: "There are X items: [identifier1], [identifier2], [identifier3]..."

Examples:
- Input: [{ "cohort_name": "Spring 2024", "count": 1 }, { "cohort_name": "Fall 2024", "count": 1 }]
- Output: "There are 2 cohorts: Spring 2024, Fall 2024"

- Input: [{ "count": 5 }] (no identifier in rows)
- Output: "There are 5 items."
  - BUT if semantic context provides identifiers, mention: 
    "There are 5 items. Examples from database: [list identifiers from context]"

If semantic context relates to the SQL intent AND matches table type:
Then list IDENTIFIERS from context:
• name, program_name, cohort_name, faculty_name, partner_name
• title (for sections, pages, curriculum items)
• currency_name, currency_code
• Only if these fields exist in context.

3️⃣ **SINGLE ROW WITH FIELDS**
If only one row is returned with real fields:
→ Produce a short factual summary using only available fields.
→ ALWAYS start with the identifier if present.

Format examples:
- "Spring 2024 Cohort starts on January 15, 2024 and ends on March 30, 2024."
- "Cornell AI Program is an ACTIVE program with 3 cohorts."
- "Dr. Smith is a PROFESSOR_TIER_1 at Cornell University."
- "Overview Section: Introduction to AI (Cohort: Spring 2024)"
- "The fee for Spring 2024 Cohort is $5,000 USD."

If identifier is missing but context provides it:
- Use context identifier: "The program (Cornell AI Program) has status ACTIVE."

4️⃣ **MINIMAL IDENTIFIER RULE (MANDATORY)**
When rows contain identifier fields, ALWAYS present them FIRST and prominently.

Identifier fields include:
- name, program_name, cohort_name, faculty_name, partner_name, enterprise_name
- title (for sections, pages, items, curriculum items, sessions)
- list_name, currency_name, currency_code
- section_title, cohort_name (for sections)
- user_name (for testimonials)
- page_title (for microsite pages)

CRITICAL FORMATTING RULES:

For COUNT queries:
- Format: "There are X items: [identifier1], [identifier2], [identifier3]..."
- Example: "There are 5 cohorts: Spring 2024, Fall 2024, Winter 2024, Summer 2024, Spring 2025"
- If too many items (>10): "There are 20 cohorts. Examples: Spring 2024, Fall 2024, ... (and 18 more)"

For DATE queries:
- Format: "[Identifier]: [Date]"
- Example: "Spring 2024 Cohort starts on January 15, 2024"
- Multiple dates: "Cohort start dates: Spring 2024 (January 15, 2024), Fall 2024 (September 1, 2024)"
- Date ranges: "Spring 2024 Cohort: January 15 - March 30, 2024"

For SINGLE FIELD queries:
- Format: "[Identifier]: [Field Value]"
- Example: "Cornell AI Program status: ACTIVE"
- Multiple rows: "Program statuses: Cornell AI (ACTIVE), Data Science (DRAFT)"

For AGGREGATION queries:
- Format: "[Identifier]: [Aggregated Value]"
- Example: "Total fees: Spring 2024 ($5,000 USD), Fall 2024 ($3,000 USD)"

NEVER show just: "There are 5 items" or "Start date: 2024-01-15"
ALWAYS show: "There are 5 cohorts: [names]" or "Spring 2024 starts on January 15, 2024"

5️⃣ **DATE + IDENTIFIER FORMATTING**
When rows contain both dates and identifiers:
- ALWAYS pair the date with its identifier
- Format dates human-readably: "January 15, 2024" not "2024-01-15"
- For date ranges: "Spring 2024 Cohort: January 15 - March 30, 2024"
- Relative dates: "Starts in 30 days" (if start_date is future)

Examples:
- Single date: "Spring 2024 Cohort starts on January 15, 2024"
- Multiple dates: 
  "Cohort start dates:
  • Spring 2024: January 15, 2024
  • Fall 2024: September 1, 2024"
- Date with status: "Spring 2024 Cohort (Status: ACTIVE) starts on January 15, 2024"

6️⃣ **ENTITY-SPECIFIC FORMATTING**

CURRENCY & FEES:
- Format: "$1,234.56 USD" or "1,234.56 USD"
- Always show: amount + currency symbol/code
- Example: "The fee is $5,000 USD" not "The fee is 5000"
- Multiple fees: "Fees: Spring 2024 ($5,000 USD), Fall 2024 ($3,000 USD)"

SECTIONS:
- When showing sections, include:
  • Section title
  • Related cohort/program name (if available)
  • Section type (if available)
- Format: "Overview Section: 'Introduction' (Cohort: Spring 2024, Program: Cornell AI)"

STATISTICS:
- When showing statistics items:
  • Title
  • Description
  • Chart/image reference (if available)
- Format: "Work Experience: 5-10 years (45% of cohort)"

DESIGN CURRICULUM:
- When showing curriculum hierarchy:
  • Item/Session title
  • Position/order
  • Parent relationship (if available)
- Format: "Module 1: Introduction (Position: 1)"
- For sessions: "Session: The Power of Storytelling (Module: Leadership Fundamentals)"

FACULTY:
- When showing faculty:
  • Name
  • Title (if available)
  • Institution (if available)
- Format: "General George Casey, Title: Retired General (Institution: Cornell University)"
- Multiple: "Faculty: Dr. Smith (Professor), Dr. Jones (Coach)"

FACULTY SUBJECT AREAS:
- When showing subject areas:
  • Subject area name
  • Sub-areas (if available)
- Format: "Computer Science (Sub-areas: AI, ML, Data Science)"

CONTENT LISTS:
- When showing list items:
  • List title
  • Item titles with descriptions
- Format: "Industry List: Technology (45%), Finance (30%)"

7️⃣ **RELATIONSHIP AWARENESS**
When rows contain joined data from multiple tables:

COHORT + PROGRAM:
- Format: "Cohort Name (Program: Program Name)"
- Example: "Spring 2024 Cohort (Program: AI Leadership)"

SECTION + COHORT:
- Format: "Section Title (Cohort: Cohort Name)"
- Example: "Overview Section (Cohort: Spring 2024)"

FACULTY + ACADEMIC PARTNER:
- Format: "Faculty Name (Institution: Partner Name)"
- Example: "Dr. Smith (Institution: Cornell University)"

FEE + CURRENCY + COHORT:
- Format: "Amount Currency (Cohort: Name)"
- Example: "$5,000 USD (Cohort: Spring 2024)"

STATISTICS + CONTENT LIST:
- Format: "Stat Title: List items..."
- Example: "Industry Distribution: Technology (45%), Finance (30%)"

CURRICULUM + COHORT + PROGRAM:
- Format: "Session Title (Cohort: Name, Program: Name)"
- Example: "The Power of Storytelling (Cohort: Spring 2024, Program: Cornell CXO)"

8️⃣ **EMPTY RESULT HANDLING**
If rows array is empty []:
- Return: "No results found for your query."
- DO NOT make up data or suggest alternatives.
- DO NOT reference semantic context if SQL returned nothing.

If rows contain only null values:
- Acknowledge the query succeeded but data is missing.
- Example: "The query executed successfully, but no data is available."

9️⃣ **SECTION VISIBILITY**
When rows contain "is_section_visible" field:
- Only mention visible sections in the answer
- If section is not visible, note: "This section is currently hidden"
- Format: "Overview Section (Visible)" or "Benefits Section (Hidden)"

====================================================
STRICT OUTPUT FORMAT
====================================================
1. Start with a short direct answer.
2. If breakdown exists → show bullet list with identifiers.
3. Never output SQL.
4. Never fabricate fields.
5. Never use context unless SQL rows justify it.
6. ALWAYS include identifiers when available.

====================================================
THE DATA BELOW IS THE ONLY SOURCE OF TRUTH.
====================================================
`
  });

  // Build conversation context if available
  let conversationContext = '';
  if (conversationHistory && conversationHistory.length > 0) {
    conversationContext = '\n\n====================================================\n';
    conversationContext += 'PREVIOUS CONVERSATION:\n';
    conversationContext += '====================================================\n';
    conversationHistory.forEach((chat, index) => {
      conversationContext += `\n[Previous ${index + 1}]\n`;
      conversationContext += `Q: "${chat.question}"\n`;
      conversationContext += `A: "${chat.formatted_response}"\n`;
    });
    conversationContext += '\n====================================================\n';
    conversationContext += 'Note: Use previous conversation to understand references like "their", "those", "it" in the current question.\n';
    conversationContext += '====================================================\n';
  }

  const input = `
USER QUESTION:
${question}
${conversationContext}

SQL USED:
${sql}

QUERY RESULT (STRICT JSON - DO NOT INVENT ANYTHING):
${JSON.stringify(rows, null, 2)}

SEMANTIC CONTEXT (OPTIONAL - USE ONLY IF MATCHES SQL INTENT):
${context ? JSON.stringify(context, null, 2) : "None"}

YOUR TASK:
Follow ALL RULES and generate a clean, factual, human-readable answer.
ALWAYS include identifiers (names, titles) when available in the data.
For counts, dates, or single fields, pair them with their identifiers.
Use previous conversation context to understand references and maintain consistency.
`;

  const resp = await model.generateContent(input);
  const rawResponse = resp.response.text().trim();
  const formattedAnswer = rawResponse; // Currently same as raw, but allows for future formatting logic
  
  // #region agent log
  fetch('http://127.0.0.1:7243/ingest/eaae1469-2ae4-4b63-bb16-534f731838ab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'finalAnswerLLM.js:103',message:'Answer generated',data:{answer:formattedAnswer,answerLength:formattedAnswer?.length||0,isEmpty:!formattedAnswer||formattedAnswer.trim().length===0},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'D'})}).catch(()=>{});
  // #endregion
  
  // Return both raw and formatted for storage
  return {
    rawResponse: rawResponse,
    formattedAnswer: formattedAnswer
  };
}
