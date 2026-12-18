export const ALLOWED_FARM_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedFarmPhotoMimeType = (typeof ALLOWED_FARM_PHOTO_MIME_TYPES)[number];

export const MAX_FARM_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_FARM_PHOTOS_PER_FARM = 20;

export const MEDIA_MODERATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type MediaModerationStatus = (typeof MEDIA_MODERATION_STATUSES)[number];
