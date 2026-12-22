-- Public social profiles shown in the navbar/footer.
ALTER TABLE "CompanyProfile" ADD COLUMN "facebookUrl" TEXT;
ALTER TABLE "CompanyProfile" ADD COLUMN "youtubeUrl" TEXT;
ALTER TABLE "CompanyProfile" ADD COLUMN "tiktokUrl" TEXT;
ALTER TABLE "CompanyProfile" ADD COLUMN "instagramUrl" TEXT;
ALTER TABLE "CompanyProfile" ADD COLUMN "whatsappUrl" TEXT;

-- The generic landing-section draft is replaced by the dedicated About page
-- content model (page copy + slideshow + modules).
DROP TABLE IF EXISTS "LandingSection";

CREATE TABLE "AboutPage" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "tagline" TEXT,
  "intro" TEXT,
  "bannerUrl" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AboutPage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AboutSlide" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'image',
  "url" TEXT,
  "title" TEXT,
  "caption" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AboutSlide_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AboutSlide_sortOrder_idx" ON "AboutSlide"("sortOrder");
CREATE INDEX "AboutSlide_isActive_idx" ON "AboutSlide"("isActive");

CREATE TABLE "AboutModule" (
  "id" TEXT NOT NULL,
  "icon" TEXT,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AboutModule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AboutModule_sortOrder_idx" ON "AboutModule"("sortOrder");
CREATE INDEX "AboutModule_isActive_idx" ON "AboutModule"("isActive");

-- Dedicated permission for the about-page editor.
INSERT INTO "Permission" ("id", "code", "name", "group")
VALUES (
  gen_random_uuid()::text,
  'about.manage',
  'Manage about page content',
  'Company'
)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id"
FROM "Role" r
CROSS JOIN "Permission" p
WHERE r."name" = 'ADMIN'
  AND p."code" = 'about.manage'
ON CONFLICT DO NOTHING;
