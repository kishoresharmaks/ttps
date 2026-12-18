import { z } from 'zod';

export const FARMER_TERMS_VERSION = '2026-12-v1';

export const farmerRegisterSchema = z
  .object({
    phone: z.string().trim().min(8).max(20).optional(),
    email: z.string().trim().email().optional(),
    password: z.string().min(8).max(128),
    fullName: z.string().trim().min(1).max(120).optional(),
    displayName: z.string().trim().min(2).max(120),
    bio: z.string().trim().max(1000).optional(),
    acceptedTerms: z.literal(true, {
      message: 'You must accept the applicable terms to register',
    }),
    termsVersion: z.string().trim().min(1).max(32).default(FARMER_TERMS_VERSION),
    preferredLocale: z.enum(['en', 'ta']).default('en'),
  })
  .refine((data) => Boolean(data.email || data.phone), {
    message: 'Either phone or email is required',
  });

export const updateFarmerProfileSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    bio: z.string().trim().max(1000).nullable().optional(),
    fullName: z.string().trim().min(1).max(120).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    phone: z.string().trim().min(8).max(20).nullable().optional(),
    preferredLocale: z.enum(['en', 'ta']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field must be provided',
  });

export type FarmerRegisterRequest = z.infer<typeof farmerRegisterSchema>;
export type UpdateFarmerProfileRequest = z.infer<typeof updateFarmerProfileSchema>;
