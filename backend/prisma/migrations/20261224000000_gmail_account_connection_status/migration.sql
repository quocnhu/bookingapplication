-- Track invalid/revoked Gmail refresh tokens so the UI can show a clear
-- "reconnect required" state and background jobs stop retrying blocked
-- mailboxes.
ALTER TABLE "GmailAccount"
ADD COLUMN IF NOT EXISTS "needsReconnect" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "lastError" TEXT,
ADD COLUMN IF NOT EXISTS "lastErrorAt" TIMESTAMP(3);
