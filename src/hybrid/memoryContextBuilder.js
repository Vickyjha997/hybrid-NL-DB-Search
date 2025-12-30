// src/hybrid/memoryContextBuilder.js

import prismaPkg from "../../prisma/generated/prisma/index.js";
const { PrismaClient } = prismaPkg;
const prisma = new PrismaClient();

// Configuration
export const MAX_CONTEXT_CHATS = 5;

/**
 * Get conversation history for a session
 * @param {string} sessionId - Session ID
 * @param {number} limit - Maximum number of chats to retrieve (default: 10)
 * @param {string} username - Username for fallback lookup (optional)
 * @returns {Promise<Array>} Array of chat objects ordered by created_at DESC
 */
export async function getConversationHistory(sessionId, limit = MAX_CONTEXT_CHATS, username = null) {
  try {
    const chats = await prisma.chat.findMany({
      where: {
        session_id: sessionId
      },
      orderBy: {
        created_at: 'desc'
      },
      take: limit,
      select: {
        question: true,
        formatted_response: true,
        sql_query: true,
        created_at: true
      }
    });

    // If no history found for this session AND username is provided, try fallback:
    // Look for the most recent chat from the same user within the last 5 minutes
    if (chats.length === 0 && username) {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
      const fallbackChats = await prisma.chat.findMany({
        where: {
          username: username,
          created_at: {
            gte: fiveMinutesAgo
          }
        },
        orderBy: {
          created_at: 'desc'
        },
        take: limit,
        select: {
          question: true,
          formatted_response: true,
          sql_query: true,
          created_at: true
        }
      });

      if (fallbackChats.length > 0) {
        // Reverse to get chronological order (oldest first)
        return fallbackChats.reverse();
      }
    }

    // Reverse to get chronological order (oldest first)
    return chats.reverse();
  } catch (error) {
    console.error('Error retrieving conversation history:', error);
    return [];
  }
}

/**
 * Build context prompt from conversation history
 * @param {Array} conversationHistory - Array of chat objects
 * @param {string} currentQuestion - Current user question
 * @returns {string} Formatted context string for LLM
 */
export function buildContextPrompt(conversationHistory, currentQuestion) {
  if (!conversationHistory || conversationHistory.length === 0) {
    return '';
  }

  let context = '\n====================================================\n';
  context += 'PREVIOUS CONVERSATION CONTEXT:\n';
  context += '====================================================\n\n';

  conversationHistory.forEach((chat, index) => {
    context += `[Previous Question ${index + 1}]\n`;
    context += `Question: "${chat.question}"\n`;
    
    if (chat.formatted_response) {
      context += `Response: "${chat.formatted_response}"\n`;
    }
    
    if (chat.sql_query) {
      context += `SQL Used: ${chat.sql_query}\n`;
    }
    
    context += '---\n\n';
  });

  context += `CURRENT QUESTION: "${currentQuestion}"\n`;
  context += '\n====================================================\n';
  context += 'INSTRUCTIONS:\n';
  context += '- Use the previous conversation to understand context\n';
  context += '- If the current question references previous answers (e.g., "their", "those", "it"), use the context\n';
  context += '- Maintain consistency with previous responses\n';
  context += '====================================================\n';

  return context;
}

/**
 * Build a concise summary context for SQL generation
 * @param {Array} conversationHistory - Array of chat objects
 * @returns {string} Concise context summary
 */
export function buildSQLContext(conversationHistory) {
  if (!conversationHistory || conversationHistory.length === 0) {
    return '';
  }

  let context = '\nPREVIOUS QUERIES CONTEXT:\n';
  conversationHistory.forEach((chat, index) => {
    context += `${index + 1}. Question: "${chat.question}"\n`;
    if (chat.formatted_response) {
      context += `   Answer: "${chat.formatted_response}"\n`;
    }
    if (chat.sql_query) {
      context += `   SQL: ${chat.sql_query}\n`;
    }
    context += '\n';
  });
  
  // Emphasize the most recent entry for pronoun resolution
  const mostRecent = conversationHistory[conversationHistory.length - 1];
  if (mostRecent && mostRecent.formatted_response) {
    context += `\n🔴 MOST RECENT CONTEXT (USE THIS FOR PRONOUN RESOLUTION):\n`;
    context += `Question: "${mostRecent.question}"\n`;
    context += `Answer: "${mostRecent.formatted_response}"\n`;
    context += `\nIf the current question contains pronouns (he, she, they, it, his, her, their), the pronoun refers to the entity mentioned in the MOST RECENT answer above.\n`;
  }
  
  context += '\nIf the current question references previous results, use the context above to understand what entities were queried.\n';

  return context;
}

