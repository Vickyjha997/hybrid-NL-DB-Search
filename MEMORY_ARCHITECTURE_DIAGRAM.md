# Agentic Memory - Architecture Flow

## High-Level Flow

```
┌─────────────┐
│   Client    │
│  Request    │
│ {question,  │
│ session_id?}│
└──────┬──────┘
       │
       ▼
┌─────────────────────────────────────────────────────┐
│           /api/search Endpoint                       │
│                                                      │
│  1. Extract session_id (or generate new)            │
│  2. Get/Create Session (10-min expiry check)        │
│  3. Retrieve Conversation History                   │
│  4. Build Context from History                      │
└──────┬──────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────────────┐
│          Existing Hybrid Search Flow                 │
│                                                      │
│  • generateSQLLLM(question, context)                │
│  • trySQL(sql)                                      │
│  • refineSQLWithContext(question, context)          │
│  • finalNaturalAnswer(question, sql, rows, context) │
└──────┬──────────────────────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────────────────────┐
│          Store Chat in Database                      │
│                                                      │
│  • Save: question, raw_response,                    │
│           formatted_response, sql_query             │
│  • Link to session_id                               │
│  • Extend session expiry (10 min)                   │
└──────┬──────────────────────────────────────────────┘
       │
       ▼
┌─────────────┐
│   Response  │
│ {answer,    │
│  sql,       │
│ session_id} │
└─────────────┘
```

---

## Database Schema

```
┌─────────────────────────────────┐
│      ChatSession Table          │
├─────────────────────────────────┤
│ id (UUID, PK)                   │
│ session_id (String, Unique)     │
│ username (String)               │
│ created_at (DateTime)           │
│ last_activity_at (DateTime)     │
│ expires_at (DateTime)           │
└──────────┬──────────────────────┘
           │ 1
           │
           │ *
           ▼
┌─────────────────────────────────┐
│        Chat Table               │
├─────────────────────────────────┤
│ id (UUID, PK, chat_id)          │
│ session_id (FK)                 │
│ question (Text)                 │
│ raw_response (Text)             │
│ formatted_response (Text)       │
│ sql_query (Text)                │
│ username (String)               │
│ created_at (DateTime)           │
└─────────────────────────────────┘
```

---

## Session Lifecycle

```
Session Start
     │
     ▼
Generate session_id (UUID)
     │
     ▼
Create ChatSession
  ├─ created_at = NOW()
  ├─ expires_at = NOW() + 10 min
  └─ username = 'john'
     │
     ▼
First Chat Request
     │
     ▼
Store Chat Record
     │
     ▼
Extend Session (last_activity_at = NOW(), expires_at = NOW() + 10 min)
     │
     ▼
Next Chat Request (within 10 min)
     │
     ▼
Retrieve Previous Chats → Build Context → Process → Store → Extend
     │
     ▼
Session Expires (> 10 min inactivity)
     │
     ▼
New Session Created (if request comes after expiry)
```

---

## Context Building Flow

```
Current Question: "What are their fees?"
     │
     ▼
Retrieve Last 10 Chats for session_id
     │
     ▼
┌─────────────────────────────────────┐
│ Previous Conversation               │
│                                     │
│ Q: "How many cohorts?"              │
│ A: "There are 5 cohorts: ..."      │
│ SQL: SELECT ... FROM Cohort         │
│                                     │
│ Q: "What are their names?"          │
│ A: "Cohort names: Spring 2024..."  │
│ SQL: SELECT name FROM Cohort        │
└─────────────────────────────────────┘
     │
     ▼
Build Context String
     │
     ▼
Include in LLM Prompt:
  "Based on previous conversation about cohorts,
   when user asks 'their fees', they mean cohort fees"
     │
     ▼
Generate Context-Aware SQL/Response
```

---

## File Structure

```
src/hybrid/
├── hybridRouter.js          [MODIFY] - Add session handling, storage
├── finalAnswerLLM.js        [MODIFY] - Capture raw response, add context
├── sessionManager.js        [NEW]    - Session CRUD operations
└── memoryContextBuilder.js  [NEW]    - Build context from history

prisma/
└── schema.prisma            [MODIFY] - Add ChatSession & Chat models
```

---

## Key Integration Points

### 1. hybridRouter.js - /api/search endpoint

```javascript
// BEFORE: Process question
const { question, session_id } = req.body;
const sessionId = session_id || generateSessionId();
const session = await getOrCreateSession(sessionId, 'john');
const history = await getConversationHistory(sessionId);
const context = buildContextPrompt(history, question);

// DURING: Pass context to LLMs
const sql = await generateSQLLLM(question, context);
const answer = await finalNaturalAnswer(question, sql, rows, context);

// AFTER: Store chat
await storeChat(sessionId, question, rawResponse, answer, sql);
await extendSession(sessionId);

return { answer, sql, session_id: sessionId };
```

### 2. finalAnswerLLM.js - Capture raw response

```javascript
const resp = await model.generateContent(input);
const rawResponse = resp.response.text().trim(); // NEW: Capture raw
const formattedAnswer = /* formatting logic */;

// Return both for storage
return { rawResponse, formattedAnswer };
```

### 3. Context Injection Points

- **generateSQLLLM()**: Include context to help with references ("their", "those")
- **refineSQLWithContext()**: Merge conversation history with semantic context
- **finalNaturalAnswer()**: Include previous Q&A for coherent follow-ups

