import { z } from 'zod';

export const DISTRICT_STATES = ['CLOSED', 'ONBOARDING', 'LIVE'] as const;
export type DistrictState = (typeof DISTRICT_STATES)[number];

export const districtStateSchema = z.enum(DISTRICT_STATES);

export const createDistrictSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'District code must use lowercase letters, numbers, and hyphens')
    .min(2)
    .max(64),
  nameEn: z.string().trim().min(2).max(120),
  nameTa: z.string().trim().min(1).max(120),
  state: districtStateSchema.default('CLOSED'),
});

export const updateDistrictSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9-]+$/, 'District code must use lowercase letters, numbers, and hyphens')
      .min(2)
      .max(64)
      .optional(),
    nameEn: z.string().trim().min(2).max(120).optional(),
    nameTa: z.string().trim().min(1).max(120).optional(),
    reason: z.string().trim().min(3).max(500),
  })
  .refine(
    (v) => v.code !== undefined || v.nameEn !== undefined || v.nameTa !== undefined,
    { message: 'At least one district field (code, nameEn, nameTa) must be provided' }
  );

export const deleteDistrictSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const updateDistrictStateSchema = z.object({
  state: districtStateSchema,
  reason: z.string().trim().min(3).max(500),
});

export const assignStaffDistrictsSchema = z.object({
  districtIds: z.array(z.string().uuid()),
});

export const updateLocaleSchema = z.object({
  locale: z.enum(['en', 'ta']),
});

export type CreateDistrictRequest = z.infer<typeof createDistrictSchema>;
export type UpdateDistrictRequest = z.infer<typeof updateDistrictSchema>;
export type DeleteDistrictRequest = z.infer<typeof deleteDistrictSchema>;
export type UpdateDistrictStateRequest = z.infer<typeof updateDistrictStateSchema>;
export type AssignStaffDistrictsRequest = z.infer<typeof assignStaffDistrictsSchema>;
export type UpdateLocaleRequest = z.infer<typeof updateLocaleSchema>;
