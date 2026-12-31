-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "group_program_request_id" UUID;

-- CreateIndex
CREATE INDEX "bookings_group_program_request_id_status_idx" ON "bookings"("group_program_request_id", "status");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_group_program_request_id_fkey" FOREIGN KEY ("group_program_request_id") REFERENCES "group_program_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
