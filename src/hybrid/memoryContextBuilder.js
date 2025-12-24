// src/hybrid/memoryContextBuilder.js

import prismaPkg from "../../prisma/generated/prisma/index.js";
const { PrismaClient } = prismaPkg;
const prisma = new PrismaClient();

// Configuration
const MAX_CONTEXT_CHATS = 10;

/**
 * Get conversation history for a session
 * @param {string} sessionId - Session ID
 * @param {number} limit - Maximum number of chats to retrieve (default: 10)
 * @returns {Promise<Array>} Array of chat objects ordered by created_at DESC
 */
export async function getConversationHistory(sessionId, limit = MAX_CONTEXT_CHATS) {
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
    context += `${index + 1}. "${chat.question}" → SQL: ${chat.sql_query || 'N/A'}\n`;
  });
  context += '\nIf the current question references previous results, use the context above to understand what entities were queried.\n';

  return context;
}

