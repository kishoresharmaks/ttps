-- Multi-date range bookings support
ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "end_slot_date" DATE,
  ADD COLUMN IF NOT EXISTS "days_count" INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_days_count_positive'
  ) THEN
    ALTER TABLE "bookings"
      ADD CONSTRAINT "bookings_days_count_positive" CHECK ("days_count" >= 1 AND "days_count" <= 30);
  END IF;
END $$;

UPDATE "bookings"
SET "end_slot_date" = "slot_date"
WHERE "end_slot_date" IS NULL;

CREATE TABLE IF NOT EXISTS "booking_slots" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "booking_id" UUID NOT NULL,
  "slot_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "slot_date" DATE NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "booking_slots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "booking_slots_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "booking_slots_slot_id_fkey"
    FOREIGN KEY ("slot_id") REFERENCES "availability_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "booking_slots_farm_id_fkey"
    FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "booking_slots_booking_id_slot_id_key"
  ON "booking_slots"("booking_id", "slot_id");

CREATE INDEX IF NOT EXISTS "booking_slots_farm_id_slot_date_idx"
  ON "booking_slots"("farm_id", "slot_date");

CREATE INDEX IF NOT EXISTS "booking_slots_slot_id_idx"
  ON "booking_slots"("slot_id");

-- Backfill existing bookings into booking_slots idempotently
INSERT INTO "booking_slots" ("booking_id", "slot_id", "farm_id", "slot_date")
SELECT b."id", b."slot_id", b."farm_id", b."slot_date"
FROM "bookings" b
ON CONFLICT ("booking_id", "slot_id") DO NOTHING;
