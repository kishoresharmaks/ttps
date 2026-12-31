-- Add state_name column to districts for State-level filtering
ALTER TABLE "districts" ADD COLUMN IF NOT EXISTS "state_name" TEXT NOT NULL DEFAULT 'Tamil Nadu';
CREATE INDEX IF NOT EXISTS "districts_state_name_idx" ON "districts"("state_name");

-- Create Enums
CREATE TYPE "FarmVerificationStatus" AS ENUM (
  'DRAFT',
  'PENDING_DDDP_VERIFICATION',
  'UNASSIGNED_DDDP',
  'INSPECTION_SCHEDULED',
  'INSPECTION_IN_PROGRESS',
  'DDDP_APPROVED_PENDING_ADMIN',
  'DDDP_REJECTED',
  'FARMER_CORRECTION_REQUIRED',
  'ADMIN_CHANGES_REQUIRED',
  'PENDING_REINSPECTION',
  'APPROVED',
  'ADMIN_REJECTED',
  'PUBLISHED',
  'INACTIVE'
);

CREATE TYPE "InspectionStatus" AS ENUM (
  'DRAFT',
  'SCHEDULED',
  'IN_PROGRESS',
  'SUBMITTED',
  'AMENDED'
);

CREATE TYPE "InspectionCategory" AS ENUM (
  'IDENTITY_BASIC',
  'INFRASTRUCTURE',
  'ENVIRONMENT_SURROUNDINGS',
  'ACTIVITIES_EXPERIENCES',
  'FACILITIES_AMENITIES'
);

CREATE TYPE "InspectionItemResult" AS ENUM (
  'VERIFIED',
  'PARTIALLY_VERIFIED',
  'NOT_AVAILABLE',
  'NOT_SATISFACTORY',
  'NOT_APPLICABLE'
);

CREATE TYPE "InspectionOverallResult" AS ENUM (
  'SATISFACTORY',
  'SATISFACTORY_WITH_OBSERVATIONS',
  'UNSATISFACTORY',
  'REQUIRES_REINSPECTION'
);

CREATE TYPE "DddpVerificationAction" AS ENUM (
  'APPROVE_RECOMMEND',
  'REJECT_RECOMMEND',
  'REQUEST_CORRECTIONS',
  'RECOMMEND_REINSPECTION'
);

CREATE TYPE "AdminVerificationAction" AS ENUM (
  'APPROVE',
  'APPROVE_AND_PUBLISH',
  'PUBLISH',
  'REJECT',
  'REQUEST_CHANGES',
  'REQUIRE_REINSPECTION'
);

CREATE TYPE "VerificationRemarkKind" AS ENUM (
  'DDDP_OBSERVATION',
  'CORRECTION_ITEM',
  'REJECTION_REASON',
  'ADMIN_REVIEW_NOTE',
  'ADMIN_CHANGE_REQUEST',
  'FARMER_RESPONSE'
);

CREATE TYPE "DistrictDddpAssignmentStatus" AS ENUM (
  'ACTIVE',
  'INACTIVE'
);

CREATE TYPE "ChecklistSourceEntityType" AS ENUM (
  'SYSTEM',
  'FACILITY',
  'ACTIVITY',
  'FOOD'
);

-- CreateTable: district_dddp_assignments
CREATE TABLE "district_dddp_assignments" (
  "id" UUID NOT NULL,
  "state_name" TEXT NOT NULL DEFAULT 'Tamil Nadu',
  "district_id" UUID NOT NULL,
  "dddp_profile_id" UUID NOT NULL,
  "dddp_user_id" UUID NOT NULL,
  "status" "DistrictDddpAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
  "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effective_to" TIMESTAMP(3),
  "assigned_by_id" UUID,
  "end_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "district_dddp_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "district_dddp_assignments_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "district_dddp_assignments_dddp_profile_id_fkey" FOREIGN KEY ("dddp_profile_id") REFERENCES "dddp_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "district_dddp_assignments_dddp_user_id_fkey" FOREIGN KEY ("dddp_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "district_dddp_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "district_dddp_assignments_district_id_status_idx" ON "district_dddp_assignments"("district_id", "status");
CREATE INDEX "district_dddp_assignments_dddp_profile_id_status_idx" ON "district_dddp_assignments"("dddp_profile_id", "status");
CREATE INDEX "district_dddp_assignments_dddp_user_id_status_idx" ON "district_dddp_assignments"("dddp_user_id", "status");
CREATE INDEX "district_dddp_assignments_state_name_district_id_idx" ON "district_dddp_assignments"("state_name", "district_id");

-- CreateTable: farm_verifications
CREATE TABLE "farm_verifications" (
  "id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "district_id" UUID NOT NULL,
  "status" "FarmVerificationStatus" NOT NULL DEFAULT 'DRAFT',
  "assigned_dddp_profile_id" UUID,
  "assigned_dddp_user_id" UUID,
  "assigned_at" TIMESTAMP(3),
  "submitted_at" TIMESTAMP(3),
  "dddp_decision" "DddpVerificationAction",
  "dddp_decided_at" TIMESTAMP(3),
  "dddp_decided_by_id" UUID,
  "dddp_remarks" TEXT,
  "dddp_recommendations" TEXT,
  "admin_decision" "AdminVerificationAction",
  "admin_decided_at" TIMESTAMP(3),
  "admin_decided_by_id" UUID,
  "admin_remarks" TEXT,
  "published_at" TIMESTAMP(3),
  "published_by_id" UUID,
  "latest_inspection_id" UUID,
  "correction_count" INTEGER NOT NULL DEFAULT 0,
  "reinspection_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "farm_verifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_verifications_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_verifications_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "farm_verifications_assigned_dddp_profile_id_fkey" FOREIGN KEY ("assigned_dddp_profile_id") REFERENCES "dddp_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "farm_verifications_assigned_dddp_user_id_fkey" FOREIGN KEY ("assigned_dddp_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "farm_verifications_dddp_decided_by_id_fkey" FOREIGN KEY ("dddp_decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "farm_verifications_admin_decided_by_id_fkey" FOREIGN KEY ("admin_decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "farm_verifications_published_by_id_fkey" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "farm_verifications_farm_id_key" ON "farm_verifications"("farm_id");
CREATE INDEX "farm_verifications_status_idx" ON "farm_verifications"("status");
CREATE INDEX "farm_verifications_district_id_status_idx" ON "farm_verifications"("district_id", "status");
CREATE INDEX "farm_verifications_assigned_dddp_profile_id_status_idx" ON "farm_verifications"("assigned_dddp_profile_id", "status");
CREATE INDEX "farm_verifications_assigned_dddp_user_id_status_idx" ON "farm_verifications"("assigned_dddp_user_id", "status");

-- CreateTable: farm_inspections
CREATE TABLE "farm_inspections" (
  "id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "verification_id" UUID NOT NULL,
  "inspector_user_id" UUID NOT NULL,
  "inspector_dddp_profile_id" UUID,
  "status" "InspectionStatus" NOT NULL DEFAULT 'DRAFT',
  "scheduled_date" TIMESTAMP(3),
  "started_at" TIMESTAMP(3),
  "inspected_at" TIMESTAMP(3),
  "submitted_at" TIMESTAMP(3),
  "inspection_latitude" DECIMAL(9,6),
  "inspection_longitude" DECIMAL(9,6),
  "gps_accuracy_meters" DECIMAL(8,2),
  "gps_matches_farm" BOOLEAN,
  "overall_result" "InspectionOverallResult",
  "dddp_action" "DddpVerificationAction",
  "inspection_notes" TEXT,
  "recommendations" TEXT,
  "rejection_reason" TEXT,
  "is_locked" BOOLEAN NOT NULL DEFAULT false,
  "amendment_of_id" UUID,
  "amendment_reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "farm_inspections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_inspections_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_inspections_verification_id_fkey" FOREIGN KEY ("verification_id") REFERENCES "farm_verifications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_inspections_inspector_user_id_fkey" FOREIGN KEY ("inspector_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "farm_inspections_inspector_dddp_profile_id_fkey" FOREIGN KEY ("inspector_dddp_profile_id") REFERENCES "dddp_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "farm_inspections_amendment_of_id_fkey" FOREIGN KEY ("amendment_of_id") REFERENCES "farm_inspections"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "farm_inspections_farm_id_created_at_idx" ON "farm_inspections"("farm_id", "created_at");
CREATE INDEX "farm_inspections_verification_id_status_idx" ON "farm_inspections"("verification_id", "status");
CREATE INDEX "farm_inspections_inspector_user_id_status_idx" ON "farm_inspections"("inspector_user_id", "status");

-- CreateTable: farm_inspection_checklist
CREATE TABLE "farm_inspection_checklist" (
  "id" UUID NOT NULL,
  "inspection_id" UUID NOT NULL,
  "category" "InspectionCategory" NOT NULL,
  "item_key" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "source_entity_type" "ChecklistSourceEntityType" NOT NULL DEFAULT 'SYSTEM',
  "source_entity_id" UUID,
  "result" "InspectionItemResult",
  "comments" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "farm_inspection_checklist_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_inspection_checklist_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "farm_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "farm_inspection_checklist_inspection_id_item_key_key" ON "farm_inspection_checklist"("inspection_id", "item_key");
CREATE INDEX "farm_inspection_checklist_inspection_id_category_sort_order_idx" ON "farm_inspection_checklist"("inspection_id", "category", "sort_order");

-- CreateTable: farm_inspection_evidence
CREATE TABLE "farm_inspection_evidence" (
  "id" UUID NOT NULL,
  "inspection_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "uploaded_by_id" UUID NOT NULL,
  "storage_key" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" INTEGER NOT NULL,
  "caption" TEXT,
  "category" "InspectionCategory",
  "latitude" DECIMAL(9,6),
  "longitude" DECIMAL(9,6),
  "captured_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "farm_inspection_evidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_inspection_evidence_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "farm_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_inspection_evidence_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_inspection_evidence_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "farm_inspection_evidence_inspection_id_created_at_idx" ON "farm_inspection_evidence"("inspection_id", "created_at");
CREATE INDEX "farm_inspection_evidence_farm_id_idx" ON "farm_inspection_evidence"("farm_id");

-- CreateTable: farm_verification_history
CREATE TABLE "farm_verification_history" (
  "id" UUID NOT NULL,
  "verification_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "from_status" "FarmVerificationStatus",
  "to_status" "FarmVerificationStatus" NOT NULL,
  "actor_user_id" UUID,
  "actor_role" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "remarks" TEXT,
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "farm_verification_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_verification_history_verification_id_fkey" FOREIGN KEY ("verification_id") REFERENCES "farm_verifications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_verification_history_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_verification_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "farm_verification_history_verification_id_created_at_idx" ON "farm_verification_history"("verification_id", "created_at");
CREATE INDEX "farm_verification_history_farm_id_created_at_idx" ON "farm_verification_history"("farm_id", "created_at");

-- CreateTable: farm_verification_remarks
CREATE TABLE "farm_verification_remarks" (
  "id" UUID NOT NULL,
  "verification_id" UUID NOT NULL,
  "farm_id" UUID NOT NULL,
  "author_user_id" UUID NOT NULL,
  "author_role" TEXT NOT NULL,
  "kind" "VerificationRemarkKind" NOT NULL,
  "target_section" TEXT,
  "message" TEXT NOT NULL,
  "is_resolved" BOOLEAN NOT NULL DEFAULT false,
  "resolved_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "farm_verification_remarks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "farm_verification_remarks_verification_id_fkey" FOREIGN KEY ("verification_id") REFERENCES "farm_verifications"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_verification_remarks_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "farm_verification_remarks_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "farm_verification_remarks_verification_id_created_at_idx" ON "farm_verification_remarks"("verification_id", "created_at");
CREATE INDEX "farm_verification_remarks_farm_id_kind_is_resolved_idx" ON "farm_verification_remarks"("farm_id", "kind", "is_resolved");

-- CreateTable: notifications
CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "event_type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "target_type" TEXT,
  "target_id" TEXT,
  "action_url" TEXT,
  "is_read" BOOLEAN NOT NULL DEFAULT false,
  "read_at" TIMESTAMP(3),
  "metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");
