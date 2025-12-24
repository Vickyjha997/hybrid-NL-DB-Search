# Prisma Generate Guide

## Current Situation

The `prisma generate` command fails due to the Vector type in `SemanticIndex` model. However, your application is working fine because:

1. ✅ The Prisma client was already generated previously
2. ✅ Your code uses raw SQL for Vector operations (`$queryRawUnsafe`, `$executeRawUnsafe`)
3. ✅ The new ChatSession and Chat tables work via raw SQL (as we did in the migration)

## When You Need to Regenerate

You only need to regenerate if:
- You want TypeScript types for `ChatSession` and `Chat` models
- You're making schema changes that require new client code
- You're updating Prisma version

## How to Generate (When Needed)

### Option 1: Temporary Comment (Recommended)

Since Vector operations use raw SQL anyway, you can temporarily comment it out:

1. **Comment the Vector field:**
   ```prisma
   model SemanticIndex {
     id        String   @id @default(uuid())
     type      String
     ref_id    String
     content   String?
     // embedding Bytes?   @db.Vector(768)  // Using raw SQL anyway
   }
   ```

2. **Generate client:**
   ```bash
   npx prisma generate
   ```

3. **Restore the Vector field** (uncomment it)

This is safe because your code doesn't use Prisma ORM for the embedding field - it uses raw SQL.

### Option 2: Stop Running Processes First

If you get file locking errors (EPERM), make sure to:

1. Stop your Node.js server/process
2. Close any IDE that might have Prisma client loaded
3. Then run `npx prisma generate`

### Option 3: Continue As-Is (Current State)

You can continue using the existing generated client. The application works because:
- Existing models work fine
- New tables are accessed via raw SQL in `sessionManager.js` and `memoryContextBuilder.js`
- Vector operations use raw SQL

## Important Notes

- The Vector type validation error is a Prisma limitation, not a database issue
- Your database has the Vector column and it works with raw SQL
- The embedding field functionality is unaffected
- You can manually add TypeScript types for ChatSession/Chat if needed for IDE autocomplete

