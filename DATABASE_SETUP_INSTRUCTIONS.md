# Database Setup Instructions for Agentic Memory

## Current Situation

Due to a pre-existing `Vector` type in the `SemanticIndex` model, Prisma migrations cannot be automatically generated. However, your existing codebase is working, which means the Prisma client was generated previously.

## Recommended Approach: Manual SQL Migration

Since you have a production database with existing data, the safest approach is to run the manual SQL migration that only adds the new tables without affecting existing ones.

### Step 1: Run the SQL Migration

Execute the SQL from `prisma/migrations/manual_add_chat_memory.sql` on your PostgreSQL database.

**Option A: Using psql command line**
```bash
psql -h 34.180.37.57 -p 5432 -U your_username -d pmdb -f prisma/migrations/manual_add_chat_memory.sql
```

**Option B: Using a database GUI tool** (pgAdmin, DBeaver, etc.)
1. Connect to your database
2. Open a new SQL query window
3. Copy and paste the contents of `prisma/migrations/manual_add_chat_memory.sql`
4. Execute the query

**Option C: Using Prisma Studio or direct connection**
```bash
# Connect to database and run SQL
psql "postgresql://user:password@34.180.37.57:5432/pmdb" -f prisma/migrations/manual_add_chat_memory.sql
```

### Step 2: Verify Tables Were Created

After running the migration, verify the tables exist:

```sql
-- Check if tables exist
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public' 
  AND table_name IN ('ChatSession', 'Chat');

-- Check table structure
\d "ChatSession"
\d "Chat"
```

### Step 3: Generate Prisma Client (If Needed)

If you need to regenerate the Prisma client to include the new models, you have a few options:

**Option A: Temporarily comment out Vector field**
1. In `prisma/schema.prisma`, temporarily change:
   ```prisma
   embedding Bytes?   @db.Vector(768)
   ```
   to:
   ```prisma
   // embedding Bytes?   @db.Vector(768)  // Commented for client generation
   ```

2. Run: `npx prisma generate`

3. Restore the Vector field (your code uses raw SQL anyway, so the field definition is mainly for documentation)

**Option B: Use existing generated client**
If your existing Prisma client works, you can continue using it. The new models will be available once the tables exist in the database, even if they're not in the generated client types (TypeScript will complain, but JavaScript will work).

**Option C: Use Prisma's introspection** (after tables exist)
```bash
npx prisma db pull  # This will update schema.prisma from database
# Then manually restore the Vector type
npx prisma generate
```

## What the Migration Does

The SQL migration will:
1. ✅ Create `ChatSession` table with all required fields
2. ✅ Create `Chat` table with all required fields  
3. ✅ Create all necessary indexes for performance
4. ✅ Create foreign key relationship between Chat and ChatSession
5. ✅ Use `IF NOT EXISTS` clauses to avoid errors if run multiple times

**It does NOT:**
- ❌ Modify any existing tables
- ❌ Drop any data
- ❌ Affect the Vector/embedding functionality

## Verification After Migration

Test that everything works:

```bash
# Start your server
npm start

# Test the API
curl -X POST http://localhost:3000/api/search \
  -H "Content-Type: application/json" \
  -d '{"question": "How many cohorts are there?"}'
```

Check your database to see if a new session and chat record were created:

```sql
SELECT * FROM "ChatSession" ORDER BY created_at DESC LIMIT 1;
SELECT * FROM "Chat" ORDER BY created_at DESC LIMIT 1;
```

## Troubleshooting

### Error: "relation already exists"
This means the tables were already created. The migration uses `IF NOT EXISTS` so it's safe to run again.

### Error: "permission denied"
Make sure your database user has CREATE TABLE permissions.

### Error: "column does not exist" when using Prisma
If you get TypeScript errors about missing types, you may need to regenerate the Prisma client using one of the options above.

## Notes

- The Vector type issue is a known Prisma limitation with pgvector
- Your existing code uses raw SQL (`$queryRawUnsafe`, `$executeRawUnsafe`) for Vector operations, so this doesn't affect functionality
- Once the tables are created, the application code will work immediately
- All new functionality (session management, memory storage) will work as soon as the tables exist

