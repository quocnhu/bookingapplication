-- Special booking table:
-- 1) Per-tour flag so admins can choose which tour(s) are handled in the
--    dedicated special bookings table on the Dispatch Board (e.g. Mui Ne).
-- 2) Permission that gates visibility of that table/data. Admins always have
--    access; grant it to a specific user/role from the Users/Roles screens.
ALTER TABLE "Tour"
ADD COLUMN IF NOT EXISTS "isSpecialTour" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Tour"
SET "isSpecialTour" = true
WHERE "name" ILIKE '%Mui Ne%'
   OR COALESCE("slug", '') ILIKE '%mui-ne%';

INSERT INTO "Permission" ("id", "code", "name", "group")
VALUES (
  gen_random_uuid()::text,
  'special_tour.read',
  'View special-tour booking table',
  'Assignment'
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."name" = 'ADMIN'
  AND p."code" = 'special_tour.read'
ON CONFLICT DO NOTHING;
