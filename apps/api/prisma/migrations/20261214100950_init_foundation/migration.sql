-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "RoleCode" AS ENUM ('CUSTOMER', 'FARMER', 'DDDP', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER', 'STAFF', 'ADMIN', 'SUPER_ADMIN');

-- CreateEnum
CREATE TYPE "DistrictState" AS ENUM ('CLOSED', 'ONBOARDING', 'LIVE');

-- CreateEnum
CREATE TYPE "FarmStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'CORRECTION_REQUESTED', 'APPROVED', 'PUBLISHED', 'PAUSED', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PartnerType" AS ENUM ('NONE', 'FRANCHISE', 'INDEPENDENT');

-- CreateEnum
CREATE TYPE "MediaModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RevisionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CapacityReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DDDPStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "DDDPRequestStatus" AS ENUM ('PENDING', 'ASSIGNED', 'CANCELLED', 'REJECTED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "password_hash" TEXT,
    "google_id" TEXT,
    "full_name" TEXT,
    "preferred_locale" TEXT NOT NULL DEFAULT 'en',
    "email_verified_at" TIMESTAMP(3),
    "phone_verified_at" TIMESTAMP(3),
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" "RoleCode" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_by_id" UUID,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "districts" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ta" TEXT NOT NULL,
    "state" "DistrictState" NOT NULL DEFAULT 'CLOSED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "department" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_district_scopes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "assigned_by_id" UUID,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_district_scopes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farmer_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "bio" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "farmer_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farms" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "farmer_user_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "partner_type" "PartnerType" NOT NULL DEFAULT 'NONE',
    "partner_brand_name" TEXT,
    "name" TEXT NOT NULL,
    "name_ta" TEXT,
    "story" TEXT,
    "story_ta" TEXT,
    "description" TEXT,
    "description_ta" TEXT,
    "owner_relationship" TEXT,
    "address" TEXT,
    "village_area" TEXT,
    "city" TEXT,
    "taluk" TEXT,
    "pincode" TEXT,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "area_acres" DECIMAL(8,2),
    "has_well" BOOLEAN,
    "has_pump_set" BOOLEAN,
    "has_fencing" BOOLEAN,
    "parking_info" TEXT,
    "vehicle_capacity" INTEGER,
    "dining_area_info" TEXT,
    "bathroom_count" INTEGER,
    "toilet_count" INTEGER,
    "resting_room_count" INTEGER,
    "road_access_info" TEXT,
    "car_access" BOOLEAN,
    "van_access" BOOLEAN,
    "bus_access" BOOLEAN,
    "group_visit_suitable" BOOLEAN,
    "has_dining" BOOLEAN,
    "has_farm_stay" BOOLEAN,
    "farm_stay_summary" TEXT,
    "suggested_capacity" INTEGER,
    "approved_capacity" INTEGER,
    "public_contact_phone" TEXT,
    "public_contact_whatsapp" TEXT,
    "public_contact_consent" BOOLEAN NOT NULL DEFAULT false,
    "public_contact_consent_at" TIMESTAMP(3),
    "status" "FarmStatus" NOT NULL DEFAULT 'DRAFT',
    "paused_by_user_id" UUID,
    "source_rejected_farm_id" UUID,
    "submitted_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "published_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "farms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farm_media" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "is_cover" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "moderation_status" "MediaModerationStatus" NOT NULL DEFAULT 'PENDING',
    "moderated_by_id" UUID,
    "moderation_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "farm_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farm_activities" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ta" TEXT,
    "description_en" TEXT,
    "description_ta" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "farm_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farm_facilities" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ta" TEXT,
    "description_en" TEXT,
    "description_ta" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "farm_facilities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farm_food_items" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ta" TEXT,
    "description_en" TEXT,
    "description_ta" TEXT,
    "meal_type" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "farm_food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farm_revisions" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "submitted_by_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "RevisionStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_id" UUID,
    "review_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "farm_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_reviews" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "from_status" "FarmStatus" NOT NULL,
    "to_status" "FarmStatus" NOT NULL,
    "reason" TEXT,
    "evidence_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capacity_reviews" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "suggested_capacity" INTEGER NOT NULL,
    "approved_capacity" INTEGER,
    "status" "CapacityReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),

    CONSTRAINT "capacity_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dddp_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "dddp_code" TEXT NOT NULL,
    "district_id" UUID NOT NULL,
    "status" "DDDPStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dddp_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dddp_support_requests" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "notes" TEXT,
    "status" "DDDPRequestStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dddp_support_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farm_dddp_assignments" (
    "id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "dddp_profile_id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "assigned_by_id" UUID NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "ended_by_id" UUID,
    "end_reason" TEXT,

    CONSTRAINT "farm_dddp_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID,
    "actor_role" TEXT,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "old_state" JSONB,
    "new_state" JSONB,
    "reason" TEXT,
    "request_id" TEXT,
    "ip_address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_google_id_key" ON "users"("google_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_id_permission_id_key" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_key" ON "user_roles"("user_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "districts_code_key" ON "districts"("code");

-- CreateIndex
CREATE INDEX "districts_state_idx" ON "districts"("state");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_user_id_key" ON "staff_profiles"("user_id");

-- CreateIndex
CREATE INDEX "staff_district_scopes_district_id_idx" ON "staff_district_scopes"("district_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_district_scopes_user_id_district_id_key" ON "staff_district_scopes"("user_id", "district_id");

-- CreateIndex
CREATE UNIQUE INDEX "farmer_profiles_user_id_key" ON "farmer_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "farms_slug_key" ON "farms"("slug");

-- CreateIndex
CREATE INDEX "farms_farmer_user_id_idx" ON "farms"("farmer_user_id");

-- CreateIndex
CREATE INDEX "farms_district_id_status_idx" ON "farms"("district_id", "status");

-- CreateIndex
CREATE INDEX "farms_status_idx" ON "farms"("status");

-- CreateIndex
CREATE INDEX "farms_city_idx" ON "farms"("city");

-- CreateIndex
CREATE UNIQUE INDEX "farms_id_district_id_key" ON "farms"("id", "district_id");

-- CreateIndex
CREATE INDEX "farm_media_farm_id_sort_order_idx" ON "farm_media"("farm_id", "sort_order");

-- CreateIndex
CREATE INDEX "farm_activities_farm_id_idx" ON "farm_activities"("farm_id");

-- CreateIndex
CREATE INDEX "farm_facilities_farm_id_idx" ON "farm_facilities"("farm_id");

-- CreateIndex
CREATE INDEX "farm_food_items_farm_id_idx" ON "farm_food_items"("farm_id");

-- CreateIndex
CREATE INDEX "farm_revisions_farm_id_status_idx" ON "farm_revisions"("farm_id", "status");

-- CreateIndex
CREATE INDEX "verification_reviews_farm_id_created_at_idx" ON "verification_reviews"("farm_id", "created_at");

-- CreateIndex
CREATE INDEX "capacity_reviews_farm_id_status_idx" ON "capacity_reviews"("farm_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "dddp_profiles_user_id_key" ON "dddp_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "dddp_profiles_dddp_code_key" ON "dddp_profiles"("dddp_code");

-- CreateIndex
CREATE INDEX "dddp_profiles_district_id_status_idx" ON "dddp_profiles"("district_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "dddp_profiles_id_district_id_key" ON "dddp_profiles"("id", "district_id");

-- CreateIndex
CREATE INDEX "dddp_support_requests_farm_id_status_idx" ON "dddp_support_requests"("farm_id", "status");

-- CreateIndex
CREATE INDEX "farm_dddp_assignments_farm_id_is_active_idx" ON "farm_dddp_assignments"("farm_id", "is_active");

-- CreateIndex
CREATE INDEX "farm_dddp_assignments_dddp_profile_id_is_active_idx" ON "farm_dddp_assignments"("dddp_profile_id", "is_active");

-- CreateIndex
CREATE INDEX "audit_logs_target_type_target_id_idx" ON "audit_logs"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_district_scopes" ADD CONSTRAINT "staff_district_scopes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_district_scopes" ADD CONSTRAINT "staff_district_scopes_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_district_scopes" ADD CONSTRAINT "staff_district_scopes_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farmer_profiles" ADD CONSTRAINT "farmer_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_farmer_user_id_fkey" FOREIGN KEY ("farmer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_paused_by_user_id_fkey" FOREIGN KEY ("paused_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_source_rejected_farm_id_fkey" FOREIGN KEY ("source_rejected_farm_id") REFERENCES "farms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_media" ADD CONSTRAINT "farm_media_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_media" ADD CONSTRAINT "farm_media_moderated_by_id_fkey" FOREIGN KEY ("moderated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_activities" ADD CONSTRAINT "farm_activities_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_facilities" ADD CONSTRAINT "farm_facilities_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_food_items" ADD CONSTRAINT "farm_food_items_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_revisions" ADD CONSTRAINT "farm_revisions_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_revisions" ADD CONSTRAINT "farm_revisions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_revisions" ADD CONSTRAINT "farm_revisions_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_reviews" ADD CONSTRAINT "verification_reviews_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_reviews" ADD CONSTRAINT "verification_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_reviews" ADD CONSTRAINT "capacity_reviews_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_reviews" ADD CONSTRAINT "capacity_reviews_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_reviews" ADD CONSTRAINT "capacity_reviews_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dddp_profiles" ADD CONSTRAINT "dddp_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dddp_profiles" ADD CONSTRAINT "dddp_profiles_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dddp_support_requests" ADD CONSTRAINT "dddp_support_requests_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dddp_support_requests" ADD CONSTRAINT "dddp_support_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_dddp_assignments" ADD CONSTRAINT "farm_dddp_assignments_farm_id_district_id_fkey" FOREIGN KEY ("farm_id", "district_id") REFERENCES "farms"("id", "district_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_dddp_assignments" ADD CONSTRAINT "farm_dddp_assignments_dddp_profile_id_district_id_fkey" FOREIGN KEY ("dddp_profile_id", "district_id") REFERENCES "dddp_profiles"("id", "district_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_dddp_assignments" ADD CONSTRAINT "farm_dddp_assignments_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_dddp_assignments" ADD CONSTRAINT "farm_dddp_assignments_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farm_dddp_assignments" ADD CONSTRAINT "farm_dddp_assignments_ended_by_id_fkey" FOREIGN KEY ("ended_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Domain Invariants: partial unique index & check constraints
CREATE UNIQUE INDEX "uq_farm_dddp_active_assignment"
    ON "farm_dddp_assignments" ("farm_id")
    WHERE "is_active" = true;

ALTER TABLE "users"
    ADD CONSTRAINT "chk_users_has_identifier"
    CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL OR "google_id" IS NOT NULL);

ALTER TABLE "farms"
    ADD CONSTRAINT "chk_farms_positive_capacities"
    CHECK (("suggested_capacity" IS NULL OR "suggested_capacity" > 0) AND ("approved_capacity" IS NULL OR "approved_capacity" > 0));

ALTER TABLE "farms"
    ADD CONSTRAINT "chk_farms_non_negative_counts"
    CHECK (("vehicle_capacity" IS NULL OR "vehicle_capacity" >= 0) AND ("bathroom_count" IS NULL OR "bathroom_count" >= 0) AND ("toilet_count" IS NULL OR "toilet_count" >= 0) AND ("resting_room_count" IS NULL OR "resting_room_count" >= 0));

ALTER TABLE "farms"
    ADD CONSTRAINT "chk_farms_public_contact_consent_ts"
    CHECK (NOT "public_contact_consent" OR "public_contact_consent_at" IS NOT NULL);

ALTER TABLE "farm_media"
    ADD CONSTRAINT "chk_farm_media_size_positive"
    CHECK ("size_bytes" > 0);

ALTER TABLE "capacity_reviews"
    ADD CONSTRAINT "chk_capacity_reviews_positive"
    CHECK ("suggested_capacity" > 0 AND ("approved_capacity" IS NULL OR "approved_capacity" > 0));
