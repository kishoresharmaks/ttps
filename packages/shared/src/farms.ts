import { z } from 'zod';

export const FARM_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'CORRECTION_REQUESTED',
  'APPROVED',
  'PUBLISHED',
  'PAUSED',
  'SUSPENDED',
  'REJECTED',
] as const;

export type FarmStatus = (typeof FARM_STATUSES)[number];

export const PARTNER_TYPES = ['NONE', 'FRANCHISE', 'INDEPENDENT'] as const;
export type PartnerType = (typeof PARTNER_TYPES)[number];

const optionalShortText = z.string().trim().max(160).nullable().optional();
const optionalLongText = z.string().trim().max(4000).nullable().optional();

export const createFarmDraftSchema = z
  .object({
    districtId: z.string().uuid(),
    name: z.string().trim().min(2).max(160).optional(),
    nameTa: z.string().trim().min(1).max(160).optional(),
    story: optionalLongText,
    storyTa: optionalLongText,
    description: optionalLongText,
    descriptionTa: optionalLongText,
    ownerRelationship: optionalShortText,
    city: optionalShortText,
    villageArea: optionalShortText,
    taluk: optionalShortText,
    address: z.string().trim().max(500).nullable().optional(),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Pincode must be 6 digits')
      .nullable()
      .optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    suggestedCapacity: z.number().int().positive().max(10000).nullable().optional(),
  })
  .refine((data) => Boolean(data.name || data.nameTa), {
    message: 'Farm name is required in English or Tamil',
  });

export const updateFarmDetailsSchema = z
  .object({
    districtId: z.string().uuid().optional(),
    categoryCode: z.string().trim().min(1).max(64).nullable().optional(),
    name: z.string().trim().min(2).max(160).optional(),
    nameTa: z.string().trim().min(1).max(160).nullable().optional(),
    story: optionalLongText,
    storyTa: optionalLongText,
    description: optionalLongText,
    descriptionTa: optionalLongText,
    ownerRelationship: optionalShortText,
    address: z.string().trim().max(500).nullable().optional(),
    villageArea: optionalShortText,
    city: optionalShortText,
    taluk: optionalShortText,
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Pincode must be 6 digits')
      .nullable()
      .optional(),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    areaAcres: z.number().positive().max(100000).nullable().optional(),
    hasWell: z.boolean().nullable().optional(),
    hasPumpSet: z.boolean().nullable().optional(),
    hasFencing: z.boolean().nullable().optional(),
    parkingInfo: z.string().trim().max(500).nullable().optional(),
    vehicleCapacity: z.number().int().min(0).max(5000).nullable().optional(),
    diningAreaInfo: z.string().trim().max(500).nullable().optional(),
    bathroomCount: z.number().int().min(0).max(500).nullable().optional(),
    toiletCount: z.number().int().min(0).max(500).nullable().optional(),
    restingRoomCount: z.number().int().min(0).max(500).nullable().optional(),
    roadAccessInfo: z.string().trim().max(500).nullable().optional(),
    carAccess: z.boolean().nullable().optional(),
    vanAccess: z.boolean().nullable().optional(),
    busAccess: z.boolean().nullable().optional(),
    groupVisitSuitable: z.boolean().nullable().optional(),
    hasDining: z.boolean().nullable().optional(),
    hasFarmStay: z.boolean().nullable().optional(),
    farmStaySummary: z.string().trim().max(1000).nullable().optional(),
    suggestedCapacity: z.number().int().positive().max(10000).nullable().optional(),
    publicContactPhone: z.string().trim().min(8).max(20).nullable().optional(),
    publicContactWhatsapp: z.string().trim().min(8).max(20).nullable().optional(),
    publicContactConsent: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.publicContactConsent !== true ||
      Boolean(data.publicContactPhone || data.publicContactWhatsapp),
    {
      message: 'Provide a public phone or WhatsApp number when granting public contact consent',
    }
  )
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one farm field must be provided',
  });

export const ACTIVITY_IMAGE_SPEC = {
  aspectRatioLabel: '4:3 Landscape',
  recommendedWidth: 1200,
  recommendedHeight: 900,
  ratioValue: 4 / 3,
  ratioTolerance: 0.25,
  allowedFormats: 'JPEG, PNG, WebP',
} as const;

export const bilingualItemSchema = z
  .object({
    nameEn: z.string().trim().min(1).max(160).optional(),
    nameTa: z.string().trim().min(1).max(160).optional(),
    descriptionEn: z.string().trim().max(1000).nullable().optional(),
    descriptionTa: z.string().trim().max(1000).nullable().optional(),
    imageUrl: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((item) => Boolean(item.nameEn || item.nameTa), {
    message: 'Item name is required in English or Tamil',
  });

export const replaceFarmActivitiesSchema = z.object({
  items: z.array(bilingualItemSchema).max(50),
});

export const replaceFarmFacilitiesSchema = z.object({
  items: z.array(bilingualItemSchema).max(50),
});

export const farmFoodItemInputSchema = z
  .object({
    nameEn: z.string().trim().min(1).max(160).optional(),
    nameTa: z.string().trim().min(1).max(160).optional(),
    descriptionEn: z.string().trim().max(1000).nullable().optional(),
    descriptionTa: z.string().trim().max(1000).nullable().optional(),
    mealType: z.string().trim().max(64).nullable().optional(),
  })
  .refine((item) => Boolean(item.nameEn || item.nameTa), {
    message: 'Food item name is required in English or Tamil',
  });

export const replaceFarmFoodItemsSchema = z.object({
  items: z.array(farmFoodItemInputSchema).max(100),
});

export type CreateFarmDraftRequest = z.infer<typeof createFarmDraftSchema>;
export type UpdateFarmDetailsRequest = z.infer<typeof updateFarmDetailsSchema>;
export type ReplaceFarmActivitiesRequest = z.infer<typeof replaceFarmActivitiesSchema>;
export type ReplaceFarmFacilitiesRequest = z.infer<typeof replaceFarmFacilitiesSchema>;
export type ReplaceFarmFoodItemsRequest = z.infer<typeof replaceFarmFoodItemsSchema>;
