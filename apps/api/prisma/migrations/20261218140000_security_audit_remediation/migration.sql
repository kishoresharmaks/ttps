-- AlterTable
ALTER TABLE "users" ADD COLUMN "pending_mfa_secret" TEXT;

-- AlterTable
ALTER TABLE "email_action_tokens" ADD COLUMN "target_email" TEXT;

-- CreateIndex
CREATE INDEX "bookings_status_expires_at_idx" ON "bookings"("status", "expires_at");
