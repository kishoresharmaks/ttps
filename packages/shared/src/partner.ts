import { z } from 'zod';

export const upsertPartnerProfileSchema = z.object({
  businessBrandName: z.string().trim().min(2).max(160),
  contactEmail: z.string().trim().email().nullable().optional(),
  contactPhone: z.string().trim().min(8).max(20).nullable().optional(),
  websiteUrl: z.string().trim().url().max(300).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
});

export type UpsertPartnerProfileRequest = z.infer<typeof upsertPartnerProfileSchema>;
