-- CreateEnum
CREATE TYPE "CatalogueCategory" AS ENUM ('FARM_CATEGORY', 'ACTIVITY_TAG', 'FACILITY_PRESET');

-- CreateEnum
CREATE TYPE "GovernanceTicketKind" AS ENUM ('MODERATION_APPEAL', 'SAFETY_INCIDENT', 'CUSTOMER_COMPLAINT', 'LISTING_QUALITY');

-- CreateEnum
CREATE TYPE "GovernanceTicketStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "GovernancePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "FranchiseAgreementStatus" AS ENUM ('PENDING', 'SIGNED', 'EXPIRED', 'REVOKED');

-- CreateEnum
CREATE TYPE "FranchiseTrainingStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "FranchiseInspectionOutcome" AS ENUM ('NOT_INSPECTED', 'PASSED', 'ACTION_REQUIRED', 'FAILED');

-- CreateTable
CREATE TABLE "reference_catalogue_items" (
    "id" UUID NOT NULL,
    "category" "CatalogueCategory" NOT NULL,
    "code" TEXT NOT NULL,
    "label_en" TEXT NOT NULL,
    "label_ta" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reference_catalogue_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "governance_tickets" (
    "id" UUID NOT NULL,
    "kind" "GovernanceTicketKind" NOT NULL,
    "status" "GovernanceTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "GovernancePriority" NOT NULL DEFAULT 'MEDIUM',
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "farm_id" UUID,
    "reporter_user_id" UUID,
    "assigned_to_user_id" UUID,
    "resolution_notes" TEXT,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "governance_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "franchise_compliance_records" (
    "id" UUID NOT NULL,
    "partner_user_id" UUID NOT NULL,
    "territory_notes" TEXT,
    "agreement_code" TEXT,
    "agreement_status" "FranchiseAgreementStatus" NOT NULL DEFAULT 'PENDING',
    "agreement_signed_at" TIMESTAMP(3),
    "training_status" "FranchiseTrainingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "training_completed_at" TIMESTAMP(3),
    "inspection_outcome" "FranchiseInspectionOutcome" NOT NULL DEFAULT 'NOT_INSPECTED',
    "last_inspected_at" TIMESTAMP(3),
    "corrective_action_notes" TEXT,
    "fee_record_notes" TEXT,
    "updated_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "franchise_compliance_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reference_catalogue_items_category_is_active_sort_order_idx" ON "reference_catalogue_items"("category", "is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "reference_catalogue_items_category_code_key" ON "reference_catalogue_items"("category", "code");

-- CreateIndex
CREATE INDEX "governance_tickets_status_priority_created_at_idx" ON "governance_tickets"("status", "priority", "created_at");

-- CreateIndex
CREATE INDEX "governance_tickets_kind_status_idx" ON "governance_tickets"("kind", "status");

-- CreateIndex
CREATE INDEX "governance_tickets_farm_id_idx" ON "governance_tickets"("farm_id");

-- CreateIndex
CREATE UNIQUE INDEX "franchise_compliance_records_partner_user_id_key" ON "franchise_compliance_records"("partner_user_id");

-- AddForeignKey
ALTER TABLE "governance_tickets" ADD CONSTRAINT "governance_tickets_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "governance_tickets" ADD CONSTRAINT "governance_tickets_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "governance_tickets" ADD CONSTRAINT "governance_tickets_assigned_to_user_id_fkey" FOREIGN KEY ("assigned_to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "governance_tickets" ADD CONSTRAINT "governance_tickets_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "franchise_compliance_records" ADD CONSTRAINT "franchise_compliance_records_partner_user_id_fkey" FOREIGN KEY ("partner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
