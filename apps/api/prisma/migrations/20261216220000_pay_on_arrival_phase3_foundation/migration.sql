-- D-042: distinct pay-on-arrival lifecycle and deterministic Phase 3 foundations.

ALTER TYPE "BookingStatus" ADD VALUE IF NOT EXISTS 'ARRIVAL_RESERVED';

CREATE TYPE "ExperienceCategory" AS ENUM (
  'FARM_VISIT', 'PATTI_SAMAYAL', 'FARM_STAY', 'WORK_AT_FARM',
  'NATURAL_LIVING', 'GROUP_PROGRAM', 'SEASONAL'
);
CREATE TYPE "GroupProgramType" AS ENUM ('SCHOOL', 'CORPORATE', 'COMMUNITY');
CREATE TYPE "GroupProgramStatus" AS ENUM ('REQUESTED', 'QUOTED', 'ACCEPTED', 'DECLINED', 'CONVERTED');
CREATE TYPE "CustomerTripStatus" AS ENUM ('PLANNING', 'BOOKED', 'COMPLETED');
CREATE TYPE "LoyaltyTier" AS ENUM ('EXPLORER', 'HARVEST_FRIEND', 'PATRON');
CREATE TYPE "LoyaltyEntryType" AS ENUM ('EARN_VISIT', 'REDEEM_BOOKING', 'ADJUSTMENT');
CREATE TYPE "CommissionReceivableStatus" AS ENUM ('OUTSTANDING', 'SETTLED');

ALTER TABLE "platform_commercial_configs"
  ADD COLUMN "sms_otp_enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "pay_on_arrival_enabled" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "pay_on_arrival_max_active_per_customer" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "pay_on_arrival_no_show_grace_hours" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "loyalty_points_per_100_inr" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "platform_commercial_configs_poa_max_check"
    CHECK ("pay_on_arrival_max_active_per_customer" BETWEEN 1 AND 10),
  ADD CONSTRAINT "platform_commercial_configs_poa_grace_check"
    CHECK ("pay_on_arrival_no_show_grace_hours" BETWEEN 1 AND 24),
  ADD CONSTRAINT "platform_commercial_configs_loyalty_rate_check"
    CHECK ("loyalty_points_per_100_inr" >= 0);

ALTER TABLE "experiences"
  ADD COLUMN "category" "ExperienceCategory" NOT NULL DEFAULT 'FARM_VISIT',
  ADD COLUMN "duration_days" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "valid_from" DATE,
  ADD COLUMN "valid_to" DATE,
  ADD COLUMN "seasonal_notes" TEXT,
  ADD CONSTRAINT "experiences_duration_days_check" CHECK ("duration_days" > 0),
  ADD CONSTRAINT "experiences_valid_window_check"
    CHECK ("valid_from" IS NULL OR "valid_to" IS NULL OR "valid_to" >= "valid_from");
CREATE INDEX "experiences_category_is_active_idx" ON "experiences"("category", "is_active");

ALTER TABLE "bookings"
  ADD COLUMN "arrival_payment_method" TEXT,
  ADD COLUMN "arrival_receipt_reference" TEXT,
  ADD COLUMN "arrival_collected_at" TIMESTAMP(3),
  ADD COLUMN "arrival_collected_by_id" UUID,
  ADD CONSTRAINT "bookings_arrival_payment_method_check"
    CHECK ("arrival_payment_method" IS NULL OR "arrival_payment_method" IN ('CASH', 'FARM_UPI')),
  ADD CONSTRAINT "bookings_arrival_receipt_check"
    CHECK ("arrival_payment_method" IS NULL OR NULLIF(BTRIM("arrival_receipt_reference"), '') IS NOT NULL);
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_arrival_collected_by_id_fkey"
  FOREIGN KEY ("arrival_collected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep one active farm booking per day across online holds, arrival reservations, and completed visits.
DROP INDEX IF EXISTS "bookings_active_farm_date_uidx";
CREATE UNIQUE INDEX "bookings_active_farm_date_uidx"
  ON "bookings"("farm_id", "slot_date")
  WHERE "status" IN ('PENDING_PAYMENT', 'ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED');
CREATE INDEX "bookings_arrival_reservations_idx"
  ON "bookings"("customer_user_id", "status", "created_at")
  WHERE "status" = 'ARRIVAL_RESERVED';

CREATE TABLE "commission_receivables" (
  "id" UUID NOT NULL,
  "booking_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "partner_user_id" UUID NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "status" "CommissionReceivableStatus" NOT NULL DEFAULT 'OUTSTANDING',
  "settlement_reference" TEXT,
  "settled_at" TIMESTAMP(3),
  "settled_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "commission_receivables_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "commission_receivables_amount_check" CHECK ("amount_paise" > 0),
  CONSTRAINT "commission_receivables_settlement_check"
    CHECK (("status" = 'OUTSTANDING' AND "settled_at" IS NULL) OR ("status" = 'SETTLED' AND "settled_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "commission_receivables_booking_id_key" ON "commission_receivables"("booking_id");
CREATE INDEX "commission_receivables_status_created_at_idx" ON "commission_receivables"("status", "created_at");
CREATE INDEX "commission_receivables_partner_user_id_status_idx" ON "commission_receivables"("partner_user_id", "status");
ALTER TABLE "commission_receivables"
  ADD CONSTRAINT "commission_receivables_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "commission_receivables_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "commission_receivables_partner_user_id_fkey" FOREIGN KEY ("partner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "commission_receivables_settled_by_id_fkey" FOREIGN KEY ("settled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "group_program_requests" (
  "id" UUID NOT NULL,
  "customer_user_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "program_type" "GroupProgramType" NOT NULL,
  "preferred_start_date" DATE NOT NULL,
  "preferred_end_date" DATE NOT NULL,
  "estimated_guests" INTEGER NOT NULL,
  "requirements" TEXT,
  "status" "GroupProgramStatus" NOT NULL DEFAULT 'REQUESTED',
  "quoted_total_paise" INTEGER,
  "host_notes" TEXT,
  "converted_booking_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "group_program_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "group_program_requests_date_window_check" CHECK ("preferred_end_date" >= "preferred_start_date"),
  CONSTRAINT "group_program_requests_guest_count_check" CHECK ("estimated_guests" > 0),
  CONSTRAINT "group_program_requests_quote_check" CHECK ("quoted_total_paise" IS NULL OR "quoted_total_paise" >= 0)
);
CREATE UNIQUE INDEX "group_program_requests_converted_booking_id_key" ON "group_program_requests"("converted_booking_id");
CREATE INDEX "group_program_requests_farm_id_status_created_at_idx" ON "group_program_requests"("farm_id", "status", "created_at");
CREATE INDEX "group_program_requests_customer_user_id_created_at_idx" ON "group_program_requests"("customer_user_id", "created_at");
ALTER TABLE "group_program_requests"
  ADD CONSTRAINT "group_program_requests_customer_user_id_fkey" FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "group_program_requests_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "group_program_requests_converted_booking_id_fkey" FOREIGN KEY ("converted_booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "customer_trips" (
  "id" UUID NOT NULL,
  "customer_user_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "start_date" DATE,
  "end_date" DATE,
  "notes" TEXT,
  "status" "CustomerTripStatus" NOT NULL DEFAULT 'PLANNING',
  "share_slug" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_trips_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_trips_date_window_check" CHECK ("start_date" IS NULL OR "end_date" IS NULL OR "end_date" >= "start_date")
);
CREATE UNIQUE INDEX "customer_trips_share_slug_key" ON "customer_trips"("share_slug");
CREATE INDEX "customer_trips_customer_user_id_updated_at_idx" ON "customer_trips"("customer_user_id", "updated_at");
ALTER TABLE "customer_trips" ADD CONSTRAINT "customer_trips_customer_user_id_fkey"
  FOREIGN KEY ("customer_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "customer_trip_stops" (
  "id" UUID NOT NULL,
  "trip_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "planned_date" DATE,
  "experience_id" UUID,
  "booking_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_trip_stops_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customer_trip_stops_trip_id_sort_order_key" ON "customer_trip_stops"("trip_id", "sort_order");
CREATE INDEX "customer_trip_stops_farm_id_planned_date_idx" ON "customer_trip_stops"("farm_id", "planned_date");
ALTER TABLE "customer_trip_stops"
  ADD CONSTRAINT "customer_trip_stops_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "customer_trips"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_trip_stops_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_trip_stops_experience_id_fkey" FOREIGN KEY ("experience_id") REFERENCES "experiences"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_trip_stops_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "loyalty_accounts" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "points_balance" INTEGER NOT NULL DEFAULT 0,
  "lifetime_points" INTEGER NOT NULL DEFAULT 0,
  "tier" "LoyaltyTier" NOT NULL DEFAULT 'EXPLORER',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "loyalty_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "loyalty_accounts_points_check" CHECK ("points_balance" >= 0 AND "lifetime_points" >= 0)
);
CREATE UNIQUE INDEX "loyalty_accounts_user_id_key" ON "loyalty_accounts"("user_id");
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "loyalty_ledger" (
  "id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "booking_id" UUID,
  "entry_type" "LoyaltyEntryType" NOT NULL,
  "points_delta" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loyalty_ledger_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "loyalty_ledger_booking_id_entry_type_key" ON "loyalty_ledger"("booking_id", "entry_type");
CREATE INDEX "loyalty_ledger_account_id_created_at_idx" ON "loyalty_ledger"("account_id", "created_at");
ALTER TABLE "loyalty_ledger"
  ADD CONSTRAINT "loyalty_ledger_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "loyalty_ledger_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
