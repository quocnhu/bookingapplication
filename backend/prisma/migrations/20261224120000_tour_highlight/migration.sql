-- Admin-controlled homepage highlight flag.
ALTER TABLE "Tour"
ADD COLUMN IF NOT EXISTS "isHighlight" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Tour_isHighlight_idx" ON "Tour"("isHighlight");
