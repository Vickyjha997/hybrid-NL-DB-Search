/**
 * src/semantic/indexConversationSessions.js
 *
 * Summarize conversation sessions and store in pgvector for semantic search.
 *
 * Requirements:
 * - .env with GEMINI_API_KEY
 * - Prisma client at prisma/generated/prisma/index.js
 * - ConversationSessionVector table created in Postgres (see create_conversation_session_vector.sql)
 * - ChatSession and Chat tables with conversation data
 *
 * SETUP (First time only):
 * 1. Ensure pgvector extension is installed in PostgreSQL:
 *    CREATE EXTENSION IF NOT EXISTS vector;
 *
 * 2. Create the ConversationSessionVector table by running:
 *    psql -h your_host -U your_user -d your_database -f prisma/migrations/create_conversation_session_vector.sql
 *    OR copy/paste the SQL from prisma/migrations/create_conversation_session_vector.sql into your DB client
 *
 * Run using:
 *   node src/semantic/indexConversationSessions.js
 */

import pkg from "../../prisma/generated/prisma/index.js";
const { PrismaClient } = pkg;

import dotenv from "dotenv";
dotenv.config();

import { GoogleGenerativeAI } from "@google/generative-ai";

const prisma = new PrismaClient();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
  console.error("❌ ERROR: GEMINI_API_KEY missing in .env");
  process.exit(1);
}

console.log("🔑 Using Gemini API Key:", GEMINI_API_KEY.substring(0, 6) + "...");

// ----------------------------
// 1. GEMINI MODELS
// ----------------------------

const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
const embeddingModel = genAI.getGenerativeModel({ model: "text-embedding-004" });
const summaryModel = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });

// ----------------------------
// 2. GET EMBEDDING
// ----------------------------

async function getEmbedding(text) {
  if (!text || text.trim() === "") {
    return new Array(768).fill(0);
  }

  try {
    const result = await embeddingModel.embedContent(text);
    return result.embedding.values;
  } catch (err) {
    console.error("❌ Embedding error:", err?.response?.data ?? err.message ?? err);
    throw err;
  }
}

// ----------------------------
// 3. SUMMARIZE CONVERSATION
// ----------------------------

async function summarizeConversation(session, chats) {
  if (!chats || chats.length === 0) {
    return "No conversations in this session.";
  }

  // Build conversation text from all chats
  const conversationText = chats
    .map((chat, index) => {
      return `Question ${index + 1}: ${chat.question}\nAnswer ${index + 1}: ${chat.formatted_response || chat.raw_response || "No response"}`;
    })
    .join("\n\n");

  const prompt = `You are a conversation summarizer. Summarize the following conversation session concisely while capturing:
1. Main topics and themes discussed
2. Key questions asked by the user
3. Important information provided in responses
4. Any patterns or recurring interests

Keep the summary focused and informative (150-300 words). Use clear, natural language.

CONVERSATION:
${conversationText}

SUMMARY:`;

  try {
    const result = await summaryModel.generateContent(prompt);
    const response = result.response;
    const summary = response.text();
    return summary.trim();
  } catch (err) {
    console.error("❌ Summarization error:", err?.response?.data ?? err.message ?? err);
    // Fallback to a basic summary if summarization fails
    const firstQuestion = chats[0]?.question || "";
    const lastQuestion = chats[chats.length - 1]?.question || "";
    return `Conversation session with ${chats.length} exchanges. Topics include: ${firstQuestion.substring(0, 100)}... Last question: ${lastQuestion.substring(0, 100)}...`;
  }
}

// ----------------------------
// 4. CHECK IF ALREADY INDEXED
// ----------------------------

async function alreadyIndexed(session_id) {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT 1 FROM "ConversationSessionVector" WHERE session_id = $1 LIMIT 1`,
    session_id
  );
  return rows.length > 0;
}

// ----------------------------
// 5. REGISTER EMBEDDING IN DB
// ----------------------------

async function registerEmbedding(session_id, summary, embeddingArray) {
  // Escape vector literal
  const vectorLiteral = `'[${embeddingArray.join(",")}]'`;

  const sql = `
    INSERT INTO "ConversationSessionVector" (id, session_id, summary, embedding, created_at)
    VALUES (gen_random_uuid(), $1, $2, ${vectorLiteral}::vector, NOW())
  `;

  await prisma.$executeRawUnsafe(sql, session_id, summary);
}

// ----------------------------
// 6. UPDATE EXISTING EMBEDDING
// ----------------------------

async function updateEmbedding(session_id, summary, embeddingArray) {
  // Escape vector literal
  const vectorLiteral = `'[${embeddingArray.join(",")}]'`;

  const sql = `
    UPDATE "ConversationSessionVector"
    SET summary = $2, embedding = ${vectorLiteral}::vector
    WHERE session_id = $1
  `;

  await prisma.$executeRawUnsafe(sql, session_id, summary);
}

// ----------------------------
// 7. MAIN INDEXING FUNCTION
// ----------------------------

async function indexConversationSessions({ batchSize = 3, forceReindex = false } = {}) {
  console.log("🚀 Starting conversation session indexing...");

  // Fetch all chat sessions with their chats, ordered by creation date
  const sessions = await prisma.chatSession.findMany({
    include: {
      chats: {
        orderBy: {
          created_at: 'asc'
        }
      }
    },
    orderBy: {
      created_at: 'desc'
    }
  });

  console.log(`📊 Found ${sessions.length} conversation sessions to process`);

  let processed = 0;
  let indexed = 0;
  let skipped = 0;
  let errors = 0;

  // Process sessions in batches to avoid overwhelming the API
  for (let i = 0; i < sessions.length; i += batchSize) {
    const batch = sessions.slice(i, i + batchSize);
    
    await Promise.all(
      batch.map(async (session) => {
        try {
          const exists = await alreadyIndexed(session.session_id);

          if (exists && !forceReindex) {
            console.log(`⏭  Skipping (already indexed) session: ${session.session_id}`);
            skipped++;
            return;
          }

          // Skip sessions with no chats
          if (!session.chats || session.chats.length === 0) {
            console.log(`⏭  Skipping session with no chats: ${session.session_id}`);
            skipped++;
            return;
          }

          console.log(`📝 Processing session ${session.session_id} (${session.chats.length} chats)...`);

          // Summarize the conversation
          const summary = await summarizeConversation(session, session.chats);
          console.log(`✅ Summary generated for session ${session.session_id}`);

          // Create embedding from summary
          const embedding = await getEmbedding(summary);
          console.log(`✅ Embedding created for session ${session.session_id}`);

          // Store or update in ConversationSessionVector table
          // Only storing: session_id, summary, embedding (other data is in ChatSession table)
          if (exists && forceReindex) {
            await updateEmbedding(session.session_id, summary, embedding);
            console.log(`🔄 Updated session: ${session.session_id}`);
          } else {
            await registerEmbedding(session.session_id, summary, embedding);
            console.log(`✅ Indexed session: ${session.session_id}`);
          }

          indexed++;
          processed++;
        } catch (err) {
          console.error(`❌ Failed to process session ${session.session_id}:`, err.message);
          errors++;
          processed++;
        }
      })
    );

    // Small delay between batches to avoid rate limits
    if (i + batchSize < sessions.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  console.log("\n🎉 Conversation session indexing complete!");
  console.log(`📊 Stats:`);
  console.log(`   - Total sessions: ${sessions.length}`);
  console.log(`   - Processed: ${processed}`);
  console.log(`   - Indexed/Updated: ${indexed}`);
  console.log(`   - Skipped: ${skipped}`);
  console.log(`   - Errors: ${errors}`);
}

// ----------------------------
// 8. RUN THE INDEXER
// ----------------------------

(async () => {
  try {
    // You can pass options: { batchSize: 3, forceReindex: false }
    // - batchSize: number of sessions to process in parallel (default: 3)
    // - forceReindex: if true, will reindex already indexed sessions (default: false)
    await indexConversationSessions({ batchSize: 3, forceReindex: false });
  } catch (err) {
    console.error("❌ Indexer failed:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
})();

