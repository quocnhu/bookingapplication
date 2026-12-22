-- Branches / Regions:
-- - Region groups tours into their own table on the Dispatch Board.
-- - A tour belongs to at most one region (General = regionId NULL).
-- - Users can be linked to regions (UserRegion) to see those region tables.
CREATE TABLE IF NOT EXISTS "Region" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Region_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Region_name_key" ON "Region"("name");

CREATE TABLE IF NOT EXISTS "UserRegion" (
    "userId" TEXT NOT NULL,
    "regionId" TEXT NOT NULL,

    CONSTRAINT "UserRegion_pkey" PRIMARY KEY ("userId","regionId")
);

CREATE INDEX IF NOT EXISTS "UserRegion_regionId_idx" ON "UserRegion"("regionId");

ALTER TABLE "UserRegion"
ADD CONSTRAINT "UserRegion_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserRegion"
ADD CONSTRAINT "UserRegion_regionId_fkey"
FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Tour" ADD COLUMN IF NOT EXISTS "regionId" TEXT;

ALTER TABLE "Tour"
ADD CONSTRAINT "Tour_regionId_fkey"
FOREIGN KEY ("regionId") REFERENCES "Region"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "Tour_regionId_idx" ON "Tour"("regionId");

-- Migrate existing special tours (Mui Ne) into a default Central Region.
DO $$
DECLARE
    central_id TEXT;
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'Tour' AND column_name = 'isSpecialTour'
    ) THEN
        IF EXISTS (SELECT 1 FROM "Tour" WHERE "isSpecialTour" = true) THEN
            INSERT INTO "Region" ("id", "name", "description", "color", "updatedAt")
            VALUES (
                gen_random_uuid()::text,
                'Central Region',
                'Central Vietnam tours (e.g. Mui Ne)',
                '#fa8c16',
                CURRENT_TIMESTAMP
            )
            ON CONFLICT ("name") DO NOTHING;

            SELECT "id" INTO central_id FROM "Region" WHERE "name" = 'Central Region';
            UPDATE "Tour"
            SET "regionId" = central_id
            WHERE "isSpecialTour" = true AND "regionId" IS NULL;
        END IF;
        ALTER TABLE "Tour" DROP COLUMN "isSpecialTour";
    END IF;
END $$;

-- Dedicated permission to create/edit regions and assign tours to them.
INSERT INTO "Permission" ("id", "code", "name", "group")
VALUES (
    gen_random_uuid()::text,
    'region.manage',
    'Manage regions & tour groups',
    'Assignment'
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."name" = 'ADMIN'
  AND p."code" = 'region.manage'
ON CONFLICT DO NOTHING;
