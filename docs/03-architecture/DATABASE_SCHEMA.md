# TTPS Database Schema — Design Notes

This document defines conceptual entities and invariants, not a final SQL/ORM schema. Inspect the existing migrations and canonical repository schema before creating or altering tables.

## Conceptual entities
- `User` — authenticated identity and account state.
- `Role` / `Permission` / `UserRole` — access control.
- `FarmerProfile` — farmer-specific profile and private contact data.
- `Farm` — farm identity, owner relationship, address, location and status.
- `FarmMedia` — photos, cover image, moderation state and metadata.
- `FarmActivity` — activities offered by a farm.
- `FarmFacility` — facility information.
- `FarmFood/Menu` — dining and food information.
- `FarmApplication` — submitted information and review lifecycle.
- `VerificationReview` — reviewer, evidence, decision, reason and timestamps.
- `CapacityReview` — farmer-suggested and Admin-approved capacity, reason and history.
- `DDDPProfile` — district partner identity, district and lifecycle state.
- `FarmDDDPAssignment` — farm-level assignment with effective period/status/history.
- `FranchiseProfile` — franchise partner identity and agreement/compliance metadata.
- `IndependentPartnerProfile` — partner's existing business identity and network relationship.
- `StaffProfile` / `StaffPermission` — internal staff scope.
- `AnalyticsEvent` — event name, actor/session context, target and timestamp with privacy controls.
- `AuditLog` — sensitive actor/action/target/reason/state changes.
- Future only: `Experience`, `AvailabilitySlot`, `Booking`, `Payment`, `Refund`, `Review`, `PartnerEarning`, `Payout`.

## Key invariants
- A farmer may own/manage multiple farms.
- Farm access is checked per farm.
- One active DDDP assignment per farm.
- One DDDP may be assigned to multiple farms.
- Farm and DDDP district must match.
- Assignment history must not be overwritten/deleted when reassigned.
- Farm publication requires authorized approval.
- Suggested capacity and approved capacity are distinct values/states.
- Public farm response must not expose private farmer email.
- Phase 1 has no live availability/booking reservation state.

## Schema design checklist
- Define primary keys and stable public identifiers.
- Add foreign keys and appropriate unique constraints.
- Define soft-delete/retention policy with owner approval.
- Index search/filter fields and foreign keys based on query plans.
- Use transactions for assignment and verification state changes.
- Add audit records for privileged changes.
- Define data classification, retention and deletion rules.
- Use migrations with review and rollback strategy.
- Do not create speculative Phase 2 tables unless the architecture owner approves the scope.

## Required follow-up
Generate the actual ERD and field-level schema from the repository's current migrations/models. Do not treat this conceptual list as a migration script.

## Implemented F-102 baseline (Prisma + PostgreSQL)
- **Schema & config:** `apps/api/prisma/schema.prisma`, `apps/api/prisma7.config.ts`
- **Initial migration:** `apps/api/prisma/migrations/20261214100950_init_foundation/migration.sql`
- **F-103 migration:** `apps/api/prisma/migrations/20261214142117_f103_auth_sessions_mfa_invites/migration.sql` (adds `users.mfa_secret`, `sessions`, `user_invites`, `email_action_tokens`)
- **F-201 migration:** `apps/api/prisma/migrations/20261214193419_f201_farmer_profile_terms/migration.sql` (adds `farmer_profiles.terms_accepted_at` and `farmer_profiles.terms_version`)
- **F-301 migration:** `apps/api/prisma/migrations/20261215072549_f301_user_permissions/migration.sql` (adds `user_permissions` table for Admin permission delegation such as `farm.approve`)
- **F-401 migration:** `apps/api/prisma/migrations/20261215075732_f401_analytics_events/migration.sql` (adds `analytics_events` for Phase 1 discovery & contact-intent tracking)
- **Step 6 migration:** `apps/api/prisma/migrations/20261215082855_step6_dddp_field_notes/migration.sql` (adds `dddp_field_notes` for private DDDP field visit observations)
- **Step 7 migration:** `apps/api/prisma/migrations/20261215083830_step7_partner_profiles/migration.sql` (adds `partner_profiles` for Franchise & Independent Network Partner business profiles)
- **Phase 2 migration:** `apps/api/prisma/migrations/20261215090952_phase2_marketplace_foundation/migration.sql` (adds `platform_commercial_configs`, `partner_commercial_overrides`, `experiences`, `availability_slots`, `bookings`, `qr_visit_passes`, `payments`, `refunds`, `booking_reviews`, `partner_earnings`, `payouts`, plus DB check constraints `chk_slots_booked_within_capacity`, `chk_experiences_positive_price_and_guests`, `chk_bookings_valid_amounts`, `chk_reviews_rating_range`)
- **Unified 7-role migration:** `apps/api/prisma/migrations/20261216110000_remove_super_admin_role/migration.sql` (migrates any `SUPER_ADMIN` user roles/invites to `ADMIN`, ensures `ADMIN` holds all governance/finance permissions, and removes `SUPER_ADMIN` from `RoleCode` enum)
- **Admin governance workflows migration:** `apps/api/prisma/migrations/20261216114500_admin_governance_workflows/migration.sql` (adds `reference_catalogue_items`, `governance_tickets`, and `franchise_compliance_records`)
- **Seed:** `apps/api/prisma/seed.ts` (7 roles, 24 permissions, 39 role-permission links, and default bilingual reference catalogue presets)
- **Implemented tables:**
  - Identity & RBAC: `users`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_permissions`, `staff_profiles`, `staff_district_scopes`
  - Districts: `districts` (`name_en`, `name_ta`, `state`: `CLOSED | ONBOARDING | LIVE`)
  - Farmers & Farms: `farmer_profiles`, `farms` (`latitude`/`longitude` per D-015; separate `suggested_capacity`/`approved_capacity`; separate `public_contact_phone`/`public_contact_whatsapp` + consent per D-013; 9 lifecycle states per D-012), `farm_media`, `farm_activities`, `farm_facilities`, `farm_food_items`, `farm_revisions`, `verification_reviews`, `capacity_reviews`
  - DDDP & Partners: `dddp_profiles`, `dddp_support_requests`, `farm_dddp_assignments`, `dddp_field_notes`, `partner_profiles`, `franchise_compliance_records`
  - Reference Catalogues & Governance: `reference_catalogue_items`, `governance_tickets`
  - Phase 2 Marketplace & Finance: `platform_commercial_configs`, `partner_commercial_overrides`, `experiences`, `availability_slots`, `bookings`, `qr_visit_passes`, `payments`, `refunds`, `booking_reviews`, `partner_earnings`, `payouts`
  - Audit & Analytics: `audit_logs`, `analytics_events`
- **Enforced database invariants:**
  - `uq_farm_dddp_active_assignment`: partial unique index on `farm_dddp_assignments(farm_id) WHERE is_active = true` (max 1 active DDDP per farm, preserving full history).
  - Composite foreign keys `(farm_id, district_id)` and `(dddp_profile_id, district_id)` on `farm_dddp_assignments` enforce same-district matching at the database layer.
  - Check constraints on user identifiers (`chk_users_has_identifier`), positive capacities (`chk_farms_positive_capacities`, `chk_capacity_reviews_positive`), non-negative counts (`chk_farms_non_negative_counts`), positive media byte size (`chk_farm_media_size_positive`), and consent timestamp (`chk_farms_public_contact_consent_ts`).
- **Pending follow-up:** Add PostGIS `geography(Point, 4326)` column and spatial index in a subsequent migration once PostGIS is installed on PostgreSQL (D-015).
- **2026-12-16 (`20261216210000_remediation_notifications_payments_invariants`):** Added `PaymentProvider.OFFLINE`, `PhoneOtpChallenge` (`phone_otp_challenges`), `PaymentWebhookEvent` (`payment_webhook_events` with unique `(provider, event_id)`), offline reconciliation & webhook columns on `payments`, provider/error/manual columns on `refunds`, settlement evidence columns on `payouts`, and partial unique index `dddp_support_requests_pending_farm_uidx` on `dddp_support_requests(farm_id) WHERE status = 'PENDING'`.
