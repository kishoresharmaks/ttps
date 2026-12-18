-- Additive schema updates for OTP challenges, offline payment reconciliation,
-- webhook idempotency, provider refund tracking, payout evidence, and pending DDDP uniqueness.

ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'OFFLINE';

CREATE TABLE "phone_otp_challenges" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 5,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phone_otp_challenges_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "phone_otp_challenges_user_id_purpose_created_at_idx"
    ON "phone_otp_challenges"("user_id", "purpose", "created_at");

ALTER TABLE "phone_otp_challenges"
    ADD CONSTRAINT "phone_otp_challenges_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payments"
    ADD COLUMN "receipt_reference" TEXT,
    ADD COLUMN "received_at" TIMESTAMP(3),
    ADD COLUMN "reconciled_by_id" UUID,
    ADD COLUMN "reconciled_reason" TEXT,
    ADD COLUMN "last_webhook_event_id" TEXT;

ALTER TABLE "payments"
    ADD CONSTRAINT "payments_reconciled_by_id_fkey"
    FOREIGN KEY ("reconciled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "provider_order_id" TEXT,
    "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "payment_webhook_events_provider_event_id_key"
    ON "payment_webhook_events"("provider", "event_id");

ALTER TABLE "refunds"
    ADD COLUMN "provider_status" TEXT,
    ADD COLUMN "failure_reason" TEXT,
    ADD COLUMN "gateway_response" JSONB,
    ADD COLUMN "manual_refund_reference" TEXT;

ALTER TABLE "payouts"
    ADD COLUMN "settlement_method" TEXT,
    ADD COLUMN "settlement_reference" TEXT,
    ADD COLUMN "paid_by_id" UUID;

ALTER TABLE "payouts"
    ADD CONSTRAINT "payouts_paid_by_id_fkey"
    FOREIGN KEY ("paid_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Deduplicate any pre-existing multiple PENDING DDDP support requests before adding partial unique index
WITH ranked_dddp AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (PARTITION BY "farm_id" ORDER BY "created_at" DESC, "id" DESC) AS rn
  FROM "dddp_support_requests"
  WHERE "status" = 'PENDING'
)
UPDATE "dddp_support_requests" d
SET "status" = 'CANCELLED'::"DDDPRequestStatus", "updated_at" = NOW()
FROM ranked_dddp r
WHERE d."id" = r."id" AND r.rn > 1;

CREATE UNIQUE INDEX "dddp_support_requests_pending_farm_uidx"
    ON "dddp_support_requests" ("farm_id")
    WHERE "status" = 'PENDING';
