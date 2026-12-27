-- Alternative / translated tour names for matching OTA booking emails.
ALTER TABLE "Tour"
ADD COLUMN IF NOT EXISTS "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Known localized Viator product name for the airport transfer tour.
UPDATE "Tour"
SET "aliases" = array_append("aliases", '私人机场接送服务 - 胡志明市')
WHERE "code" = 'TOUR-0003'
  AND NOT ('私人机场接送服务 - 胡志明市' = ANY("aliases"));

-- Backfill bookings previously left unlinked because the OTA used that
-- localized name instead of the English tour name.
UPDATE "Booking" b
SET "tourId" = t."id",
    "tourType" = COALESCE(b."tourType", t."type")
FROM "Tour" t
WHERE b."tourId" IS NULL
  AND t."code" = 'TOUR-0003'
  AND btrim(b."tourName") = '私人机场接送服务 - 胡志明市';

-- Repair auto-created ghost buses whose label/type came from the unmatched
-- localized name.
UPDATE "Assignment" a
SET "tourName" = t."name",
    "tourType" = COALESCE(a."tourType", t."type"),
    "executionMode" = CASE
      WHEN t."requiresGuide" = false
        THEN 'COMPANY_DRIVER_ONLY'::"AssignmentExecutionMode"
      ELSE a."executionMode"
    END
FROM "Booking" b
JOIN "Tour" t ON t."id" = b."tourId"
WHERE b."assignmentId" = a."id"
  AND t."code" = 'TOUR-0003'
  AND btrim(b."tourName") = '私人机场接送服务 - 胡志明市';
