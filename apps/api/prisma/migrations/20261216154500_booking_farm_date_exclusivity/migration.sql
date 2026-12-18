-- Add farm-date tracking and unpaid hold expiration to bookings
ALTER TABLE "bookings" ADD COLUMN "slot_date" DATE;
ALTER TABLE "bookings" ADD COLUMN "expires_at" TIMESTAMP(3);

-- Backfill slot_date from the linked availability slot
UPDATE "bookings" b
SET "slot_date" = s."slot_date"
FROM "availability_slots" s
WHERE b."slot_id" = s."id" AND b."slot_date" IS NULL;

-- Backfill 15-minute expiry window for any existing PENDING_PAYMENT holds
UPDATE "bookings"
SET "expires_at" = "created_at" + INTERVAL '15 minutes'
WHERE "status" = 'PENDING_PAYMENT' AND "expires_at" IS NULL;

-- Resolve any pre-existing duplicate active bookings per (farm_id, slot_date)
-- Priority: CHECKED_IN -> COMPLETED -> CONFIRMED -> PENDING_PAYMENT -> newest
WITH ranked AS (
  SELECT
    "id",
    "status",
    ROW_NUMBER() OVER (
      PARTITION BY "farm_id", "slot_date"
      ORDER BY
        CASE "status"
          WHEN 'CHECKED_IN' THEN 1
          WHEN 'COMPLETED' THEN 2
          WHEN 'CONFIRMED' THEN 3
          WHEN 'PENDING_PAYMENT' THEN 4
          ELSE 99
        END ASC,
        "created_at" DESC,
        "id" DESC
    ) AS rn
  FROM "bookings"
  WHERE "status" IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED')
),
losers AS (
  SELECT "id", "status" FROM ranked WHERE rn > 1
)
UPDATE "bookings" b
SET
  "status" = CASE WHEN l."status" = 'PENDING_PAYMENT' THEN 'EXPIRED'::"BookingStatus" ELSE 'CANCELLED'::"BookingStatus" END,
  "cancelled_at" = CASE WHEN l."status" = 'PENDING_PAYMENT' THEN b."cancelled_at" ELSE COALESCE(b."cancelled_at", NOW()) END,
  "cancellation_reason" = COALESCE(b."cancellation_reason", 'Closed during single-group farm-date exclusivity migration'),
  "updated_at" = NOW()
FROM losers l
WHERE b."id" = l."id";

UPDATE "payments" p
SET "status" = 'FAILED'::"PaymentStatus", "updated_at" = NOW()
FROM "bookings" b
WHERE p."booking_id" = b."id"
  AND b."status" IN ('CANCELLED', 'EXPIRED')
  AND p."status" = 'CREATED';

UPDATE "qr_visit_passes" q
SET "status" = 'REVOKED'::"QrPassStatus", "updated_at" = NOW()
FROM "bookings" b
WHERE q."booking_id" = b."id"
  AND b."status" IN ('CANCELLED', 'EXPIRED')
  AND q."status" IN ('ISSUED', 'CHECKED_IN');

-- Recompute booked_seats accurately from surviving holding bookings and reopen FULL slots if capacity freed
WITH seat_totals AS (
  SELECT
    s."id" AS slot_id,
    COALESCE(SUM(CASE WHEN b."status" IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED') THEN b."guest_count" ELSE 0 END), 0)::INTEGER AS active_seats
  FROM "availability_slots" s
  LEFT JOIN "bookings" b ON b."slot_id" = s."id"
  GROUP BY s."id"
)
UPDATE "availability_slots" s
SET
  "booked_seats" = st.active_seats,
  "status" = CASE
    WHEN s."status" = 'FULL'::"SlotStatus" AND st.active_seats < s."total_capacity" THEN 'OPEN'::"SlotStatus"
    ELSE s."status"
  END,
  "updated_at" = NOW()
FROM seat_totals st
WHERE s."id" = st.slot_id;

ALTER TABLE "bookings" ALTER COLUMN "slot_date" SET NOT NULL;

CREATE INDEX "bookings_farm_id_slot_date_status_idx" ON "bookings"("farm_id", "slot_date", "status");

-- Enforce whole-farm single-group exclusivity per date at the PostgreSQL level
CREATE UNIQUE INDEX "bookings_active_farm_date_uidx"
ON "bookings" ("farm_id", "slot_date")
WHERE "status" IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED');
