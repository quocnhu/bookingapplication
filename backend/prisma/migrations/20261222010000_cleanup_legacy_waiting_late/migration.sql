-- Cleanup legacy waiting-list / late-booking naming.
-- Regional tours (tours with a region) keep the same behavior, but the status
-- and booking flag now use region terminology.
ALTER TYPE "AssignmentStatus" RENAME VALUE 'WAITING_LIST' TO 'REGIONAL';
ALTER TABLE "Booking" RENAME COLUMN "lateBooking" TO "regionalBooking";
