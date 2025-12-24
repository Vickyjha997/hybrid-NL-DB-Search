# Testing Guide - Agentic Memory with Session Management

## 🚀 Quick Start

### Step 1: Start the Backend Server

```bash
# In the root directory
npm start
```

You should see:
```
🚀 Server running on port 3000
```

### Step 2: Start the UI (Frontend)

```bash
# In a new terminal, navigate to hybrid-ui folder
cd hybrid-ui
npm run dev
```

You should see:
```
  VITE v7.x.x  ready in xxx ms

  ➜  Local:   http://localhost:5173/
```

### Step 3: Open the UI

Open your browser and go to: **http://localhost:5173/**

---

## 🧪 Testing Scenarios

### Test 1: New Session Creation

1. **Click the 🔍 button** (bottom right corner)
2. **Ask your first question:**
   ```
   How many cohorts are there?
   ```
3. **Expected Results:**
   - ✅ Answer appears
   - ✅ Session ID appears in header (e.g., "Session: a1b2c3d4...")
   - ✅ Message count shows "(1 message)"
   - ✅ SQL query is displayed

### Test 2: Follow-up Questions (Context Awareness)

1. **Without closing the widget, ask a follow-up:**
   ```
   What are their start dates?
   ```
2. **Expected Results:**
   - ✅ Backend understands "their" refers to cohorts from previous question
   - ✅ Same session ID is maintained
   - ✅ Message count updates to "(2 messages)"
   - ✅ Answer provides cohort start dates

3. **Ask another follow-up:**
   ```
   Which one has the most programs?
   ```
   - ✅ Backend maintains context throughout

### Test 3: Session Persistence (Page Refresh)

1. **After asking 2-3 questions**, refresh the page (F5)
2. **Expected Results:**
   - ✅ Session ID persists (same ID shown)
   - ✅ Open the widget again
   - ✅ Ask a new question - it still uses the same session
   - ✅ Backend remembers previous conversation

### Test 4: Clear Session

1. **Click the 🗑️ button** (in the header, next to close button)
2. **Expected Results:**
   - ✅ Session ID disappears
   - ✅ Conversation history clears
   - ✅ Ask a new question
   - ✅ New session ID is generated
   - ✅ Message count starts from 1 again

### Test 5: Conversation History Display

1. **Ask multiple questions** (3-4 questions)
2. **Expected Results:**
   - ✅ "Conversation History (3)" appears
   - ✅ Click to expand
   - ✅ See list of previous questions and answers
   - ✅ Latest questions appear first

### Test 6: Enter Key Support

1. **Type a question** in the search box
2. **Press Enter** (instead of clicking "Ask")
3. **Expected Results:**
   - ✅ Question is submitted
   - ✅ Input field clears automatically

---

## 🔍 Verify Backend Storage

### Check Database Directly

You can verify that chats are being stored in the database:

```sql
-- View recent sessions
SELECT * FROM "ChatSession" 
ORDER BY created_at DESC 
LIMIT 5;

-- View recent chats
SELECT 
  id,
  session_id,
  LEFT(question, 50) as question_preview,
  LEFT(formatted_response, 50) as response_preview,
  created_at
FROM "Chat" 
ORDER BY created_at DESC 
LIMIT 10;

-- View full conversation for a session
SELECT * FROM "Chat" 
WHERE session_id = '<your-session-id>' 
ORDER BY created_at ASC;
```

### Using Prisma Studio (if available)

```bash
npx prisma studio
```

Then navigate to `ChatSession` and `Chat` tables to see the stored data.

---

## 🐛 Troubleshooting

### Issue: Session ID not appearing

**Check:**
- ✅ Backend is running on port 3000
- ✅ Check browser console for errors
- ✅ Check backend logs for errors
- ✅ Verify API response includes `session_id`

**Debug:**
```javascript
// In browser console
localStorage.getItem('hybrid_search_session_id')
```

### Issue: Context not working (follow-ups don't understand references)

**Check:**
- ✅ Session ID is being sent with requests (check Network tab)
- ✅ Backend is receiving `session_id` in request body
- ✅ Database has previous chats stored
- ✅ Check backend logs for conversation history retrieval

### Issue: Session expires immediately

**Expected:** Sessions expire after 10 minutes of inactivity (this is normal)

**To test expiration:**
1. Wait 10+ minutes
2. Ask a question
3. Should create a new session automatically

---

## 📊 Expected Database Schema

After asking questions, you should see data in:

### `ChatSession` table:
```sql
SELECT * FROM "ChatSession";
```
- `id` (UUID)
- `session_id` (String, unique)
- `username` ("john")
- `created_at`
- `last_activity_at`
- `expires_at` (created_at + 10 minutes)

### `Chat` table:
```sql
SELECT * FROM "Chat";
```
- `id` (UUID)
- `session_id` (foreign key)
- `question` (text)
- `raw_response` (text, nullable)
- `formatted_response` (text)
- `sql_query` (text, nullable)
- `username` ("john")
- `created_at`

---

## 🎯 Test Cases Checklist

- [ ] First question creates new session
- [ ] Session ID appears in UI header
- [ ] Follow-up questions use same session
- [ ] Context awareness works ("their", "those", "it" references)
- [ ] Session persists after page refresh
- [ ] Clear session button works
- [ ] Conversation history displays correctly
- [ ] Enter key submits question
- [ ] Input clears after asking
- [ ] Database stores all chats correctly
- [ ] Session expires after 10 minutes (optional test)

---

## 📝 Sample Test Questions

Here are some good questions to test context awareness:

**Sequence 1:**
1. "How many cohorts are there?"
2. "What are their names?"
3. "When do they start?"
4. "Which one has the most programs?"

**Sequence 2:**
1. "List all active programs"
2. "Show me their cohorts"
3. "What are the fees for those cohorts?"

**Sequence 3:**
1. "Find faculty members"
2. "What are their titles?"
3. "Which programs do they teach?"

---

## 🔧 Manual API Testing (Optional)

You can also test the API directly using curl:

```bash
# First question (no session_id)
curl -X POST http://localhost:3000/api/search \
  -H "Content-Type: application/json" \
  -d '{"question": "How many cohorts are there?"}'

# Save the session_id from response, then:

# Follow-up question (with session_id)
curl -X POST http://localhost:3000/api/search \
  -H "Content-Type: application/json" \
  -d '{
    "question": "What are their start dates?",
    "session_id": "<session_id_from_previous_response>"
  }'
```

---

## ✅ Success Criteria

Your implementation is working correctly if:

1. ✅ Each question stores a chat record in database
2. ✅ Follow-up questions understand context (e.g., "their", "those")
3. ✅ Session ID persists across page refreshes
4. ✅ Clear session button resets everything
5. ✅ Conversation history shows previous Q&A
6. ✅ Backend logs show session management working

Happy testing! 🎉

