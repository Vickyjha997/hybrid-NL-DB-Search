// src/hybrid/sessionManager.js

import crypto from 'crypto';
import prismaPkg from "../../prisma/generated/prisma/index.js";
const { PrismaClient } = prismaPkg;
const prisma = new PrismaClient();

// Configuration
const SESSION_TIMEOUT_MINUTES = 10;
const DEFAULT_USERNAME = 'vicky';

/**
 * Generate a unique session ID (UUID v4)
 * @returns {string} UUID v4 session ID
 */
export function generateSessionId() {
  return crypto.randomUUID();
}

/**
 * Check if a session is valid (exists and not expired)
 * @param {Object} session - ChatSession object
 * @returns {boolean} True if session is valid
 */
export function isSessionValid(session) {
  if (!session) return false;
  const now = new Date();
  return now < new Date(session.expires_at);
}

/**
 * Get existing session or create a new one
 * @param {string} sessionId - Session ID
 * @param {string} username - Username (default: 'john')
 * @returns {Promise<Object>} ChatSession object
 */
export async function getOrCreateSession(sessionId, username = DEFAULT_USERNAME) {
  try {
    // Try to find existing session
    const existingSession = await prisma.chatSession.findUnique({
      where: { session_id: sessionId }
    });

    // If session exists and is valid, extend it and return
    if (existingSession && isSessionValid(existingSession)) {
      await extendSession(sessionId);
      return await prisma.chatSession.findUnique({
        where: { session_id: sessionId }
      });
    }

    // If session doesn't exist or is expired, create new one
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TIMEOUT_MINUTES * 60 * 1000);

    // If old session exists, delete it first (cleanup)
    if (existingSession) {
      await prisma.chatSession.delete({
        where: { session_id: sessionId }
      });
    }

    // Create new session
    const newSession = await prisma.chatSession.create({
      data: {
        session_id: sessionId,
        username: username,
        created_at: now,
        last_activity_at: now,
        expires_at: expiresAt
      }
    });

    return newSession;
  } catch (error) {
    console.error('Error in getOrCreateSession:', error);
    throw error;
  }
}

/**
 * Extend session expiry by updating last_activity_at and expires_at
 * @param {string} sessionId - Session ID
 * @returns {Promise<Object>} Updated ChatSession object
 */
export async function extendSession(sessionId) {
  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TIMEOUT_MINUTES * 60 * 1000);

    const updatedSession = await prisma.chatSession.update({
      where: { session_id: sessionId },
      data: {
        last_activity_at: now,
        expires_at: expiresAt
      }
    });

    return updatedSession;
  } catch (error) {
    console.error('Error in extendSession:', error);
    // If session doesn't exist, it's okay - will be handled by getOrCreateSession
    return null;
  }
}

/**
 * Store a chat record in the database
 * @param {string} sessionId - Session ID
 * @param {string} question - User's question
 * @param {string} rawResponse - Raw LLM response
 * @param {string} formattedResponse - Formatted answer
 * @param {string} sqlQuery - SQL query used
 * @param {string} username - Username (default: 'john')
 * @param {Object} thoughts - Thoughts/analysis object (optional)
 * @returns {Promise<Object>} Created Chat object
 */
export async function storeChat(sessionId, question, rawResponse, formattedResponse, sqlQuery, username = DEFAULT_USERNAME, thoughts = null) {
  try {
    // Store thoughts as JSON in raw_response if provided
    let responseToStore = rawResponse;
    if (thoughts) {
      const thoughtsJson = JSON.stringify({
        rawResponse: rawResponse,
        thoughts: thoughts
      }, null, 2);
      responseToStore = thoughtsJson;
    }

    const chat = await prisma.chat.create({
      data: {
        session_id: sessionId,
        question: question,
        raw_response: responseToStore || null,
        formatted_response: formattedResponse,
        sql_query: sqlQuery || null,
        username: username
      }
    });

    return chat;
  } catch (error) {
    console.error('Error storing chat:', error);
    // Don't throw - we don't want to fail the request if storage fails
    return null;
  }
}

/**
 * Cleanup expired sessions (can be called periodically)
 * @returns {Promise<number>} Number of sessions deleted
 */
export async function cleanupExpiredSessions() {
  try {
    const now = new Date();
    const result = await prisma.chatSession.deleteMany({
      where: {
        expires_at: {
          lt: now
        }
      }
    });

    return result.count;
  } catch (error) {
    console.error('Error cleaning up expired sessions:', error);
    return 0;
  }
}

