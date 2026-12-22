-- TripAdvisor link on the company profile (shown in the public footer).
ALTER TABLE "CompanyProfile" ADD COLUMN "tripadvisorUrl" TEXT;

-- Homepage hero banner slideshow pictures.
CREATE TABLE "Banner" (
  "id" TEXT NOT NULL,
  "imageUrl" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "title" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Banner_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Banner_sortOrder_idx" ON "Banner"("sortOrder");
CREATE INDEX "Banner_isActive_idx" ON "Banner"("isActive");
