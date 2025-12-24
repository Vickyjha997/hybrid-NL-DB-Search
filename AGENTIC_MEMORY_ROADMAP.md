# Agentic Memory Implementation Roadmap

## Overview
Implement session-based conversation memory that stores chat history in PostgreSQL and enables context-aware responses by leveraging previous interactions within a 10-minute session window.

---

## Phase 1: Database Schema Design

### 1.1 Prisma Schema Updates
**File**: `prisma/schema.prisma`

Create two new models:

#### `ChatSession` Model
- `id` (UUID, primary key)
- `session_id` (String, unique, indexed) - Generated session identifier
- `username` (String) - Hardcoded as "john" for now
- `created_at` (DateTime) - Session start time
- `last_activity_at` (DateTime) - Last interaction timestamp (for 10-min expiry)
- `expires_at` (DateTime) - Calculated expiry (created_at + 10 minutes)
- `chats` (Chat[] relation) - One-to-many relationship

**Purpose**: Track active sessions and their expiry

#### `Chat` Model
- `id` (UUID, primary key, acts as chat_id)
- `session_id` (String, foreign key to ChatSession.session_id)
- `question` (String, text) - User's question
- `raw_response` (String, text) - Raw LLM response before formatting
- `formatted_response` (String, text) - Final formatted answer returned to user
- `sql_query` (String, text) - SQL query used (either firstSQL or refinedSQL)
- `username` (String) - Hardcoded as "john"
- `created_at` (DateTime) - Timestamp of chat
- `session` (ChatSession relation) - Many-to-one relationship

**Purpose**: Store individual chat interactions with all required fields

### 1.2 Migration
- Generate Prisma migration: `npx prisma migrate dev --name add_chat_memory`
- Run migration to create tables in PostgreSQL

---

## Phase 2: Session Management Service

### 2.1 Create Session Manager Utility
**New File**: `src/hybrid/sessionManager.js`

#### Functions to Implement:

1. **`generateSessionId()`**
   - Generate unique session ID (UUID v4)
   - Return format: string UUID

2. **`getOrCreateSession(sessionId, username = 'john')`**
   - Check if session exists and is valid (not expired)
   - If expired or doesn't exist → create new session
   - If valid → update `last_activity_at`
   - Return: ChatSession object

3. **`isSessionValid(session)`**
   - Check if session exists
   - Check if current time < `expires_at`
   - Return: boolean

4. **`extendSession(sessionId)`**
   - Update `last_activity_at` to current time
   - Recalculate `expires_at` (last_activity_at + 10 minutes)
   - Update session in database

5. **`cleanupExpiredSessions()`** (Optional, for maintenance)
   - Background job to clean up expired sessions
   - Can be called periodically or on server startup

---

## Phase 3: Memory Context Builder

### 3.1 Create Context Builder Utility
**New File**: `src/hybrid/memoryContextBuilder.js`

#### Functions to Implement:

1. **`getConversationHistory(sessionId, limit = 10)`**
   - Query all chats for given session_id
   - Order by `created_at` DESC
   - Limit to last N chats (default 10)
   - Return: Array of chat objects with question, formatted_response, sql_query

2. **`buildContextPrompt(conversationHistory, currentQuestion)`**
   - Format conversation history into a context string
   - Include question-response pairs from previous chats
   - Format suitable for LLM ingestion
   - Return: String with formatted context

**Context Format Example:**
```
PREVIOUS CONVERSATION CONTEXT:
---
Question: "How many cohorts are there?"
Response: "There are 5 cohorts: Spring 2024, Fall 2024..."
SQL: SELECT COUNT(*) FROM "Cohort"...
---
Question: "What are their start dates?"
Response: "Cohort start dates: Spring 2024 (January 15, 2024)..."
SQL: SELECT "name", "start_date" FROM "Cohort"...
---
CURRENT QUESTION: [current question]
```

---

## Phase 4: Integration with Existing Flow

### 4.1 Update `hybridRouter.js`

#### Modify `/api/search` endpoint:

**Request Changes:**
- Accept optional `session_id` in request body: `{ question, session_id? }`
- If no `session_id` provided → generate new one

**Flow Updates:**

1. **Session Handling** (Before SQL generation)
   ```javascript
   const sessionId = req.body.session_id || generateSessionId();
   const session = await getOrCreateSession(sessionId, 'john');
   ```

2. **Context Retrieval** (Before LLM calls)
   ```javascript
   const conversationHistory = await getConversationHistory(sessionId);
   const contextPrompt = buildContextPrompt(conversationHistory, question);
   ```

3. **Pass Context to LLM Functions**
   - Modify `generateSQLLLM()` to accept optional context parameter
   - Modify `refineSQLWithContext()` to include conversation context
   - Modify `finalNaturalAnswer()` to include conversation context

4. **Store Chat After Response** (After answer generation)
   ```javascript
   await prisma.chat.create({
     data: {
       session_id: sessionId,
       question: question,
       raw_response: rawLLMResponse, // Capture raw response
       formatted_response: answer,    // Final formatted answer
       sql_query: sqlQuery,           // The SQL that was used
       username: 'john',
       session: { connect: { session_id: sessionId } }
     }
   });
   
   // Extend session expiry
   await extendSession(sessionId);
   ```

5. **Response Enhancement**
   - Include `session_id` in response: `{ sql, answer, session_id }`
   - Frontend can use this to maintain session across requests

---

## Phase 5: LLM Prompt Enhancement

### 5.1 Update `generateSQLLLM()` in `hybridRouter.js`

**Add context awareness:**
- Include conversation history in prompt
- Instruct model to reference previous queries when current question is ambiguous
- Example: "Based on previous conversation about cohorts, when user asks 'their dates', they mean cohort dates"

### 5.2 Update `refineSQLWithContext()` in `hybridRouter.js`

**Enhance context:**
- Merge conversation history with semantic context
- Help model understand references like "their", "those programs", etc.

### 5.3 Update `finalNaturalAnswer()` in `finalAnswerLLM.js`

**Add conversation context:**
- Include previous Q&A pairs in system instruction or input
- Help model generate more coherent follow-up responses
- Reference previous answers when appropriate

---

## Phase 6: Data Storage Implementation

### 6.1 Capture Raw Response

**Location**: `finalAnswerLLM.js`

Currently, only formatted answer is returned. Need to:
- Capture raw LLM response before any post-processing
- Store both raw and formatted versions

**Implementation:**
```javascript
const resp = await model.generateContent(input);
const rawResponse = resp.response.text().trim(); // Store this
const formattedAnswer = /* any formatting logic */; // Store this
return { rawResponse, formattedAnswer };
```

### 6.2 Track SQL Query Used

**Location**: `hybridRouter.js`

Track which SQL was actually used (firstSQL or refinedSQL):
- Add variable: `let finalSQLUsed = null;`
- Set it based on which path succeeded
- Pass to storage function

---

## Phase 7: Testing Strategy

### 7.1 Unit Tests
- Session manager functions
- Context builder functions
- Session expiry logic

### 7.2 Integration Tests
- Full flow: Question → Storage → Retrieve → Context Usage
- Session expiry after 10 minutes
- Multiple chats in same session

### 7.3 Manual Testing Scenarios
1. **New Session**: First question without session_id
2. **Follow-up Question**: Second question with same session_id referencing previous answer
3. **Session Expiry**: Wait 10+ minutes, verify new session created
4. **Context Awareness**: Ask "What about their fees?" after asking about cohorts

---

## Phase 8: Edge Cases & Error Handling

### 8.1 Handle Missing/Invalid Session
- If session_id provided but not found → create new session
- Log warning but continue processing

### 8.2 Database Errors
- If storage fails → log error but don't fail the request
- User should still get response even if history storage fails

### 8.3 Large Conversation History
- Limit context to last 10 chats (configurable)
- Prevent token limit issues with LLM

### 8.4 Concurrent Requests
- Handle race conditions when extending session
- Use database transactions if needed

---

## Implementation Order (Recommended)

1. **Phase 1**: Database schema + migration
2. **Phase 2**: Session manager utility
3. **Phase 3**: Memory context builder
4. **Phase 4**: Integration with router (basic flow)
5. **Phase 5**: LLM prompt enhancements
6. **Phase 6**: Data storage (raw response capture)
7. **Phase 7**: Testing
8. **Phase 8**: Error handling & edge cases

---

## Configuration Constants

Add to environment or config file:
```javascript
const CONFIG = {
  SESSION_TIMEOUT_MINUTES: 10,
  MAX_CONTEXT_CHATS: 10,
  DEFAULT_USERNAME: 'john'
};
```

---

## Future Enhancements (Post-MVP)

1. **User Authentication Integration**: Replace hardcoded "john" with actual user
2. **Session Persistence**: Store sessions beyond 10 minutes (optional config)
3. **Context Summarization**: For very long conversations, summarize instead of including all
4. **Session Analytics**: Track session duration, chat counts, etc.
5. **Multi-turn SQL Refinement**: Use conversation to refine failed SQL queries
6. **Conversation Export**: Allow users to export their chat history

---

## Notes

- **Session ID Format**: Use UUID v4 for uniqueness
- **Storage Strategy**: Store immediately after response generation
- **Context Window**: Limit to prevent token overflow
- **Performance**: Consider indexing `session_id` and `created_at` in Chat table
- **Privacy**: Consider data retention policies for production

