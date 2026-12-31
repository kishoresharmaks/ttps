-- Add optional image_url to farm_activities and reference_catalogue_items (4:3 recommended)
ALTER TABLE "farm_activities" ADD COLUMN IF NOT EXISTS "image_url" TEXT;
ALTER TABLE "reference_catalogue_items" ADD COLUMN IF NOT EXISTS "image_url" TEXT;
