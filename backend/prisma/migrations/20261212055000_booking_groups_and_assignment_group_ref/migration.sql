-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "groupRef" TEXT;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "parentBookingId" TEXT;

-- AlterTable
ALTER TABLE "TourPrivatePaxPrice" ALTER COLUMN "pricePerPerson" SET DATA TYPE DECIMAL(65,30);

-- CreateIndex
CREATE INDEX "Assignment_groupRef_idx" ON "Assignment"("groupRef");

-- CreateIndex
CREATE INDEX "Booking_parentBookingId_idx" ON "Booking"("parentBookingId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_parentBookingId_fkey" FOREIGN KEY ("parentBookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

