CREATE TABLE IF NOT EXISTS "site_branding_configs" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "site_title" TEXT NOT NULL,
  "portal_title" TEXT NOT NULL,
  "meta_description" TEXT NOT NULL,
  "meta_keywords" TEXT,
  "logo_url" TEXT,
  "favicon_url" TEXT,
  "og_image_url" TEXT,
  "canonical_base_url" TEXT,
  "updated_by_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "site_branding_configs_pkey" PRIMARY KEY ("id")
);
