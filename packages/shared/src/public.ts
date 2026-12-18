import { z } from 'zod';
import { cursorPaginationQueryFields } from './pagination';

export const PUBLIC_ANALYTICS_EVENT_TYPES = [
  'search',
  'farm_profile_viewed',
  'call_clicked',
  'whatsapp_clicked',
  'directions_clicked',
  'share_clicked',
] as const;

export type PublicAnalyticsEventType = (typeof PUBLIC_ANALYTICS_EVENT_TYPES)[number];

export const publicFarmsQuerySchema = z.object({
  districtId: z.string().uuid().optional(),
  districtCode: z.string().trim().max(64).optional(),
  categoryCode: z.string().trim().max(64).optional(),
  search: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  hasDining: z.coerce.boolean().optional(),
  hasFarmStay: z.coerce.boolean().optional(),
  groupVisitSuitable: z.coerce.boolean().optional(),
  ...cursorPaginationQueryFields(18, 50),
});

export const publicReviewsQuerySchema = z.object(cursorPaginationQueryFields(10, 50));

const MAX_ANALYTICS_RANGE_DAYS = 366;

function isWithinMaxJsonDepth(value: unknown, maxDepth: number, depth = 0): boolean {
  if (depth > maxDepth) return false;
  if (value === null || typeof value !== 'object') return true;
  if (Array.isArray(value)) {
    return value.length <= 25 && value.every((item) => isWithinMaxJsonDepth(item, maxDepth, depth + 1));
  }
  const entries = Object.entries(value as Record<string, unknown>);
  return entries.length <= 25 && entries.every(([, v]) => isWithinMaxJsonDepth(v, maxDepth, depth + 1));
}

export const analyticsMetadataSchema = z
  .record(z.string().max(64), z.unknown())
  .refine((value) => Object.keys(value).length <= 25, {
    message: 'Analytics metadata supports at most 25 top-level keys',
  })
  .refine((value) => isWithinMaxJsonDepth(value, 4), {
    message: 'Analytics metadata exceeds maximum nesting depth or array length',
  })
  .refine((value) => JSON.stringify(value).length <= 4096, {
    message: 'Analytics metadata exceeds 4096 byte serialized limit',
  });

export function isAnalyticsDateRangeWithinLimit(from?: string, to?: string): boolean {
  if (!from || !to) return true;
  const diffDays = (new Date(`${to}T00:00:00.000Z`).getTime() - new Date(`${from}T00:00:00.000Z`).getTime()) / 86_400_000;
  return diffDays >= 0 && diffDays <= MAX_ANALYTICS_RANGE_DAYS;
}

export const recordPublicAnalyticsEventSchema = z.object({
  eventType: z.enum(PUBLIC_ANALYTICS_EVENT_TYPES),
  farmId: z.string().uuid().optional(),
  districtId: z.string().uuid().optional(),
  locale: z.enum(['en', 'ta']).optional(),
  platform: z.enum(['web', 'mobile']).default('web'),
  searchQuery: z.string().trim().max(120).optional(),
  metadata: analyticsMetadataSchema.optional(),
});

export const adminAnalyticsQuerySchema = z
  .object({
    from: z.string().date().optional(),
    to: z.string().date().optional(),
    districtId: z.string().uuid().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: 'Analytics start date (from) must be on or before end date (to)',
  })
  .refine((v) => isAnalyticsDateRangeWithinLimit(v.from, v.to), {
    message: `Analytics date range cannot exceed ${MAX_ANALYTICS_RANGE_DAYS} days`,
  });

export type PublicFarmsQuery = z.infer<typeof publicFarmsQuerySchema>;
export type PublicReviewsQuery = z.infer<typeof publicReviewsQuerySchema>;
export type RecordPublicAnalyticsEventRequest = z.infer<typeof recordPublicAnalyticsEventSchema>;
export type AdminAnalyticsQuery = z.infer<typeof adminAnalyticsQuerySchema>;
