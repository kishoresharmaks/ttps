-- TTPS Site Branding Update (PostgreSQL)
-- Table: site_branding_configs (Prisma model: SiteBrandingConfig)
--
-- Why logo_url and favicon_url are set to NULL below:
--   apps/web and apps/portal resolve relative branding paths against NEXT_PUBLIC_API_URL
--   (e.g. https://thatha-prod.thathathotam.com/...). Setting logo_url and favicon_url to NULL
--   makes both apps immediately serve their built-in cropped static assets:
--     - Web / Portal logo:    /logo.png
--     - Favicons:             /favicon.ico, /icon.png
--     - iOS touch icon:       /apple-icon.png
--
-- Run safely with:
--   psql "$DATABASE_URL" -f apps/api/prisma/update-site-branding.sql

BEGIN;

-- Clear any stale custom logo/favicon URLs and ensure default branding row exists.
-- Existing custom site_title, portal_title, meta_description, meta_keywords,
-- og_image_url, and canonical_base_url are preserved when the row already exists.
INSERT INTO site_branding_configs (
  id,
  site_title,
  portal_title,
  meta_description,
  meta_keywords,
  logo_url,
  favicon_url,
  og_image_url,
  canonical_base_url,
  created_at,
  updated_at
)
VALUES (
  'default',
  'TTPS — Thatha Thottam · Patti Samayal',
  'TTPS Identity & Operations Portals',
  'Discover verified Tamil Nadu farms, book village experiences with live availability and QR passes, or connect directly with farmers.',
  'TTPS, Thatha Thottam, Patti Samayal, Tamil Nadu farm visits, rural tourism, organic farms, village experiences',
  NULL,
  NULL,
  NULL,
  'https://thathathotam.com',
  NOW(),
  NOW()
)
ON CONFLICT (id) DO UPDATE SET
  logo_url = NULL,
  favicon_url = NULL,
  updated_at = NOW();

-- ---------------------------------------------------------------------------
-- OPTIONAL: If you prefer explicit absolute HTTPS URLs in the DB AFTER
-- deploying the updated apps/web static files, uncomment and run instead:
-- ---------------------------------------------------------------------------
-- UPDATE site_branding_configs
-- SET
--   logo_url = 'https://thathathotam.com/logo.png',
--   favicon_url = 'https://thathathotam.com/icon.png',
--   og_image_url = 'https://thathathotam.com/logo-full.png',
--   updated_at = NOW()
-- WHERE id = 'default';

-- Verify the resulting row:
SELECT
  id,
  site_title,
  portal_title,
  logo_url,
  favicon_url,
  og_image_url,
  canonical_base_url,
  updated_at
FROM site_branding_configs
WHERE id = 'default';

COMMIT;
