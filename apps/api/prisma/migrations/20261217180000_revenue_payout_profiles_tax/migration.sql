-- Non-destructive migration for booking tax/TDS snapshot, host payout requests, deductions, and user payout profiles (D-051)

ALTER TABLE "platform_commercial_configs"
  ADD COLUMN "default_payout_tax_bps" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "bookings"
  ADD COLUMN "payout_tax_bps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "payout_tax_paise" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "payouts"
  ADD COLUMN "requested_by_user_id" UUID,
  ADD COLUMN "gross_amount_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "deduction_paise" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "deduction_reason" TEXT,
  ADD COLUMN "settled_receivable_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "payout_destination_summary" TEXT;

UPDATE "payouts"
SET "gross_amount_paise" = "amount_paise"
WHERE "gross_amount_paise" = 0 AND "amount_paise" > 0;

ALTER TABLE "payouts"
  ADD CONSTRAINT "payouts_requested_by_user_id_fkey"
    FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "payouts_requested_by_user_id_idx" ON "payouts"("requested_by_user_id");

CREATE TABLE "user_payout_profiles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "preferred_method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
  "account_holder_name" TEXT NOT NULL,
  "bank_name" TEXT,
  "account_number" TEXT,
  "ifsc_code" TEXT,
  "upi_id" TEXT,
  "pan_number" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "user_payout_profiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_payout_profiles_user_id_key" ON "user_payout_profiles"("user_id");

ALTER TABLE "user_payout_profiles"
  ADD CONSTRAINT "user_payout_profiles_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
