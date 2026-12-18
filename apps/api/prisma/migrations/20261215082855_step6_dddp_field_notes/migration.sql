-- CreateTable
CREATE TABLE "dddp_field_notes" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "dddp_profile_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "visit_date" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dddp_field_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "dddp_field_notes_farm_id_created_at_idx" ON "dddp_field_notes"("farm_id", "created_at");

-- CreateIndex
CREATE INDEX "dddp_field_notes_dddp_profile_id_created_at_idx" ON "dddp_field_notes"("dddp_profile_id", "created_at");

-- AddForeignKey
ALTER TABLE "dddp_field_notes" ADD CONSTRAINT "dddp_field_notes_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dddp_field_notes" ADD CONSTRAINT "dddp_field_notes_dddp_profile_id_fkey" FOREIGN KEY ("dddp_profile_id") REFERENCES "dddp_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dddp_field_notes" ADD CONSTRAINT "dddp_field_notes_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
