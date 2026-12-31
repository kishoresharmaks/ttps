import { z } from 'zod';

// ---------------------------------------------------------------------------
// Token Wallet, Farm Promotion & Discovery Ranking — Shared Contracts
// ---------------------------------------------------------------------------

export const TOKEN_LEDGER_TYPES = [
  'PURCHASE_CREDIT',
  'CAMPAIGN_RESERVATION',
  'CAMPAIGN_DAILY_SETTLEMENT',
  'CAMPAIGN_REFUND',
  'ADMIN_CREDIT',
  'ADMIN_DEBIT',
  'PAYMENT_REVERSAL',
] as const;
export type TokenLedgerType = (typeof TOKEN_LEDGER_TYPES)[number];

export const TOKEN_LEDGER_DIRECTIONS = ['CREDIT', 'DEBIT'] as const;
export type TokenLedgerDirection = (typeof TOKEN_LEDGER_DIRECTIONS)[number];

export const PROMOTION_CAMPAIGN_STATUSES = [
  'SCHEDULED',
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
  'CANCELLED',
  'SUSPENDED',
] as const;
export type PromotionCampaignStatus = (typeof PROMOTION_CAMPAIGN_STATUSES)[number];

export const TOKEN_PURCHASE_STATUSES = [
  'CREATED',
  'PAID',
  'FAILED',
  'REVERSED',
] as const;
export type TokenPurchaseStatus = (typeof TOKEN_PURCHASE_STATUSES)[number];

export const TOKEN_VERIFICATION_STATUSES = [
  'PENDING',
  'VERIFIED',
  'REJECTED',
] as const;
export type TokenVerificationStatus = (typeof TOKEN_VERIFICATION_STATUSES)[number];

export const DEFAULT_ORGANIC_RANKING_WEIGHTS = {
  locationRelevance: 30,
  searchCategoryRelevance: 25,
  profileQuality: 20,
  ratingsReviews: 15,
  availabilityFreshness: 10,
} as const;

export const DEFAULT_PROMOTION_DURATIONS = [1, 3, 7, 15, 30] as const;
export const MAX_SPONSORED_SLOTS_HARD_CAP = 2;

export const organicRankingWeightsSchema = z.object({
  locationRelevance: z.number().min(0).max(100),
  searchCategoryRelevance: z.number().min(0).max(100),
  profileQuality: z.number().min(0).max(100),
  ratingsReviews: z.number().min(0).max(100),
  availabilityFreshness: z.number().min(0).max(100),
});

// ---------------------------------------------------------------------------
// Token Package Schemas (Admin CRUD)
// ---------------------------------------------------------------------------
export const createTokenPackSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  tokenQuantity: z.number().int().positive().max(1_000_000),
  bonusTokens: z.number().int().min(0).max(500_000).default(0),
  priceInPaise: z.number().int().positive().max(100_000_000),
  currency: z.string().trim().length(3).default('INR'),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(999).default(0),
});

export const updateTokenPackSchema = createTokenPackSchema.partial();

// ---------------------------------------------------------------------------
// Token Purchase Schemas (Farmer Razorpay One-Time Checkout)
// ---------------------------------------------------------------------------
export const createTokenPurchaseOrderSchema = z.object({
  tokenPackId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const verifyTokenPurchaseSchema = z.object({
  purchaseId: z.string().uuid(),
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(8).max(256),
});

// ---------------------------------------------------------------------------
// Promotion Level & District Rate Override Schemas (Admin CRUD)
// ---------------------------------------------------------------------------
export const createPromotionLevelSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_]+$/, 'Code must be lowercase letters, numbers, or underscores'),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(600).nullable().optional(),
  priority: z.number().int().min(1).max(100),
  dailyTokenRate: z.number().int().positive().max(100_000),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(999).default(0),
  configuration: z.record(z.string(), z.unknown()).optional(),
});

export const updatePromotionLevelSchema = createPromotionLevelSchema.partial();

export const upsertPromotionRateOverrideSchema = z.object({
  promotionLevelId: z.string().uuid(),
  districtId: z.string().uuid(),
  dailyTokenRate: z.number().int().positive().max(100_000),
  effectiveFrom: z.string().datetime().optional(),
  effectiveUntil: z.string().datetime().nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updatePromotionConfigSchema = z.object({
  enabled: z.boolean().optional(),
  maxSponsoredSlots: z.number().int().min(0).max(MAX_SPONSORED_SLOTS_HARD_CAP).optional(),
  allowedDurations: z
    .array(z.number().int().min(1).max(90))
    .min(1)
    .max(12)
    .optional(),
  maxDurationDays: z.number().int().min(1).max(90).optional(),
  minQualityScore: z.number().int().min(0).max(100).optional(),
  allowScheduledStart: z.boolean().optional(),
  organicWeights: organicRankingWeightsSchema.optional(),
});

// ---------------------------------------------------------------------------
// Promotion Campaign Schemas (Farmer & Admin)
// ---------------------------------------------------------------------------
export const createPromotionCampaignSchema = z.object({
  farmId: z.string().uuid(),
  promotionLevelId: z.string().uuid(),
  targetDistrictId: z.string().uuid(),
  durationDays: z.number().int().min(1).max(90),
  startsAt: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

export const cancelPromotionCampaignSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const adminTokenAdjustmentSchema = z.object({
  farmerId: z.string().uuid(),
  direction: z.enum(TOKEN_LEDGER_DIRECTIONS),
  amount: z.number().int().positive().max(1_000_000),
  reason: z.string().trim().min(5).max(500),
  reference: z.string().trim().min(2).max(120).optional(),
  isBonus: z.boolean().optional(),
});

export const adminCampaignActionSchema = z.object({
  action: z.enum(['PAUSE', 'RESUME', 'CANCEL', 'SUSPEND']),
  reason: z.string().trim().min(3).max(500),
});

export const adminCampaignCompensationSchema = z.object({
  amount: z.number().int().positive().max(1_000_000),
  reason: z.string().trim().min(5).max(500),
});

// ---------------------------------------------------------------------------
// Search Impression & Click Tracking Schemas (Customer Public)
// ---------------------------------------------------------------------------
export const recordSearchImpressionSchema = z.object({
  searchSessionId: z.string().trim().min(6).max(120),
  districtId: z.string().uuid().optional(),
  items: z
    .array(
      z.object({
        farmId: z.string().uuid(),
        campaignId: z.string().uuid().nullable().optional(),
        placementType: z.enum(['SPONSORED', 'ORGANIC']),
        position: z.number().int().min(1).max(200),
      })
    )
    .min(1)
    .max(50),
});

export const recordFarmClickSchema = z.object({
  farmId: z.string().uuid(),
  campaignId: z.string().uuid().nullable().optional(),
  searchSessionId: z.string().trim().min(6).max(120).optional(),
  clickSource: z.enum(['SEARCH', 'DISCOVER', 'TOP_RATED', 'FARMER_PROFILE', 'DIRECT']).default('SEARCH'),
});

export type CreateTokenPackRequest = z.infer<typeof createTokenPackSchema>;
export type UpdateTokenPackRequest = z.infer<typeof updateTokenPackSchema>;
export type CreateTokenPurchaseOrderRequest = z.infer<typeof createTokenPurchaseOrderSchema>;
export type VerifyTokenPurchaseRequest = z.infer<typeof verifyTokenPurchaseSchema>;
export type CreatePromotionLevelRequest = z.infer<typeof createPromotionLevelSchema>;
export type UpdatePromotionLevelRequest = z.infer<typeof updatePromotionLevelSchema>;
export type UpsertPromotionRateOverrideRequest = z.infer<typeof upsertPromotionRateOverrideSchema>;
export type UpdatePromotionConfigRequest = z.infer<typeof updatePromotionConfigSchema>;
export type CreatePromotionCampaignRequest = z.infer<typeof createPromotionCampaignSchema>;
export type CancelPromotionCampaignRequest = z.infer<typeof cancelPromotionCampaignSchema>;
export type AdminTokenAdjustmentRequest = z.infer<typeof adminTokenAdjustmentSchema>;
export type AdminCampaignActionRequest = z.infer<typeof adminCampaignActionSchema>;
export type AdminCampaignCompensationRequest = z.infer<typeof adminCampaignCompensationSchema>;
export type RecordSearchImpressionRequest = z.infer<typeof recordSearchImpressionSchema>;
export type RecordFarmClickRequest = z.infer<typeof recordFarmClickSchema>;
