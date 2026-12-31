-- CreateEnum
CREATE TYPE "BookingType" AS ENUM ('STANDARD', 'GROUP_QUOTED');

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "booking_type" "BookingType" NOT NULL DEFAULT 'STANDARD';

-- AlterTable
ALTER TABLE "group_program_requests" ADD COLUMN     "quote_expires_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "group_program_slots" (
    "id" UUID NOT NULL,
    "group_program_request_id" UUID NOT NULL,
    "slot_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "slot_date" DATE NOT NULL,
    "reserved_seats" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_program_slots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_program_slots_slot_id_idx" ON "group_program_slots"("slot_id");

-- CreateIndex
CREATE INDEX "group_program_slots_farm_id_slot_date_idx" ON "group_program_slots"("farm_id", "slot_date");

-- CreateIndex
CREATE UNIQUE INDEX "group_program_slots_group_program_request_id_slot_id_key" ON "group_program_slots"("group_program_request_id", "slot_id");

-- AddForeignKey
ALTER TABLE "group_program_slots" ADD CONSTRAINT "group_program_slots_group_program_request_id_fkey" FOREIGN KEY ("group_program_request_id") REFERENCES "group_program_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_program_slots" ADD CONSTRAINT "group_program_slots_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "availability_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_program_slots" ADD CONSTRAINT "group_program_slots_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
