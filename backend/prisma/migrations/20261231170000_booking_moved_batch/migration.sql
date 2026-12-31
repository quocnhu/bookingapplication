-- Track which move/merge operation brought a booking onto another bus so
-- "Take out moved bookings" restores exactly that group in one action.
ALTER TABLE "Booking" ADD COLUMN "movedBatchId" TEXT;

-- Legacy rows with a still-existing source bus: group by that source bus id.
UPDATE "Booking"
SET "movedBatchId" = "movedFromBusId"
WHERE "movedFromBusId" IS NOT NULL;
