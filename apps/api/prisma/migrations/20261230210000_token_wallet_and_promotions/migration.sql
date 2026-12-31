-- TTPS Token Wallet, Farm Promotion & Discovery Ranking

CREATE TYPE "TokenLedgerType" AS ENUM (
  'PURCHASE_CREDIT',
  'CAMPAIGN_RESERVATION',
  'CAMPAIGN_DAILY_SETTLEMENT',
  'CAMPAIGN_REFUND',
  'ADMIN_CREDIT',
  'ADMIN_DEBIT',
  'PAYMENT_REVERSAL'
);

CREATE TYPE "TokenLedgerDirection" AS ENUM ('CREDIT', 'DEBIT');
CREATE TYPE "TokenPurchaseStatus" AS ENUM ('CREATED', 'PAID', 'FAILED', 'REVERSED');
CREATE TYPE "TokenVerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
CREATE TYPE "PromotionCampaignStatus" AS ENUM ('SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'SUSPENDED');
CREATE TYPE "CampaignSpendStatus" AS ENUM ('SETTLED', 'FAILED', 'REFUNDED');
CREATE TYPE "PlacementType" AS ENUM ('SPONSORED', 'ORGANIC');

CREATE TABLE "token_packs" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "token_quantity" INTEGER NOT NULL,
  "bonus_tokens" INTEGER NOT NULL DEFAULT 0,
  "price_in_paise" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "display_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "token_packs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "token_packs_qty_pos" CHECK ("token_quantity" > 0),
  CONSTRAINT "token_packs_bonus_nonneg" CHECK ("bonus_tokens" >= 0),
  CONSTRAINT "token_packs_price_pos" CHECK ("price_in_paise" > 0)
);
CREATE INDEX "token_packs_is_active_display_order_idx" ON "token_packs"("is_active", "display_order");

CREATE TABLE "token_wallets" (
  "id" UUID NOT NULL,
  "farmer_id" UUID NOT NULL,
  "available_balance" INTEGER NOT NULL DEFAULT 0,
  "bonus_balance" INTEGER NOT NULL DEFAULT 0,
  "reserved_balance" INTEGER NOT NULL DEFAULT 0,
  "lifetime_purchased" INTEGER NOT NULL DEFAULT 0,
  "lifetime_spent" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "token_wallets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "token_wallets_avail_nonneg" CHECK ("available_balance" >= 0),
  CONSTRAINT "token_wallets_bonus_nonneg" CHECK ("bonus_balance" >= 0),
  CONSTRAINT "token_wallets_res_nonneg" CHECK ("reserved_balance" >= 0),
  CONSTRAINT "token_wallets_farmer_id_fkey" FOREIGN KEY ("farmer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "token_wallets_farmer_id_key" ON "token_wallets"("farmer_id");

CREATE TABLE "token_ledger" (
  "id" UUID NOT NULL,
  "wallet_id" UUID NOT NULL,
  "transaction_type" "TokenLedgerType" NOT NULL,
  "direction" "TokenLedgerDirection" NOT NULL,
  "amount" INTEGER NOT NULL,
  "available_balance_after" INTEGER NOT NULL,
  "reserved_balance_after" INTEGER NOT NULL,
  "reference_type" TEXT NOT NULL,
  "reference_id" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "created_by" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "token_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "token_ledger_amount_pos" CHECK ("amount" > 0),
  CONSTRAINT "token_ledger_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "token_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "token_ledger_idempotency_key_key" ON "token_ledger"("idempotency_key");
CREATE INDEX "token_ledger_wallet_id_created_at_idx" ON "token_ledger"("wallet_id", "created_at");
CREATE INDEX "token_ledger_reference_type_reference_id_idx" ON "token_ledger"("reference_type", "reference_id");

CREATE TABLE "token_purchases" (
  "id" UUID NOT NULL,
  "farmer_id" UUID NOT NULL,
  "token_pack_id" UUID NOT NULL,
  "payment_provider" "PaymentProvider" NOT NULL DEFAULT 'RAZORPAY',
  "payment_order_id" TEXT,
  "payment_reference" TEXT,
  "idempotency_key" TEXT,
  "amount_in_paise" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "tokens_purchased" INTEGER NOT NULL,
  "bonus_tokens" INTEGER NOT NULL DEFAULT 0,
  "payment_status" "TokenPurchaseStatus" NOT NULL DEFAULT 'CREATED',
  "verification_status" "TokenVerificationStatus" NOT NULL DEFAULT 'PENDING',
  "failure_reason" TEXT,
  "paid_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "token_purchases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "token_purchases_farmer_id_fkey" FOREIGN KEY ("farmer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "token_purchases_token_pack_id_fkey" FOREIGN KEY ("token_pack_id") REFERENCES "token_packs"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "token_purchases_payment_order_id_key" ON "token_purchases"("payment_order_id");
CREATE UNIQUE INDEX "token_purchases_payment_reference_key" ON "token_purchases"("payment_reference");
CREATE UNIQUE INDEX "token_purchases_idempotency_key_key" ON "token_purchases"("idempotency_key");
CREATE INDEX "token_purchases_farmer_id_created_at_idx" ON "token_purchases"("farmer_id", "created_at");
CREATE INDEX "token_purchases_payment_status_idx" ON "token_purchases"("payment_status");

CREATE TABLE "promotion_levels" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "priority" INTEGER NOT NULL,
  "daily_token_rate" INTEGER NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "display_order" INTEGER NOT NULL DEFAULT 0,
  "configuration" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_levels_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promotion_levels_rate_pos" CHECK ("daily_token_rate" > 0)
);
CREATE UNIQUE INDEX "promotion_levels_code_key" ON "promotion_levels"("code");
CREATE INDEX "promotion_levels_is_active_priority_idx" ON "promotion_levels"("is_active", "priority");

CREATE TABLE "promotion_rate_overrides" (
  "id" UUID NOT NULL,
  "promotion_level_id" UUID NOT NULL,
  "district_id" UUID NOT NULL,
  "daily_token_rate" INTEGER NOT NULL,
  "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effective_until" TIMESTAMP(3),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_rate_overrides_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promotion_rate_overrides_promotion_level_id_fkey" FOREIGN KEY ("promotion_level_id") REFERENCES "promotion_levels"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promotion_rate_overrides_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "promotion_rate_overrides_promotion_level_id_district_id_is__idx" ON "promotion_rate_overrides"("promotion_level_id", "district_id", "is_active");

CREATE TABLE "promotion_configs" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "max_sponsored_slots" INTEGER NOT NULL DEFAULT 2,
  "allowed_durations" JSONB NOT NULL,
  "max_duration_days" INTEGER NOT NULL DEFAULT 30,
  "min_quality_score" INTEGER NOT NULL DEFAULT 0,
  "allow_scheduled_start" BOOLEAN NOT NULL DEFAULT true,
  "organic_weights" JSONB NOT NULL,
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_configs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "promotion_campaigns" (
  "id" UUID NOT NULL,
  "farmer_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "promotion_level_id" UUID NOT NULL,
  "target_district_id" UUID NOT NULL,
  "duration_days" INTEGER NOT NULL,
  "daily_token_rate" INTEGER NOT NULL,
  "total_reserved_tokens" INTEGER NOT NULL,
  "total_spent_tokens" INTEGER NOT NULL DEFAULT 0,
  "remaining_reserved_tokens" INTEGER NOT NULL,
  "status" "PromotionCampaignStatus" NOT NULL DEFAULT 'ACTIVE',
  "idempotency_key" TEXT,
  "starts_at" TIMESTAMP(3) NOT NULL,
  "ends_at" TIMESTAMP(3) NOT NULL,
  "activated_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  "cancel_reason" TEXT,
  "last_served_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "promotion_campaigns_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promotion_campaigns_farmer_id_fkey" FOREIGN KEY ("farmer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "promotion_campaigns_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promotion_campaigns_promotion_level_id_fkey" FOREIGN KEY ("promotion_level_id") REFERENCES "promotion_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "promotion_campaigns_target_district_id_fkey" FOREIGN KEY ("target_district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "promotion_campaigns_idempotency_key_key" ON "promotion_campaigns"("idempotency_key");
CREATE INDEX "promotion_campaigns_status_target_district_id_starts_at_end_idx" ON "promotion_campaigns"("status", "target_district_id", "starts_at", "ends_at");
CREATE INDEX "promotion_campaigns_farmer_id_status_idx" ON "promotion_campaigns"("farmer_id", "status");
CREATE INDEX "promotion_campaigns_farm_id_status_idx" ON "promotion_campaigns"("farm_id", "status");

CREATE TABLE "campaign_spends" (
  "id" UUID NOT NULL,
  "campaign_id" UUID NOT NULL,
  "wallet_id" UUID NOT NULL,
  "ledger_entry_id" UUID,
  "period_index" INTEGER NOT NULL,
  "period_start" TIMESTAMP(3) NOT NULL,
  "period_end" TIMESTAMP(3) NOT NULL,
  "token_amount" INTEGER NOT NULL,
  "status" "CampaignSpendStatus" NOT NULL DEFAULT 'SETTLED',
  "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "campaign_spends_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "campaign_spends_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "campaign_spends_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "token_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "campaign_spends_campaign_id_period_index_key" ON "campaign_spends"("campaign_id", "period_index");
CREATE INDEX "campaign_spends_campaign_id_status_idx" ON "campaign_spends"("campaign_id", "status");

CREATE TABLE "search_impressions" (
  "id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "campaign_id" UUID,
  "search_session_id" TEXT NOT NULL,
  "district_id" UUID,
  "placement_type" "PlacementType" NOT NULL,
  "position" INTEGER NOT NULL,
  "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "search_impressions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "search_impressions_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "search_impressions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "search_impressions_search_session_id_farm_id_placement_type_key" ON "search_impressions"("search_session_id", "farm_id", "placement_type");
CREATE INDEX "search_impressions_campaign_id_recorded_at_idx" ON "search_impressions"("campaign_id", "recorded_at");
CREATE INDEX "search_impressions_farm_id_recorded_at_idx" ON "search_impressions"("farm_id", "recorded_at");

CREATE TABLE "farm_clicks" (
  "id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "campaign_id" UUID,
  "search_session_id" TEXT,
  "click_source" TEXT NOT NULL DEFAULT 'SEARCH',
  "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "farm_clicks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_clicks_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_clicks_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "farm_clicks_campaign_id_recorded_at_idx" ON "farm_clicks"("campaign_id", "recorded_at");
CREATE INDEX "farm_clicks_farm_id_recorded_at_idx" ON "farm_clicks"("farm_id", "recorded_at");

-- Starter non-destructive seed data (Admin can rename/reprice/disable anytime)
INSERT INTO "promotion_configs" ("id", "enabled", "max_sponsored_slots", "allowed_durations", "max_duration_days", "min_quality_score", "allow_scheduled_start", "organic_weights", "updated_at")
VALUES (
  'default',
  true,
  2,
  '[1, 3, 7, 15, 30]'::jsonb,
  30,
  0,
  true,
  '{"locationRelevance":30,"searchCategoryRelevance":25,"profileQuality":20,"ratingsReviews":15,"availabilityFreshness":10}'::jsonb,
  CURRENT_TIMESTAMP
) ON CONFLICT ("id") DO NOTHING;

INSERT INTO "token_packs" ("id", "name", "description", "token_quantity", "bonus_tokens", "price_in_paise", "currency", "is_active", "display_order", "updated_at")
VALUES
  ('11111111-1111-4111-8111-111111111101', 'Starter Pack', 'Ideal for trying a 5-day Search Boost in your district.', 100, 0, 49900, 'INR', true, 1, CURRENT_TIMESTAMP),
  ('11111111-1111-4111-8111-111111111102', 'Growth Pack', 'Best for weekly Featured Farm campaigns with 30 bonus tokens.', 300, 30, 129900, 'INR', true, 2, CURRENT_TIMESTAMP),
  ('11111111-1111-4111-8111-111111111103', 'Pro Farm Pack', 'For peak seasons & multi-week Premium Promotions with 100 bonus tokens.', 700, 100, 249900, 'INR', true, 3, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "promotion_levels" ("id", "code", "name", "description", "priority", "daily_token_rate", "is_active", "display_order", "updated_at")
VALUES
  ('22222222-2222-4222-8222-222222222201', 'search_boost', 'Search Boost', 'Increase visibility in relevant district searches with sponsored eligibility.', 1, 20, true, 1, CURRENT_TIMESTAMP),
  ('22222222-2222-4222-8222-222222222202', 'featured_farm', 'Featured Farm', 'Higher-priority sponsored placement above Search Boost results.', 2, 40, true, 2, CURRENT_TIMESTAMP),
  ('22222222-2222-4222-8222-222222222203', 'premium_promotion', 'Premium Promotion', 'Top-priority sponsored positioning for eligible farms in target district.', 3, 60, true, 3, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
