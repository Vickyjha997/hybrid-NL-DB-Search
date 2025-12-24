-- Simplify ConversationSessionVector table - remove redundant columns
-- Only keep: session_id (link to ChatSession), summary (text), embedding (vector)

-- Drop unnecessary columns
ALTER TABLE "ConversationSessionVector" 
DROP COLUMN IF EXISTS "username",
DROP COLUMN IF EXISTS "content",
DROP COLUMN IF EXISTS "chat_count",
DROP COLUMN IF EXISTS "updated_at";

-- Drop index that's no longer needed (username index)
DROP INDEX IF EXISTS "ConversationSessionVector_username_idx";

-- Add foreign key constraint to link session_id to ChatSession table
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint 
        WHERE conname = 'ConversationSessionVector_session_id_fkey'
    ) THEN
        ALTER TABLE "ConversationSessionVector" 
        ADD CONSTRAINT "ConversationSessionVector_session_id_fkey" 
        FOREIGN KEY ("session_id") REFERENCES "ChatSession"("session_id") 
        ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Note: We keep created_at for tracking when the vector was indexed
-- Note: session_id unique index is still needed (ensures one vector per session)
-- Note: embedding vector index is still needed (for similarity search)

