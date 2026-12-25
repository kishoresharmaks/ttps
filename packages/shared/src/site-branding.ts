import { z } from 'zod';

const optionalSafeUrl = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) =>
      val === '' ||
      val.startsWith('/') ||
      /^https?:\/\//i.test(val),
    'Enter a relative path (starting with /) or an http(s) URL',
  )
  .transform((val) => (val === '' ? null : val))
  .nullable()
  .optional();

export const siteBrandingUpdateSchema = z.object({
  siteTitle: z.string().trim().min(2).max(120),
  portalTitle: z.string().trim().min(2).max(120),
  metaDescription: z.string().trim().min(10).max(320),
  metaKeywords: z.string().trim().max(400).nullable().optional(),
  logoUrl: optionalSafeUrl,
  faviconUrl: optionalSafeUrl,
  ogImageUrl: optionalSafeUrl,
  canonicalBaseUrl: optionalSafeUrl,
});

export type SiteBrandingUpdateRequest = z.infer<typeof siteBrandingUpdateSchema>;

export interface SiteBrandingConfigDto {
  siteTitle: string;
  portalTitle: string;
  metaDescription: string;
  metaKeywords: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  ogImageUrl: string | null;
  canonicalBaseUrl: string | null;
  updatedAt: string | null;
}

export const DEFAULT_SITE_BRANDING: SiteBrandingConfigDto = {
  siteTitle: 'TTPS — Thatha Thottam · Patti Samayal',
  portalTitle: 'TTPS Identity & Operations Portals',
  metaDescription:
    'Discover verified Tamil Nadu farms, book village experiences with live availability and QR passes, or connect directly with farmers.',
  metaKeywords:
    'TTPS, Thatha Thottam, Patti Samayal, Tamil Nadu farm visits, rural tourism, organic farms, village experiences',
  logoUrl: null,
  faviconUrl: null,
  ogImageUrl: null,
  canonicalBaseUrl: 'https://thathathotam.com',
  updatedAt: null,
};
