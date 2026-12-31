-- Remove the unused alternative/translated tour-name matching feature.
ALTER TABLE "Tour" DROP COLUMN IF EXISTS "aliases";
