# Technical Architecture Documentation - Natural Language Querying Agent

## System Overview

This document provides a detailed technical explanation of the Natural Language Querying Agent system, covering session management, conversation storage, query processing flow, and the pgvector semantic index implementation.

## 1. Session Management & Conversation Storage

### 1.1 Session Lifecycle

**Session Creation Flow:**

```
User Question → Check Session ID → Validate/Extend/Create → Process Query → Store Conversation
```

**Key Components:**

- **Session ID Generation**: UUID v4 via `crypto.randomUUID()` in [src/hybrid/sessionManager.js](src/hybrid/sessionManager.js)
- **Session Validation**: Checks if session exists and hasn't expired (10-minute timeout)
- **Session Extension**: Automatically extends expiry on each activity

**Session Table Schema** (`ChatSession`):

```prisma
model ChatSession {
  id              String   @id @default(uuid())
  session_id      String   @unique  // Client-provided or generated UUID
  username        String
  created_at      DateTime @default(now())
  last_activity_at DateTime @default(now())
  expires_at      DateTime  // created_at + 10 minutes
  chats           Chat[]   // One-to-many relationship
}
```

**Session Management Logic** ([src/hybrid/sessionManager.js](src/hybrid/sessionManager.js:37-78)):

1. **Check Existing Session**: Query `ChatSession` by `session_id`
2. **Validate Expiry**: Compare `expires_at` with current time
3. **Extend Valid Session**: Update `last_activity_at` and `expires_at` (+10 minutes)
4. **Create New Session**: If expired or missing, delete old (if exists) and create new
5. **Auto-Cleanup**: Expired sessions can be cleaned via `cleanupExpiredSessions()`

### 1.2 Conversation Storage

**Chat Storage Flow:**

Every user question and its response is stored in the `Chat` table:

```prisma
model Chat {
  id                String      @id @default(uuid())
  session_id        String      // Foreign key to ChatSession
  question          String      @db.Text
  raw_response      String?     @db.Text      // Raw LLM response
  formatted_response String     @db.Text      // Final formatted answer
  sql_query         String?     @db.Text      // SQL used (if any)
  username          String
  created_at        DateTime    @default(now())
  session           ChatSession @relation(...)
}
```

**Storage Process** ([src/hybrid/sessionManager.js](src/hybrid/sessionManager.js:117-136)):

- Called after successful query processing
- Stores: question, raw LLM response, formatted answer, SQL query
- Linked to session via `session_id` foreign key
- Indexed on `session_id` and `created_at` for fast retrieval

### 1.3 Conversation Context Retrieval

**Context Building** ([src/hybrid/memoryContextBuilder.js](src/hybrid/memoryContextBuilder.js)):

- Retrieves last 10 conversations for a session (configurable via `MAX_CONTEXT_CHATS`)
- Ordered by `created_at DESC`, then reversed for chronological order
- Builds two context types:

  1. **Full Context**: For final answer generation (includes Q&A pairs)
  2. **SQL Context**: Concise summary for SQL generation (question → SQL mapping)

**Usage in Query Flow**:

- Context injected into LLM prompts for:
  - SQL generation (helps understand references like "those programs", "their fees")
  - Final answer generation (maintains conversation consistency)

## 2. Query Processing Flow

### 2.1 Complete Request Flow with Thinking Model

```mermaid
flowchart TD
    A[User Question + Session ID] --> B{Session Valid?}
    B -->|No/Expired| C[Create New Session]
    B -->|Yes| D[Extend Session]
    C --> E[Get Conversation History]
    D --> E
    E --> F[Step 0: Analyze Question with Thinking Model]
    F --> G[Step 1: Generate Initial SQL with Thinking Model]
    G --> H{SQL Execution Success?}
    H -->|Yes + Results| I[Step 7: Generate Natural Answer]
    H -->|No/Empty| J[Step 3: Semantic Vector Search]
    J --> K[Step 4: Hydrate Vector Hits]
    K --> L[Step 5: Refine SQL with Hydrated Context]
    L --> M{Refined SQL Success?}
    M -->|Yes| I
    M -->|No| N[Return No Results]
    I --> O[Step 8: Store Chat Record]
    O --> P[Extend Session]
    P --> Q[Return Response]
```

### 2.2 Step-by-Step Processing with Thinking Model

**Step 0: Question Analysis with Thinking Model** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:60-152))

**What Happens:**
- Uses **Gemini 2.5 Pro** with thinking configuration enabled
- Model analyzes the user's question using internal reasoning (thinking process)
- Extracts structured analysis including:
  - User intent analysis
  - Typo detection and corrections (e.g., "crnell" → "Cornell")
  - Reasonable assumptions (e.g., "CCXO Program" → assume latest cohort)
  - Rephrased question for clarity
  - Query plan explaining how to query the database

**Thinking Process:**
- The model's internal thoughts are captured via `thinkingConfig: { includeThoughts: true, thinkingBudget: -1 }`
- Thoughts represent the model's reasoning process before generating the final JSON answer
- Thoughts are separated from the answer using `part.thought` property in the response
- Both thoughts and structured JSON answer are returned

**Code Location:** `analyzeQuestionWithThinking()` function
- Model: `gemini-2.5-pro`
- Input: User question + conversation context + schema summary
- Output: `{ analysis, assumptions, corrections, rephrasedQuestion, queryPlan, thoughts }`

**Step 1: Initial SQL Generation with Thinking Model** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:157-338))

**What Happens:**
- Uses **Gemini 2.5 Pro** with thinking configuration enabled
- Receives analysis thoughts from Step 0 (if available)
- Model thinks through SQL generation process internally
- Generates PostgreSQL query with reasoning captured in thoughts

**Thinking Process:**
- Model reasons about:
  - Which tables to query based on user question
  - How to join tables correctly
  - How to handle fuzzy matching (typos, abbreviations)
  - How to include mandatory identifier columns
  - How to cast enums correctly
  - How to structure the query for human readability

**Code Location:** `generateSQLLLM()` function
- Model: `gemini-2.5-pro`
- Input: User question + conversation context + analysis thoughts (from Step 0) + schema summary
- Output: `{ sql, thoughts }` - SQL query string and internal reasoning thoughts

**Key Features:**
- Uses analysis from Step 0 to inform SQL generation
- Enforces strict rules: identifier columns, enum casting, SELECT-only
- Handles fuzzy text matching with ILIKE patterns
- Thoughts capture the model's reasoning about query structure

**Step 2: SQL Execution** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:343-371))

- Validates SQL safety (no INSERT/UPDATE/DELETE)
- Parameterizes query (converts literals to $1, $2, etc.)
- Executes via Prisma `$queryRawUnsafe()`
- Converts BigInt → Number for JSON safety
- Returns `{ ok: boolean, rows: array, error?: string }`

**Step 3: Semantic Vector Search** (if SQL fails or returns no results) ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:376-404))

**What Happens:**
- Generates embedding for user question using `text-embedding-004` model
- Queries `semantic_index` table using cosine distance (`<->` operator)
- Returns top 5 matches with similarity scores
- Filters results by score < 1.5 threshold (lower score = more similar)

**Code Location:** `vectorFallback()` function
- Embedding Model: `text-embedding-004` (768-dimensional vectors)
- Query: PostgreSQL vector similarity search
- Output: Array of `{ id, type, ref_id, content, score }` objects

**Step 4: Context Hydration** ([src/hybrid/hydrateHit.js](src/hybrid/hydrateHit.js))

**What Happens:**
- Converts vector search hits (semantic_index rows) into full database records
- Maps `type` + `ref_id` to actual Prisma models (Program, Cohort, Faculty, etc.)
- Fetches complete entity data with all related fields via Prisma queries
- Returns structured JSON objects with metadata (`_type`, `_id`, `_score`, `data`)

**When Hydration Happens:**
- **Trigger**: After semantic vector search returns matches (Step 3)
- **Condition**: Only when initial SQL fails or returns no results
- **Process**: For each vector hit with score < 1.5, the system hydrates the full database record

**Hydration Process:**
1. Takes a vector hit: `{ type: "program", ref_id: "abc-123", score: 0.45 }`
2. Maps semantic_index type to Prisma model name using `typeMap` (e.g., "program" → `prisma.program`)
3. Queries database using `findUnique({ where: { id: ref_id } })`
4. Includes related data via Prisma `select` (e.g., Program includes academic_partner, enterprise, cohorts)
5. Wraps result in structured format: `{ _type, _id, _score, data: {...} }`

**Code Location:** `hydrateHit()` function
- Input: Vector hit object `{ type, ref_id, score }`
- Output: Hydrated object with full database record
- Supports 40+ entity types (programs, cohorts, faculty, sections, fees, etc.)

**Example Hydration Flow:**
```javascript
// Step 3: Vector search returns:
[
  { type: "program", ref_id: "uuid-123", score: 0.52 },
  { type: "academic_partner", ref_id: "uuid-456", score: 0.67 }
]

// Step 4: Hydration converts each hit:
// Hit 1 → Full Program record
{
  _type: "program",
  _id: "uuid-123",
  _score: 0.52,
  data: {
    id: "uuid-123",
    name: "Cornell Chief AI Officer Program",  // Exact name from DB
    short_name: "CCXO",
    description: "...",
    status: "ACTIVE",
    academic_partner: { 
      id: "uuid-456",
      name: "Cornell University"  // Related data included
    },
    cohorts: [
      { id: "cohort-1", name: "Spring 2024", ... },
      { id: "cohort-2", name: "Fall 2024", ... }
    ]
  }
}

// Hit 2 → Full AcademicPartner record
{
  _type: "academicPartner",
  _id: "uuid-456",
  _score: 0.67,
  data: {
    id: "uuid-456",
    name: "Cornell University",
    display_name: "Cornell",
    description: "..."
  }
}
```

**Why Hydration is Critical:**
- Vector search only returns `type` and `ref_id` (pointers to entities)
- Hydration fetches the **actual database values** (exact names, relationships, etc.)
- These exact values are then used by Gemini to generate precise SQL queries
- Without hydration, Gemini would only have entity IDs, not the actual names to use in SQL

**Step 5: Refined SQL Generation with Hydrated Context** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:409-563))

**What Happens:**
- Uses **Gemini 2.0 Flash** (no thinking model - faster for refinement)
- Receives hydrated context (full database records from Step 4)
- Regenerates SQL using exact entity names from hydrated results
- Fixes typos, abbreviations, and partial names using real database values

**How Gemini Thinks with Hydrated Context:**

**Input to Gemini:**
1. **User Question**: Original question (e.g., "cornel ai program")
2. **Hydrated Context JSON**: Array of full database records from Step 4
3. **Conversation Context**: Previous Q&A pairs (if any)
4. **Schema Summary**: Database schema information

**Gemini's Reasoning Process:**
1. **Reads Hydrated Context**: Examines the JSON array of hydrated objects
2. **Extracts Exact Values**: Identifies exact names, IDs, relationships from hydrated data
   - Example: Sees `"name": "Cornell Chief AI Officer Program"` in hydrated Program object
3. **Maps User Question to Context**: Matches user's informal query to exact database values
   - User: "cornel ai program" → Context: "Cornell Chief AI Officer Program"
4. **Constructs Precise SQL**: Uses exact names from context instead of fuzzy matching
   - Uses: `WHERE "Program"."name" = 'Cornell Chief AI Officer Program'`
   - Instead of: `WHERE "Program"."name" ILIKE '%cornel%'`

**Example Flow:**
```
User Question: "What are the fees for cornel ai program?"

Hydrated Context (from Step 4):
[
  {
    _type: "program",
    _score: 0.52,
    data: {
      name: "Cornell Chief AI Officer Program",  // Exact name
      id: "uuid-123",
      cohorts: [
        { name: "Spring 2024", id: "cohort-1" },
        { name: "Fall 2024", id: "cohort-2" }
      ]
    }
  },
  {
    _type: "cohortFee",
    _score: 0.68,
    data: {
      amount: 5000,
      currency: { symbol: "$", code: "USD" },
      // Related to cohorts above via junction table
    }
  }
]

Gemini's Reasoning:
1. User wants fees for "cornel ai program"
2. Context shows exact program name: "Cornell Chief AI Officer Program"
3. Context shows related cohorts and fees
4. Need to join Program → Cohort → CohortFee via junction table
5. Use exact program name in WHERE clause

Generated SQL:
SELECT "Program"."name" AS "program_name",
       "Cohort"."name" AS "cohort_name",
       "CohortFee"."amount",
       "Currency"."symbol"
FROM "Program"
JOIN "Cohort" ON "Cohort"."program_id" = "Program"."id"
JOIN "_CohortToCohortFee" ON "_CohortToCohortFee"."A" = "Cohort"."id"
JOIN "CohortFee" ON "_CohortToCohortFee"."B" = "CohortFee"."id"
JOIN "Currency" ON "CohortFee"."currency_id" = "Currency"."id"
WHERE "Program"."name" = 'Cornell Chief AI Officer Program'  // Exact name from context
```

**Code Location:** `refineSQLWithContext()` function
- Model: `gemini-2.0-flash` (no thinking - faster refinement)
- Input: User question + hydrated context JSON + conversation context + schema summary
- Output: Refined SQL query string

**Key Differences from Initial SQL:**
- **Uses exact names** from hydrated context (not fuzzy ILIKE matching)
- **Has access to full entity relationships** (e.g., which programs belong to which partners, which cohorts have which fees)
- **More precise** because it knows the exact database values
- **Fixes user typos/abbreviations** by using real database names
- Still enforces all SQL rules (identifiers, enums, SELECT-only)

**Step 6: Refined SQL Execution**

- Same as Step 2: validates, parameterizes, executes SQL
- Returns results or error

**Step 7: Final Answer Generation** ([src/hybrid/finalAnswerLLM.js](src/hybrid/finalAnswerLLM.js))

**What Happens:**
- Uses **Gemini 2.0 Flash** (no thinking model - faster for answer generation)
- Summarizes SQL results into natural language
- Strictly factual - only uses provided JSON rows
- No hallucination of missing values
- Considers conversation history for context

**Code Location:** `finalNaturalAnswer()` function
- Model: `gemini-2.0-flash`
- Input: Question + SQL + SQL results + hydrated context (optional) + conversation history
- Output: Natural language answer string

**Answer Generation Rules:**
- Always includes identifiers (program names, cohort names, etc.)
- Formats dates, currencies, counts appropriately
- Groups related data logically
- Never invents data not in SQL results

**Step 8: Storage** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:1112-1120, 1199-1207))

- Store chat record with:
  - Question
  - Raw LLM response
  - Formatted answer
  - SQL query (initial or refined)
  - Thoughts object (contains SQL generation thoughts from Step 1)
- Extend session expiry
- Return response to user

## 3. Thinking Model Integration

### 3.1 What is the Thinking Model?

The system uses **Gemini 2.5 Pro's thinking capabilities** to enable transparent reasoning during query processing. The thinking model allows the LLM to show its internal reasoning process before generating the final output.

### 3.2 How Thinking Works

**Technical Implementation:**

When using Gemini 2.5 Pro with thinking enabled, the model generates two types of content:

1. **Thoughts**: Internal reasoning process (captured via `part.thought === true`)
2. **Answer**: Final structured output (captured via `part.thought === false`)

**Configuration:**
```javascript
const requestOptions = {
  generationConfig: {
    thinkingConfig: {
      includeThoughts: true,      // Enable thought extraction
      thinkingBudget: -1          // Unlimited thinking budget
    }
  }
};
```

**Response Structure:**
- Gemini returns response parts with `thought` property
- Code separates thoughts from answers by checking `part.thought`
- Thoughts are accumulated separately from the final answer

### 3.3 When Thinking Model is Used

**Step 0: Question Analysis** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:60-152))

**Purpose:** Understand user intent before generating SQL

**What the Model Thinks About:**
- What is the user really asking for?
- Are there any typos or misspellings?
- What assumptions should be made (e.g., "latest cohort", "active programs")?
- How should the question be rephrased for clarity?
- What database tables and relationships are needed?

**Example Thinking Process:**
```
Thought: "The user is asking about 'cornel ai program'. This looks like a typo - 
they probably mean 'Cornell'. I should search for programs with 'Cornell' in the name.
I'll also check if they mean a specific program or all Cornell programs."

Answer: {
  "analysis": "User is searching for AI programs from Cornell",
  "corrections": [{"original": "cornel", "corrected": "Cornell"}],
  "rephrasedQuestion": "What are the AI programs from Cornell?",
  "queryPlan": "Search Program table for names containing 'Cornell' and filter by AI-related keywords"
}
```

**Step 1: Initial SQL Generation** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:157-338))

**Purpose:** Generate SQL query with reasoning transparency

**What the Model Thinks About:**
- Which tables need to be joined?
- How to handle fuzzy matching (ILIKE patterns)?
- Which identifier columns to include (mandatory rule)?
- How to cast enums correctly?
- How to structure the query for readability?

**Example Thinking Process:**
```
Thought: "The user wants Cornell AI programs. I need to:
1. Query the Program table
2. Use ILIKE '%Cornell%' for fuzzy matching
3. Include 'name' as identifier (mandatory rule)
4. Join with AcademicPartner if needed
5. Filter by program type or description containing 'AI'"

SQL: SELECT "Program"."name" AS "program_name", ...
     FROM "Program"
     WHERE "Program"."name" ILIKE '%Cornell%'
```

### 3.4 When Thinking Model is NOT Used

**Step 5: Refined SQL Generation** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:409-563))

- Uses **Gemini 2.0 Flash** (no thinking)
- Faster execution for refinement step
- Has exact context from hydrated results
- Less reasoning needed (just needs to use exact names)

**Step 7: Final Answer Generation** ([src/hybrid/finalAnswerLLM.js](src/hybrid/finalAnswerLLM.js))

- Uses **Gemini 2.0 Flash** (no thinking)
- Faster execution for answer formatting
- Strictly factual (no complex reasoning needed)
- Just formats SQL results into natural language

### 3.5 Benefits of Thinking Model

1. **Transparency**: Users can see how the model reasons about their question
2. **Debugging**: Thoughts help identify why certain SQL was generated
3. **Quality**: Reasoning process leads to better SQL generation
4. **User Trust**: Showing thoughts builds confidence in the system

### 3.6 Thoughts Storage

**In Chat Records:**
- Thoughts are stored in the `Chat` table's `thoughts` JSON field
- Structure: `{ sqlGeneration: "..." }` (contains SQL generation thoughts)
- Analysis thoughts (from Step 0) are not currently stored (only used for SQL generation)

**In API Responses:**
- Thoughts included in response: `{ sql, answer, thoughts: { sqlGeneration: "..." } }`
- Can be displayed to users in UI for transparency

## 4. Pgvector Semantic Index - Deep Dive

### 4.1 What is Pgvector?

**Pgvector** is a PostgreSQL extension that enables efficient storage and querying of vector embeddings. It provides:

- Native vector data type (`vector(768)`)
- Cosine distance operator (`<->`) for similarity search
- Indexed vector search (IVFFlat, HNSW) for performance

### 4.2 Semantic Index Table Structure

**Schema** ([prisma/schema.prisma](prisma/schema.prisma:804-810)):

```prisma
model SemanticIndex {
  id        String   @id @default(uuid())
  type      String   // Entity type: "program", "cohort", "faculty", etc.
  ref_id    String   // Foreign key to actual entity (Program.id, Cohort.id, etc.)
  content   String?  // Human-readable text representation
  embedding Bytes?   @db.Vector(768)  // 768-dimensional embedding vector
}
```

**Column Details:**

- **id**: Unique identifier (UUID)
- **type**: Entity type identifier (e.g., "program", "cohort", "faculty", "academic_partner")
- **ref_id**: Reference to actual database record (e.g., Program.id, Cohort.id)
- **content**: Structured text representation of the entity (used for debugging/human review)
- **embedding**: 768-dimensional float vector (Gemini text-embedding-004 output)

### 4.3 Index Creation Process

**Build Script** ([src/semantic/buildSemanticIndex.js](src/semantic/buildSemanticIndex.js)):

#### Step 1: Data Extraction (Fetchers)

- **40+ fetcher functions** extract text from different entity types
- Each fetcher:
  - Queries Prisma for entities (Program, Cohort, Faculty, etc.)
  - Includes related data (joins, includes)
  - Builds structured text content

**Example - Program Fetcher** ([src/semantic/buildSemanticIndex.js](src/semantic/buildSemanticIndex.js:100-124)):

```javascript
async function indexPrograms() {
  const programs = await prisma.program.findMany({
    include: { academic_partner: true, enterprise: true },
  });
  
  for (const p of programs) {
    const content = [
      `Program: ${p.name}`,
      p.short_name ? `Short name: ${p.short_name}` : "",
      p.description ?? "",
      `Status: ${p.status}`,
      `Type: ${p.type}`,
      p.academic_partner?.name ? `Academic Partner: ${p.academic_partner.name}` : "",
      p.enterprise?.name ? `Enterprise: ${p.enterprise.name}` : "",
    ].filter(Boolean).join("\n");
    
    items.push({ type: "program", ref_id: p.id, content });
  }
  return items;
}
```

**Entity Types Indexed:**

The system indexes **40+ different entity types** including:
- Programs, Cohorts, Faculty
- Academic Partners, Enterprises
- Curriculum Items, Sections (Benefits, Faculty, Industry Experts, etc.)
- Cohort Fees, Currency
- Microsite Pages, Content Lists
- Testimonials, Statistics
- And many more related entities

#### Step 2: Embedding Generation

- For each item, call Gemini `text-embedding-004` model
- Returns **768-dimensional float array**
- Each dimension is a float32 (4 bytes)
- Batch processing: Default batch size of 6 items (configurable)

**Embedding Process** ([src/semantic/buildSemanticIndex.js](src/semantic/buildSemanticIndex.js:40-52)):

```javascript
async function getEmbedding(text) {
  if (!text || text.trim() === "") {
    return new Array(768).fill(0);  // Zero vector for empty text
  }
  
  const result = await embeddingModel.embedContent(text);
  return result.embedding.values;  // Returns 768-element array
}
```

#### Step 3: Database Registration

- Converts embedding array to PostgreSQL vector literal format
- Inserts into `semantic_index` table with:
  - Generated UUID
  - Entity type and ref_id
  - Text content (for debugging)
  - 768-dimensional vector

**Registration Process** ([src/semantic/buildSemanticIndex.js](src/semantic/buildSemanticIndex.js:79-89)):

```javascript
async function registerEmbedding(type, ref_id, content, embeddingArray) {
  const vectorLiteral = `'[${embeddingArray.join(",")}]'`;
  
  const sql = `
    INSERT INTO semantic_index (id, type, ref_id, content, embedding)
    VALUES (gen_random_uuid(), $1, $2, $3, ${vectorLiteral}::vector)
  `;
  
  await prisma.$executeRawUnsafe(sql, type, ref_id, content);
}
```

#### Step 4: Deduplication & Reindexing

- Checks if entity already indexed (`type` + `ref_id` combination)
- Skips if exists (unless `forceReindex = true`)
- Allows reindexing by deleting old entry first

**Master Indexing Function** ([src/semantic/buildSemanticIndex.js](src/semantic/buildSemanticIndex.js:1136-1179)):

```javascript
async function runIndexer({ batchSize = 6, forceReindex = false } = {}) {
  for (const fetcher of fetchers) {
    const items = await fetcher();
    
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const embeddings = await Promise.all(
        batch.map((it) => getEmbedding(it.content))
      );
      
      for (let j = 0; j < batch.length; j++) {
        const exists = await alreadyIndexed(it.type, it.ref_id);
        
        if (exists && !forceReindex) {
          continue;  // Skip already indexed items
        }
        
        if (exists && forceReindex) {
          await prisma.$executeRawUnsafe(
            `DELETE FROM semantic_index WHERE type = $1 AND ref_id = $2`,
            it.type, it.ref_id
          );
        }
        
        await registerEmbedding(it.type, it.ref_id, it.content, emb);
      }
    }
  }
}
```

### 4.4 Vector Search Process (Query Time)

**Semantic Fallback Flow** ([src/hybrid/hybridRouter.js](src/hybrid/hybridRouter.js:239-261)):

When initial SQL generation fails or returns no results:

1. **Generate Query Embedding**: Convert user question to 768-dimensional vector using `text-embedding-004`

2. **Vector Similarity Search**: Query `semantic_index` using cosine distance (`<->` operator)

```sql
SELECT id, type, ref_id, content,
       (embedding <-> '[query_vector]'::vector) AS score
FROM "semantic_index"
ORDER BY embedding <-> '[query_vector]'::vector
LIMIT 5;
```

3. **Score Filtering**: Filter results with cosine distance < 1.5 (lower = more similar)

4. **Context Hydration**: Convert vector hits to full database records via `hydrateHit()` function

5. **Refined SQL Generation**: LLM uses hydrated context to regenerate SQL with exact entity names

### 4.5 What Data is Stored in the Semantic Index?

**Per-Row Storage Breakdown:**

| Column | Type | Size | Purpose |
|--------|------|------|---------|
| `id` | UUID | 16 bytes | Unique row identifier |
| `type` | String | Variable (~20-50 bytes) | Entity type identifier |
| `ref_id` | String (UUID) | 16 bytes | Foreign key to actual entity |
| `content` | Text | Variable (~100-2000 bytes) | Human-readable text for debugging |
| `embedding` | Vector(768) | **3,072 bytes** | 768 floats × 4 bytes each |

**Total Per-Row Storage:**
- **Minimum**: ~3,124 bytes (~3 KB) per row (excluding content)
- **Typical**: ~3,200-5,200 bytes (~3-5 KB) per row (with content)
- **Embedding alone**: 3,072 bytes (96% of storage)

### 4.6 Why is the Semantic Index Important?

**1. Handles Natural Language Variations**

Users ask questions with:
- **Typos**: "cornel ai program" → finds "Cornell Chief AI Officer Program"
- **Abbreviations**: "AI prog" → finds full program names
- **Synonyms**: "fees" → finds "CohortFee" entities
- **Contextual queries**: "programs from Cornell" → understands academic partner relationships

**2. Provides Context for SQL Generation**

When initial SQL fails because:
- User uses informal names not in database
- User references entities by description rather than exact name
- Complex relationships are hard to express in initial SQL

The semantic index provides:
- **Exact entity names** from the database
- **Related context** (e.g., which programs belong to which partners)
- **Structured data** that helps LLM generate correct SQL

**3. Enables Fuzzy Matching**

Traditional SQL requires exact matches:
```sql
WHERE "Program"."name" = 'Cornell Chief AI Officer Program'  -- Exact match required
```

Semantic search finds similar concepts:
```sql
-- Vector search finds entities semantically similar to user's question
-- Even if exact text doesn't match
```

**4. Acts as a Fallback Mechanism**

The hybrid architecture ensures:
- **Primary path**: Direct SQL generation (fast, accurate when schema is clear)
- **Fallback path**: Semantic search → Context → Refined SQL (handles edge cases)

### 4.7 Memory Consumption Analysis

#### Per-Entity Storage Calculation

For a typical entity (e.g., a Program):
- **Embedding**: 768 dimensions × 4 bytes = **3,072 bytes**
- **Metadata**: id + type + ref_id + content ≈ **200-500 bytes**
- **Total per entity**: ~**3.3-3.6 KB**

#### Database-Wide Storage Estimate

**Assumptions:**
- 40+ entity types indexed
- Average entities per type: varies (Programs: 10-100, Cohorts: 50-500, etc.)
- Average: ~50 entities per type
- Total estimated entities: **40 types × 50 entities = ~2,000 rows**

**Storage Calculation:**
- **Minimum (no content)**: 2,000 × 3,124 bytes = **6.25 MB**
- **Typical (with content)**: 2,000 × 4,000 bytes = **8 MB**
- **Maximum (large content)**: 2,000 × 5,200 bytes = **10.4 MB**

**Real-World Scenarios:**

| Entity Count | Storage (Min) | Storage (Typical) | Storage (Max) |
|--------------|---------------|-------------------|---------------|
| 1,000 rows   | 3.1 MB        | 4 MB              | 5.2 MB        |
| 5,000 rows   | 15.6 MB       | 20 MB             | 26 MB         |
| 10,000 rows  | 31.2 MB       | 40 MB             | 52 MB         |
| 50,000 rows  | 156 MB        | 200 MB            | 260 MB        |

**Key Insight**: The embedding vector (3,072 bytes) dominates storage - it's **96% of each row's size**.

#### Index Overhead

PostgreSQL indexes add overhead:
- **GIN/GiST indexes** on vector column: ~20-30% additional space
- **B-tree indexes** on type/ref_id: ~5-10% additional space
- **Total index overhead**: ~25-40% of table size

**Total Storage with Indexes:**
- Base table: 8 MB
- Vector index: +2-3 MB
- Other indexes: +0.5-1 MB
- **Total**: ~**10-12 MB** for 2,000 entities

### 4.8 How the Database Gets Vectorized

#### Initial Vectorization (One-Time Setup)

**Prerequisites:**
1. PostgreSQL with `pgvector` extension enabled
2. `semantic_index` table created (via Prisma migration)
3. Gemini API key configured

**Vectorization Process:**

```bash
# Run the indexing script
node src/semantic/buildSemanticIndex.js
```

**What Happens:**

1. **Fetchers Execute**: All 40+ fetcher functions run sequentially
2. **Data Extraction**: Each fetcher queries the database for its entity type
3. **Text Content Building**: Structured text created for each entity
4. **Embedding Generation**: Batch API calls to Gemini (6 items per batch)
5. **Database Insertion**: Vectors stored in `semantic_index` table

**Processing Time:**
- ~100-500ms per embedding API call (depends on Gemini API)
- ~1-2 seconds per batch of 6 items
- For 2,000 entities: ~5-10 minutes total (with rate limiting)

#### Incremental Updates

**Reindexing Strategy:**

- **Full Reindex**: Set `forceReindex = true` - deletes and recreates all embeddings
- **Incremental**: Only new/missing entities are indexed (default behavior)
- **Selective**: Can modify fetchers to target specific entity types

**When to Reindex:**

- New entities added to database
- Entity content changes significantly (description, relationships)
- Embedding model changes (e.g., switching to different embedding model)
- Data corruption or missing embeddings

#### Maintenance Considerations

**Storage Growth:**
- Grows linearly with number of entities
- Each new entity: +3-5 KB storage
- 1,000 new entities: +3-5 MB

**Query Performance:**
- Vector search without index: **O(n)** - scans all rows
- With HNSW/IVFFlat index: **O(log n)** - logarithmic search
- Typical query: 10-100ms for 10,000 vectors

**Index Maintenance:**
- Vector indexes need periodic rebuild for optimal performance
- Can be done during low-traffic periods
- Reindexing doesn't block reads (PostgreSQL MVCC)

### 4.9 Vector Search Query Details

**Cosine Distance Calculation:**

The `<->` operator computes cosine distance between two vectors:
- **Formula**: `1 - (dot_product(v1, v2) / (||v1|| × ||v2||))`
- **Range**: 0.0 (identical) to 2.0 (opposite)
- **Threshold**: < 1.5 considered "similar" in this system

**Query Example:**

```sql
-- User question: "What are the AI programs from Cornell?"

-- 1. Generate embedding for question (768 dimensions)
-- 2. Search semantic_index
SELECT 
  id, 
  type, 
  ref_id, 
  content,
  (embedding <-> '[0.123, -0.456, ..., 0.789]'::vector) AS score
FROM "semantic_index"
WHERE (embedding <-> '[0.123, -0.456, ..., 0.789]'::vector) < 1.5
ORDER BY embedding <-> '[0.123, -0.456, ..., 0.789]'::vector
LIMIT 5;

-- Results might include:
-- - type: "program", ref_id: "abc-123", score: 0.45 (Cornell AI Program)
-- - type: "academic_partner", ref_id: "def-456", score: 0.67 (Cornell University)
-- - type: "cohort", ref_id: "ghi-789", score: 0.89 (AI Program Cohort)
```

**Performance Optimization:**

For large datasets, create an index:

```sql
-- HNSW index (recommended for large datasets)
CREATE INDEX ON semantic_index USING hnsw (embedding vector_cosine_ops);

-- IVFFlat index (alternative, faster build time)
CREATE INDEX ON semantic_index USING ivfflat (embedding vector_cosine_ops) 
WITH (lists = 100);
```

### 4.10 Integration with Main Query Flow

**When Semantic Search is Triggered:**

1. Initial SQL generation fails (syntax error, execution error)
2. Initial SQL returns zero rows (no matches found)
3. User question contains ambiguous references

**Semantic Search → SQL Refinement Flow:**

```
1. User Question: "Show me the Cornell AI program"
   ↓
2. Initial SQL: SELECT * FROM "Program" WHERE "name" ILIKE '%Cornell%AI%'
   → Returns 0 rows (exact name doesn't match)
   ↓
3. Semantic Search: Finds "Cornell Chief AI Officer Program" (score: 0.52)
   → Hydrates full Program record with exact name
   ↓
4. Refined SQL: SELECT "name", "description" FROM "Program" 
                WHERE "name" = 'Cornell Chief AI Officer Program'
   → Returns 1 row ✓
   ↓
5. Natural Answer: "The Cornell Chief AI Officer Program is..."
```

**Key Benefits:**

- **Resilience**: System doesn't fail when exact names don't match
- **User-Friendly**: Understands natural language variations
- **Accuracy**: Uses exact database values after semantic matching
- **Context-Aware**: Considers relationships (programs → cohorts → fees)

## 5. Summary

### Architecture Highlights

1. **Session Management**: UUID-based sessions with 10-minute expiry, automatic extension
2. **Conversation Memory**: Stores all Q&A pairs, provides context for follow-up questions
3. **Thinking Model Integration**: Gemini 2.5 Pro with thinking capabilities for transparent reasoning in question analysis and SQL generation
4. **Hybrid Query Processing**: Question Analysis → SQL Generation (with thinking) → SQL Execution → Semantic Fallback → Hydration → Refined SQL
5. **Vector Semantic Index**: 768-dimensional embeddings for 40+ entity types
6. **Context Hydration**: Converts vector hits to full database records for precise SQL refinement
7. **Storage Efficiency**: ~3-5 KB per entity, ~8-12 MB for typical database

### Key Design Decisions

- **Thinking Model**: Gemini 2.5 Pro used for complex reasoning (question analysis, initial SQL), Gemini 2.0 Flash for faster tasks (refinement, answer generation)
- **768-dimensional vectors**: Standard for text-embedding-004, balances accuracy and storage
- **Cosine distance threshold**: 1.5 balances recall vs. precision
- **Batch processing**: 6 items per batch balances API rate limits and speed
- **Content storage**: Keeps human-readable text for debugging and verification
- **Type + ref_id pattern**: Enables hydration back to full database records
- **Thoughts storage**: SQL generation thoughts stored in chat records for transparency and debugging

### Performance Characteristics

- **Indexing**: ~5-10 minutes for 2,000 entities (one-time)
- **Query time**: 10-100ms for vector search (with index)
- **Storage**: Linear growth, ~3-5 KB per entity
- **Memory**: Minimal impact (PostgreSQL handles vector operations efficiently)

This hybrid architecture combines the precision of SQL with the flexibility of semantic search and transparent reasoning through the thinking model, creating a robust natural language querying system that handles real-world user questions effectively. The thinking model provides visibility into the reasoning process, while the semantic index and hydration mechanism ensure accurate results even when users use typos, abbreviations, or informal names.

