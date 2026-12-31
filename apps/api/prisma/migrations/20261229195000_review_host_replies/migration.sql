-- Add host reply fields to booking_reviews
ALTER TABLE "booking_reviews" ADD COLUMN IF NOT EXISTS "host_reply" TEXT;
ALTER TABLE "booking_reviews" ADD COLUMN IF NOT EXISTS "host_replied_at" TIMESTAMP(3);
ALTER TABLE "booking_reviews" ADD COLUMN IF NOT EXISTS "host_replied_by_id" UUID;
