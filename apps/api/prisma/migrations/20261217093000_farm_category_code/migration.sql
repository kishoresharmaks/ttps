ALTER TABLE "farms" ADD COLUMN "category_code" TEXT;
CREATE INDEX "farms_category_code_idx" ON "farms"("category_code");
