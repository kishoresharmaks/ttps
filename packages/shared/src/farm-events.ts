import { z } from 'zod';

export const FARM_EVENT_CATEGORIES = [
  'FESTIVAL',
  'WORKSHOP',
  'HERITAGE_GAME',
  'FOOD_FEAST',
  'SEASONAL',
  'OTHER',
] as const;

export type FarmEventCategory = (typeof FARM_EVENT_CATEGORIES)[number];

export const FARM_EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'CANCELLED'] as const;

export type FarmEventStatus = (typeof FARM_EVENT_STATUSES)[number];

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format');

const optionalTimeSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d{2}:\d{2}$/.test(v), 'Use HH:MM format')
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

const optionalImageUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => v === '' || v.startsWith('/') || /^https?:\/\//i.test(v),
    'Enter a relative path or http(s) URL',
  )
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

export const createFarmEventSchema = z.object({
  farmId: z.string().uuid('Select a valid farm'),
  titleEn: z.string().trim().min(3, 'Title is required').max(140),
  titleTa: z.string().trim().max(140).nullable().optional(),
  descriptionEn: z.string().trim().min(10, 'Description is required').max(2000),
  descriptionTa: z.string().trim().max(2000).nullable().optional(),
  category: z.enum(FARM_EVENT_CATEGORIES).default('FESTIVAL'),
  eventDate: dateStringSchema,
  endDate: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Use YYYY-MM-DD format')
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  startTime: optionalTimeSchema,
  endTime: optionalTimeSchema,
  entryFeeInr: z.coerce.number().int().min(0).max(100000).nullable().optional(),
  maxCapacity: z.coerce.number().int().min(1).max(5000).nullable().optional(),
  highlights: z.string().trim().max(500).nullable().optional(),
  imageUrl: optionalImageUrl,
  showContact: z.boolean().default(true),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
});

export const updateFarmEventSchema = createFarmEventSchema
  .omit({ farmId: true })
  .partial()
  .extend({
    status: z.enum(FARM_EVENT_STATUSES).optional(),
  });

export const adminUpdateFarmEventStatusSchema = z.object({
  status: z.enum(FARM_EVENT_STATUSES),
  reason: z.string().trim().max(300).optional(),
});

export type CreateFarmEventRequest = z.infer<typeof createFarmEventSchema>;
export type UpdateFarmEventRequest = z.infer<typeof updateFarmEventSchema>;
export type AdminUpdateFarmEventStatusRequest = z.infer<typeof adminUpdateFarmEventStatusSchema>;

export interface FarmEventDto {
  id: string;
  farmId: string;
  farmSlug: string;
  farmName: string;
  farmNameTa: string | null;
  districtId: string;
  districtCode: string;
  districtNameEn: string;
  districtNameTa: string;
  titleEn: string;
  titleTa: string | null;
  descriptionEn: string;
  descriptionTa: string | null;
  category: FarmEventCategory;
  eventDate: string;
  endDate: string | null;
  startTime: string | null;
  endTime: string | null;
  entryFeePaise: number | null;
  maxCapacity: number | null;
  highlights: string | null;
  imageUrl: string | null;
  showContact: boolean;
  contactPhone: string | null;
  contactWhatsapp: string | null;
  status: FarmEventStatus;
  createdAt: string;
  updatedAt: string;
}

export const FARM_EVENT_CATEGORY_LABELS: Record<
  FarmEventCategory,
  { en: string; ta: string }
> = {
  FESTIVAL: { en: 'Village Festival', ta: 'கிராமிய திருவிழா' },
  WORKSHOP: { en: 'Farm Workshop', ta: 'பண்ணை பயிற்சி' },
  HERITAGE_GAME: { en: "90's Games & Culture", ta: '90ஸ் விளையாட்டு' },
  FOOD_FEAST: { en: 'Food Feast', ta: 'சிறப்பு விருந்து' },
  SEASONAL: { en: 'Seasonal Harvest', ta: 'பருவ அறுவடை' },
  OTHER: { en: 'Special Event', ta: 'சிறப்பு நிகழ்வு' },
};
