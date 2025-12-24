// scripts/run-chat-memory-migration.js
// Run this script to execute the manual SQL migration for chat memory tables

import dotenv from "dotenv";
dotenv.config();

import prismaPkg from "../prisma/generated/prisma/index.js";
const { PrismaClient } = prismaPkg;
const prisma = new PrismaClient();

const migrationSQL = `
-- Create ChatSession table
CREATE TABLE IF NOT EXISTS "ChatSession" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChatSession_pkey" PRIMARY KEY ("id")
);

-- Create Chat table
CREATE TABLE IF NOT EXISTS "Chat" (
    "id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "raw_response" TEXT,
    "formatted_response" TEXT NOT NULL,
    "sql_query" TEXT,
    "username" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Chat_pkey" PRIMARY KEY ("id")
);

-- Create indexes
CREATE UNIQUE INDEX IF NOT EXISTS "ChatSession_session_id_key" ON "ChatSession"("session_id");
CREATE INDEX IF NOT EXISTS "ChatSession_session_id_idx" ON "ChatSession"("session_id");
CREATE INDEX IF NOT EXISTS "ChatSession_expires_at_idx" ON "ChatSession"("expires_at");
CREATE INDEX IF NOT EXISTS "Chat_session_id_idx" ON "Chat"("session_id");
CREATE INDEX IF NOT EXISTS "Chat_created_at_idx" ON "Chat"("created_at");

-- Add foreign key constraint
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'Chat_session_id_fkey'
    ) THEN
        ALTER TABLE "Chat" ADD CONSTRAINT "Chat_session_id_fkey" 
        FOREIGN KEY ("session_id") REFERENCES "ChatSession"("session_id") 
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
`;

async function runMigration() {
  try {
    console.log("🚀 Starting chat memory migration...");
    
    // Execute each statement separately
    console.log("\n1️⃣ Creating ChatSession table...");
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "ChatSession" (
        "id" TEXT NOT NULL,
        "session_id" TEXT NOT NULL,
        "username" TEXT NOT NULL,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "last_activity_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "expires_at" TIMESTAMP(3) NOT NULL,
        CONSTRAINT "ChatSession_pkey" PRIMARY KEY ("id")
      );
    `).catch(err => {
      if (!err.message.includes('already exists')) throw err;
      console.log("   ⚠️  ChatSession table already exists");
    });

    console.log("2️⃣ Creating Chat table...");
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "Chat" (
        "id" TEXT NOT NULL,
        "session_id" TEXT NOT NULL,
        "question" TEXT NOT NULL,
        "raw_response" TEXT,
        "formatted_response" TEXT NOT NULL,
        "sql_query" TEXT,
        "username" TEXT NOT NULL,
        "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Chat_pkey" PRIMARY KEY ("id")
      );
    `).catch(err => {
      if (!err.message.includes('already exists')) throw err;
      console.log("   ⚠️  Chat table already exists");
    });

    console.log("3️⃣ Creating indexes...");
    const indexStatements = [
      `CREATE UNIQUE INDEX IF NOT EXISTS "ChatSession_session_id_key" ON "ChatSession"("session_id");`,
      `CREATE INDEX IF NOT EXISTS "ChatSession_session_id_idx" ON "ChatSession"("session_id");`,
      `CREATE INDEX IF NOT EXISTS "ChatSession_expires_at_idx" ON "ChatSession"("expires_at");`,
      `CREATE INDEX IF NOT EXISTS "Chat_session_id_idx" ON "Chat"("session_id");`,
      `CREATE INDEX IF NOT EXISTS "Chat_created_at_idx" ON "Chat"("created_at");`
    ];

    for (const stmt of indexStatements) {
      await prisma.$executeRawUnsafe(stmt).catch(err => {
        if (!err.message.includes('already exists')) throw err;
      });
    }

    console.log("4️⃣ Adding foreign key constraint...");
    await prisma.$executeRawUnsafe(`
      DO $$ 
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint 
          WHERE conname = 'Chat_session_id_fkey'
        ) THEN
          ALTER TABLE "Chat" ADD CONSTRAINT "Chat_session_id_fkey" 
          FOREIGN KEY ("session_id") REFERENCES "ChatSession"("session_id") 
          ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;
    `).catch(err => {
      if (!err.message.includes('already exists') && !err.message.includes('duplicate')) throw err;
      console.log("   ⚠️  Foreign key constraint already exists");
    });

    console.log("\n✅ Migration completed successfully!");
    console.log("\n📊 Verifying tables...");

    // Verify tables were created
    const tables = await prisma.$queryRawUnsafe(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
        AND table_name IN ('ChatSession', 'Chat')
      ORDER BY table_name;
    `);

    console.log("Created tables:");
    tables.forEach(table => {
      console.log(`  ✅ ${table.table_name}`);
    });

  } catch (error) {
    console.error("❌ Migration failed:", error.message);
    console.error(error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runMigration();

