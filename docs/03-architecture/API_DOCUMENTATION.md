# TTPS API Documentation — Contract Rules

The actual endpoint inventory must be generated from the current backend source/OpenAPI output. This document establishes contract conventions and domain groupings; it does not invent endpoint paths.

## API groups
- Authentication and sessions.
- Farmer profile and farm management.
- Farm applications and verification.
- Public farm discovery/search/details.
- Farm media.
- DDDP profiles, requests and assignments.
- Franchise partner management.
- Independent partner management.
- Admin and staff operations.
- Analytics and reporting.
- Future bookings/experiences/payments (disabled until approved).

## Contract requirements
For every endpoint document:
- HTTP method and actual path.
- Purpose and phase.
- Authentication requirement.
- Required permission(s).
- Resource ownership/scope rules.
- Request schema and validation.
- Response schema and examples.
- Error codes and failure conditions.
- Idempotency behavior for retryable mutations.
- Pagination/filter/sort behavior.
- Audit/event side effects.
- Rate limits and sensitive-data notes.

## Response conventions
Use the existing repository standard. Do not introduce a new response envelope or error shape without an architecture decision. Ensure validation errors, authorization errors, missing resources, conflicts and server errors are distinguishable without leaking secrets.

## Security
- Validate input on the server.
- Enforce object-level authorization (prevent IDOR).
- Avoid mass assignment.
- Do not trust role or owner IDs supplied by clients.
- Public endpoints expose only approved fields.
- Protect privileged mutations with authorization and audit.
- Use idempotency for payment/booking operations if/when Phase 2 is approved.

## Documentation generation
Prefer OpenAPI generated from the real implementation. Keep examples synchronized with tests and DTO/schema definitions.

## Implemented F-101 / F-103 endpoints (`apps/api`)
- Swagger OpenAPI JSON/UI is served at `/docs` when `NODE_ENV !== 'production'`.
- **Health (`@Public()`):**
  - `GET /health` — Service and PostgreSQL/Redis readiness status.
- **Authentication & Sessions (`@Public()` unless noted):**
  - `POST /auth/register` — Self-registration for `CUSTOMER` or `FARMER` only (Argon2id password hash, Zod-validated).
  - `POST /auth/login` — Email/phone + password login (requires `totpCode` when MFA is enabled).
  - `POST /auth/google` — Verified Google ID-token login (never auto-links unverified email accounts).
  - `POST /auth/refresh` — Rotates opaque refresh token and issues new JWT access token.
  - `POST /auth/invite/accept` — Accepts Staff/Admin/Partner/DDDP invitation token and sets password.
  - `POST /auth/password-reset/request` & `POST /auth/password-reset/confirm` — Email-based password reset (revokes active sessions).
  - `POST /auth/logout` (`@Authenticated()`) — Revokes current session.
  - `GET /auth/me` (`@Authenticated()`) — Returns current authenticated user context (never returns password hashes or MFA secrets).
  - `PATCH /auth/me/locale` (`@Authenticated()`) — Persists authenticated user `preferredLocale` (`en` | `ta`).
  - `POST /auth/mfa/setup` & `POST /auth/mfa/enable` (`@Authenticated()`) — Generates and verifies RFC 6238 TOTP MFA.
- **Role Boundaries & Admin User Operations (Bearer JWT + RBAC):**
  - `GET /customer/me` (`CUSTOMER`)
  - `GET /farmer/me` (`FARMER`)
  - `GET /dddp/me` (`DDDP`)
  - `GET /franchise/me` (`FRANCHISE_PARTNER`)
  - `GET /partner/me` (`INDEPENDENT_PARTNER`)
  - `GET /staff/me` (`STAFF` + MFA verified)
  - `GET /admin/me` (`ADMIN` + MFA verified)
  - `GET /admin/users` (`ADMIN`, `user.manage`, MFA verified) — Paginated account directory across all 7 roles with role/status/search filters and active pending invites.
  - `POST /admin/invites` (`ADMIN`, `user.manage`, MFA verified; audited)
  - `PATCH /admin/users/:id/status`, `POST /admin/users/:id/suspend`, & `POST /admin/users/:id/reset-password` (`ADMIN`, `user.manage`, MFA verified; audited status transition or 1-hour password reset token issuance)
- **District Control & Staff Scoping (`F-104`):**
  - `GET /districts` (`@Public()`) — Lists `LIVE` districts only (`id`, `code`, `nameEn`, `nameTa`, `state`).
  - `GET /districts/onboarding` (`FARMER`, `ADMIN`) — Lists `ONBOARDING` and `LIVE` districts eligible for farm creation.
  - `GET /staff/districts` (`STAFF` + MFA verified) — Lists only districts assigned in `staff_district_scopes`.
  - `GET /admin/districts` (`ADMIN`, `district.manage`, MFA verified) — Lists all districts with linked record counts (`farms`, `dddpProfiles`, `dddpAssignments`, `staffScopes`).
  - `POST /admin/districts` (`ADMIN`, `district.manage`, MFA verified; audited) — Creates bilingual district.
  - `PATCH /admin/districts/:id` (`ADMIN`, `district.manage`, MFA verified; requires `reason`; audited) — Updates district `code`, `nameEn`, and `nameTa`.
  - `PATCH /admin/districts/:id/state` (`ADMIN`, `district.manage`, MFA verified; requires `reason`; audited) — Transitions district between `CLOSED`, `ONBOARDING`, and `LIVE` without deleting farms.
  - `DELETE /admin/districts/:id` (`ADMIN`, `district.manage`, MFA verified; requires `reason`; audited) — Deletes an unused district; refuses deletion (`409 DISTRICT_IN_USE`) when farms, DDDP profiles/assignments, or staff scopes reference it.
  - `PUT /admin/staff/:id/districts` (`ADMIN`, `role.manage`, MFA verified; audited) — Replaces assigned district scopes for a `STAFF` user.
- **Farmer Registration & Profile (`F-201`):**
  - `POST /farmer/register` (`@Public()`) — Registers a `FARMER` account with required `acceptedTerms: true` and `displayName`; refuses duplicate `phone` or `email` (`409`).
  - `GET /farmer/profile` (`FARMER`, `farm.read.own`) — Returns private farmer account details, profile, and farm status counts.
  - `PATCH /farmer/profile` (`FARMER`, `farm.update.own`) — Updates farmer display name, bio, full name, preferred locale, and phone/email (enforcing uniqueness `409` and resetting verification on change; audited).
- **Farmer Farm Drafts & Details (`F-202` — strict per-farm ownership):**
  - `GET /farmer/farms` (`FARMER`, `farm.read.own`) — Lists farms owned by the authenticated farmer.
  - `POST /farmer/farms` (`FARMER`, `farm.create`) — Creates a `DRAFT` farm in an `ONBOARDING` or `LIVE` district (refuses `CLOSED` districts).
  - `GET /farmer/farms/:id` (`FARMER`, `farm.read.own`) — Returns owned farm details, activities, facilities, food menu, and media (`403` for other farmers).
  - `PATCH /farmer/farms/:id` (`FARMER`, `farm.update.own`) — Updates editable `DRAFT`/`CORRECTION_REQUESTED` details or creates a `PENDING` `FarmRevision` for `PUBLISHED` farms (strips/ignores `approvedCapacity` and `status`; records public contact consent timestamp; audited).
  - `PUT /farmer/farms/:id/activities`, `PUT /farmer/farms/:id/facilities`, `PUT /farmer/farms/:id/food-items` (`FARMER`, `farm.update.own`) — Replaces bilingual farm activities, facilities, and food menu items for editable owned farms.
- **Farmer Farm Media (`F-203` — strict ownership & server-side magic-byte/size validation):**
  - `POST /farmer/farms/:farmId/media` (`FARMER`, `farm.update.own`, `multipart/form-data`) — Validates JPEG/PNG/WebP magic bytes and `<= 5 MiB` size server-side, stores behind `MediaStorage` (`local` or `s3`), creates `PENDING` `FarmMedia` (or pending revision if `PUBLISHED`), and logs audit entry.
  - `PATCH /farmer/farms/:farmId/media/:mediaId/cover` (`FARMER`, `farm.update.own`) — Sets cover photo for editable owned farm.
  - `DELETE /farmer/farms/:farmId/media/:mediaId` (`FARMER`, `farm.update.own`) — Deletes photo from DB and `MediaStorage`, promoting another photo to cover if needed.
  - `GET /media/files/farms/:farmId/:fileName` (`@Public()`, local driver only) — Serves validated local farm images with `X-Content-Type-Options: nosniff`.
- **Farmer Farm Preview, Submit & Lifecycle (`F-204`):**
  - `GET /farmer/farms/:id/preview` (`FARMER`, `farm.read.own`) — Returns visitor preview (excluding private farmer email/login phone) plus submission readiness checklist.
  - `POST /farmer/farms/:id/submit` (`FARMER`, `farm.submit`) — Transitions `DRAFT` or `CORRECTION_REQUESTED` to `SUBMITTED` after readiness & district checks; records `VerificationReview` + `AuditLog`.
  - `GET /farmer/farms/:id/status` (`FARMER`, `farm.read.own`) — Returns lifecycle status, `verificationReviews`, `capacityReviews`, `pendingRevisions`, and `canFarmerResume`.
  - `POST /farmer/farms/:id/pause` & `POST /farmer/farms/:id/resume` (`FARMER`, `farm.pause.own`) — Pauses `PUBLISHED` farm or resumes a farm paused by the same farmer (Admin-paused farms refuse farmer resume with `403`).
  - `POST /farmer/farms/:id/resubmit-draft` (`FARMER`, `farm.create`) — Clones a `REJECTED` farm into a new `DRAFT` copy (`sourceRejectedFarmId` preserved).
- **Admin & Staff Verification Governance (`F-301` — MFA required for all endpoints):**
  - `GET /ops/farms` & `GET /ops/farms/:id` (`STAFF`/`ADMIN`, `farm.review`) — Paginated farm review queue and detailed review packet (Staff automatically restricted to `staff_district_scopes`).
  - `POST /ops/farms/:id/start-review` (`farm.review`) — Claims a `SUBMITTED` farm into `UNDER_REVIEW` and logs `VerificationReview` + `AuditLog`.
  - `POST /ops/farms/:id/request-correction` (`farm.request_correction`) — Returns `UNDER_REVIEW` farm to `CORRECTION_REQUESTED` with mandatory reason.
  - `POST /ops/farms/:id/approve` (`farm.approve` — held by Admins or Staff delegated by `ADMIN`) — Approves `UNDER_REVIEW` farm (`APPROVED`).
  - `POST /ops/farms/:id/reject` (`farm.reject`) — Rejects `UNDER_REVIEW` farm with mandatory reason (`REJECTED`).
  - `PATCH /ops/farms/:id/media/:mediaId/moderate` (`farm.media.moderate`) — Sets photo `moderationStatus` to `APPROVED` or `REJECTED` with audit log.
  - `POST /admin/farms/:id/publish`, `pause` (`ADMIN`, `farm.publish` / `farm.suspend`) & `POST /admin/farms/:id/suspend` (`ADMIN` or delegated `STAFF`, `farm.suspend`) — Publishes, pauses, or suspends (mandatory reason) listings with audit trail; Staff suspensions are strictly scoped to `staff_district_scopes`.
  - `POST /admin/farms/:id/revisions/:revisionId/review` (`ADMIN`, `farm.publish`) — Approves (applying JSON payload) or rejects pending post-publication revisions.
  - `POST /admin/staff/:id/farm-approve` & `POST /admin/staff/:id/permissions` (`ADMIN`, `role.manage`) — Grants or revokes delegatable user-level permissions (`farm.approve`, `farm.suspend`, `dddp.assign`, `dddp.reassign`) on a Staff account.
  - `GET /admin/audit-logs` (`ADMIN`, MFA, `audit.read`) — Filterable, newest-first paginated audit history (`from`/`to` use Asia/Kolkata calendar days).
- **Capacity Approval (`F-302`):**
  - `POST /farmer/farms/:id/capacity-request` (`FARMER`, `farm.update.own`) — Updates `suggestedCapacity` and creates a `PENDING` `CapacityReview` without altering `approvedCapacity`.
  - `POST /admin/farms/:id/capacity` (`ADMIN`, `capacity.approve`, MFA required) — Approves or rejects visitor capacity requests while keeping `suggestedCapacity` distinct from `approvedCapacity` (Phase 1 informational only).
- **Staff Access & District Control UI (`F-303`):**
  - `GET /admin/staff` (`ADMIN`, `user.manage`, MFA required) — Lists Staff accounts with assigned `districts` and `farmApproveDelegated` state.
  - `GET /admin/partners` (`ADMIN`, `user.manage`, MFA required) — Lists Franchise and Independent Network Partner accounts, brand profiles, franchise compliance records, and farm verification summaries.
  - `PUT /admin/partners/:userId/franchise-compliance` (`ADMIN`, `user.manage`, MFA required) — Updates agreement, training, inspection, and operational notes for Franchise Partners only (refuses Independent Partners/DDDPs per Rules 3 & 4).
  - `GET /admin/catalogues`, `POST /admin/catalogues`, `PATCH /admin/catalogues/:id`, `DELETE /admin/catalogues/:id` (`ADMIN`, `district.manage`, MFA) & `GET /public/catalogues` (`@Public()`) — Manages bilingual farm categories, activity tags, and facility presets (blocking code change or deletion when a `FARM_CATEGORY` is still referenced by farms).
  - `POST /governance/tickets`, `GET /governance/tickets/mine` (`@Authenticated()`) & `GET /ops/tickets`, `PATCH /ops/tickets/:id/status` (`STAFF`/`ADMIN`, `farm.review`, MFA) — Moderation appeals, safety incidents, complaints, and listing quality triage.
  - `GET /ops/farms/:id` (`STAFF`/`ADMIN`, `farm.review`, MFA) also returns automated `riskAlerts` (`DUPLICATE_CONTACT_PHONE`, `DUPLICATE_FARM_NAME`, `PROXIMITY_COLLISION`, `MISSING_COORDINATES`).
  - `GET /admin/system-health` (`ADMIN`, `audit.read`, MFA required) — Reports PostgreSQL/Redis readiness, API uptime, active sessions, and pending operational queue counts.
  - Uses existing `GET/POST /admin/districts`, `PATCH /admin/districts/:id/state`, `PUT /admin/staff/:id/districts`, `POST /admin/staff/:id/farm-approve`, `POST /admin/invites`, and `GET /staff/districts`.
- **Manual DDDP Assignment (`F-304`):**
  - `POST /farmer/farms/:id/dddp-request` (`FARMER`, `dddp.request`) — Creates a `PENDING` `DDDPSupportRequest` for an eligible owned farm (`DRAFT`–`PAUSED`, refuses `REJECTED`/`SUSPENDED`).
  - `GET /ops/dddps` & `GET /ops/dddp-requests` (`STAFF`/`ADMIN`, `farm.review`, MFA required) — Lists DDDP profiles, farmer `PENDING` support requests, and active farm-DDDP assignments (district-scoped for Staff).
  - `GET /admin/dddp-users`, `POST /admin/dddps`, `PATCH /admin/dddps/:id/status` (`ADMIN`, `user.manage`, MFA required) — Manages DDDP profiles while enforcing Rule 4 (a DDDP cannot be a Franchise or Independent Partner).
  - `POST /ops/farms/:id/dddp-assign` & `POST /ops/farms/:id/dddp-unassign` (`dddp.assign` / `dddp.reassign`, MFA required) — Assigns or reassigns a single active `ACTIVE` DDDP in the exact same district inside a transaction while preserving full `farm_dddp_assignments` history.
- **Public Discovery & Analytics Foundation (`F-401`):**
  - `GET /public/farms` (`@Public()`) — Search & filter published farms strictly within `LIVE` districts (`districtId`, `districtCode`, `city`, `search`, `hasDining`, `hasFarmStay`, `groupVisitSuitable`). Exposes only approved public attributes & `APPROVED` cover media (never private emails, login phones, or farmer-suggested capacity).
  - `GET /public/farms/:slug` (`@Public()`) — Returns full approved public listing details (`APPROVED` media only, `approvedCapacity` marked informational-only, public phone/WhatsApp only when `publicContactConsent` is true, and partner brand identity preserved). Returns `404` for unpublished or non-`LIVE`-district farms.
  - `POST /public/analytics/events` (`@Public()`) — Records Phase 1 discovery and contact-intent events (`search`, `farm_profile_viewed`, `call_clicked`, `whatsapp_clicked`, `directions_clicked`, `share_clicked`), explicitly flagging click events as intent-only.
  - `GET /public/analytics/summary` (`ADMIN` with `audit.read` & MFA) — Summarizes persisted analytics event counts grouped by `eventType`.
- **DDDP Portal (`Step 6` + `D-032` — requires `DDDP` role + active `DDDPProfile`, plus active `FarmDDDPAssignment` for per-farm actions):**
  - `GET /dddp/profile` — Returns active DDDP profile & assigned district.
  - `GET /dddp/directory` — Returns active DDDP profile, district rollout & farm breakdown stats, peer DDDPs in the same district, and `PUBLISHED` district farms.
  - `GET /dddp/requests` — Lists read-only farmer DDDP support requests targeting farms in the DDDP's assigned district (without exposing private farmer email/phone for unassigned farms).
  - `GET /dddp/history` — Returns historical/active `farm_dddp_assignments`, recent DDDP `audit_logs` activity trail, and field notes.
  - `GET /dddp/farms` & `GET /dddp/farms/:id` — Lists/inspects actively assigned farms with readiness checklist (`evaluateFarmReadiness`), offerings (`activities`, `facilities`, `foodItems`), media, field notes, and revisions.
  - `GET /dddp/farms/:id/notes` & `POST /dddp/farms/:id/notes` — Reads/creates private `DDDPFieldNote` records visible only to assigned DDDPs and Staff/Admin.
  - `POST /dddp/farms/:id/recommended-edits` — Submits recommended farm detail edits as a `PENDING` `FarmRevision` for Admin review.
  - `POST /dddp/farms/:id/media` — Uploads a validated photo (`PENDING` moderationStatus) for an assigned farm.
- **Franchise & Independent Partner Portals (`Step 7` — strictly role-isolated `FRANCHISE_PARTNER` vs `INDEPENDENT_PARTNER`, excludes DDDPs):**
  - `GET/PUT /franchise/profile`, `GET/POST /franchise/farms`, `GET/PATCH /franchise/farms/:id`, `POST /franchise/farms/:id/media`, `POST /franchise/farms/:id/submit`, `GET /franchise/analytics` — Franchise Partner profile, farm verification drafts, and contact-intent metrics.
  - `GET/PUT /partner/profile`, `GET/POST /partner/farms`, `GET/PATCH /partner/farms/:id`, `POST /partner/farms/:id/media`, `POST /partner/farms/:id/submit`, `GET /partner/analytics` — Independent Network Partner profile preserving custom `businessBrandName` / `partnerBrandName` without forced TTPS branding, farm verification drafts, and contact-intent metrics.
- **Phase 2 Marketplace, Bookings, QR Passes, Reviews & Finance (`P2-101` to `P2-106`):**
  - `GET /public/farms/:slug/availability` & `GET /public/farms/:slug/reviews` (`@Public()`) — Live open booking slots, active experience packages, and published verified-booking reviews.
  - `POST /public/webhooks/payments/:provider` (`@Public()`, HMAC-verified `SANDBOX` or `RAZORPAY`) — Idempotent payment webhook capture/failure reconciliation releasing seats on failure and issuing QR passes + partner earnings on capture.
  - `GET/POST /owner/farms/:farmId/experiences`, `PATCH /owner/experiences/:id`, `GET/POST /owner/farms/:farmId/slots`, `PATCH /owner/slots/:id`, `PATCH /owner/slots/:id/status`, `GET /owner/farms/:farmId/bookings`, `POST /owner/bookings/:id/cancel` (`FARMER`/`FRANCHISE_PARTNER`/`INDEPENDENT_PARTNER`) — Experience & host-defined slot inventory (allowing full schedule/capacity edits on empty slots and `totalCapacity`-only adjustments on active booked slots; completed/cancelled slots remain locked), owner bookings list, and host-initiated cancellations.
  - `GET /customer/bookings`, `GET /customer/bookings/:id`, `POST /customer/bookings`, `POST /customer/bookings/:id/pay-sandbox`, `POST /customer/bookings/:id/cancel`, `POST /customer/bookings/:id/review` (`CUSTOMER`) — Idempotent booking creation (`idempotencyKey`, atomic SQL seat reservation), sandbox test capture, policy-window cancellation refund requests, and completed-visit reviews.
  - `POST /ops/qr/verify`, `POST /ops/qr/check-in`, `POST /ops/qr/check-out` — HMAC-verified QR pass check-in (strictly restricted to `slotDate === todayInIndia()`, rejecting both past and future advance check-ins with `QR_PASS_DATE_EXPIRED` / `QR_PASS_NOT_YET_VALID`) and check-out (`CHECKED_IN` -> `COMPLETED`), accessible to the farm owner/partner or MFA-verified scoped Staff/Admin. Advance Pay on Arrival cash/UPI collection (`POST /ops/qr/collect-arrival/:bookingId`) remains permitted for future reservations while check-in stays locked until the visit date.
  - `GET/PUT /admin/finance/commercial-config`, `PUT /admin/finance/partners/:userId/commercial-override`, `POST /admin/finance/admins/:userId/permissions`, `GET /admin/finance/ledger`, `POST /admin/finance/refunds/:id/process`, `POST /admin/finance/payouts`, `PATCH /admin/finance/payouts/:id/status` — Admin finance governance gated by `finance.read`, `finance.refund`, `finance.payout`, `commercial.manage`, and `role.manage`.
  - `GET /admin/bookings`, `POST /admin/bookings/:id/cancel`, `GET /admin/reviews`, & `PATCH /admin/reviews/:id/moderate` (`ADMIN`, MFA verified) — Global booking search, exceptional Admin booking cancellation with full-refund policy trigger & seat release, and verified guest review moderation (`PUBLISHED`/`HIDDEN`).
  - `GET /ops/bookings` (`STAFF`/`ADMIN`, `farm.review`, MFA verified) — District-scoped read-only booking search for assigned Staff operations (omits guest email/phone for non-Admin callers and enforces Staff district scope on `farmId` filter).
- **Email Verification, Customer Phone OTP & Analytics Reporting:**
  - `POST /auth/email-verification/request` (Public, throttled) — Queues a verification email without disclosing account existence.
  - `POST /auth/email-verification/resend` (Authenticated, throttled) — Resends verification email for signed-in unverified accounts.
  - `POST /auth/email-verification/confirm` (Public, throttled) — Atomically consumes a single-use SHA-256 hashed verification token (`401 INVALID_VERIFICATION_TOKEN` on invalid/replayed token).
  - `POST /customer/profile/phone/request-otp` & `POST /customer/profile/phone/verify` (`CUSTOMER`, throttled) — Sends/verifies E.164 OTP via `SmsService`; returns `503 SMS_DISABLED_BY_ADMIN` when the runtime switch is off and requires an enabled/configured gateway to deliver codes.
  - `GET /public/analytics/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&districtId=<uuid>` (`ADMIN`, MFA, `analytics.read`) — Returns Asia/Kolkata date-windowed persisted event totals, daily series, farm lifecycle breakdown, published farms by district, marketplace/ledger totals, intent-only labels, and `unavailableCapabilities` (`UNAVAILABLE_PLANNED`).
- **Payments, Offline Reconciliation, Refunds & Payouts (`PHASE 2`):**
  - `POST /customer/bookings/:id/razorpay/checkout` & `POST /customer/bookings/:id/razorpay/verify` (`CUSTOMER`) — Fetches checkout session and verifies HMAC signature + fetched Razorpay payment amount/currency/order before settling booking/pass.
  - `POST /public/webhooks/payments/:provider` (`Public`, raw body) — Signature-verified, idempotent webhook handler deduplicated on `(provider, eventId)`.
  - `POST /admin/finance/payments/:id/reconcile-offline` (`ADMIN`, MFA, `finance.payout`) — Manually settles an `OFFLINE` payment against exact amount/currency, receipt reference, and audit reason.
  - `POST /admin/finance/bookings/:id/refunds`, `POST /admin/finance/refunds/:id/process`, `POST /admin/finance/refunds/:id/sync` (`ADMIN`, MFA, `finance.refund`) — Supports partial refunds and gateway refund execution/polling without synthetic success (`FAILED` on error).
  - `PATCH /admin/finance/payouts/:id/status` (`ADMIN`, MFA, `finance.payout`) — Enforces `PENDING -> APPROVED -> PAID` (or `HELD`) transitions with required `settlementMethod` and `settlementReference`.
  - `POST /admin/users/:id/reset-password` (`ADMIN`, MFA, `user.manage`) — Dispatches single-use reset email, revokes active sessions, and omits `resetToken` from HTTP responses (`deliveryStatus: 'SENT'`).

## D-042 Approved Runtime, Arrival Payment & Phase 3 API additions
- `GET/PATCH /admin/settings/features` — Read/update SMS OTP, Pay on Arrival, active-reservation cap, and loyalty rate (Admin + MFA; `finance.read`/`commercial.manage` permissions; SMS cannot be enabled unless a configured gateway is ready; every update requires an audit `reason` and writes an audit record).

## D-043 Admin Finance Operations & Settings Split Endpoints
- **Authoritative Summary & Paginated Operations (`/admin/finance`):**
  - `GET /admin/finance/summary` (`ADMIN`, MFA, `finance.read`) — Returns full-ledger counts and paise totals across refunds, arrival commission receivables, payout-ready net partner balances, payments, and payout statuses (not sliced).
  - `GET /admin/finance/payments?page=&limit=&provider=&paymentStatus=&bookingStatus=&search=` (`ADMIN`, MFA, `finance.read`) — Paginated payment history filtering independently on `PaymentStatus` and `BookingStatus`.
  - `GET /admin/finance/refunds?page=&limit=&status=&search=` (`ADMIN`, MFA, `finance.read`) — Paginated refund queue with linked booking and payment status.
  - `GET /admin/finance/payouts?page=&limit=&status=&search=` (`ADMIN`, MFA, `finance.read`) — Paginated partner payout batches (`PENDING`, `APPROVED`, `HELD`, `FAILED`, `PAID`).
  - `GET /admin/finance/payout-ready-partners?page=&limit=&search=` (`ADMIN`, MFA, `finance.read`) — Partners with accrued unsettled earnings ready to batch into payouts.
  - `GET /admin/finance/commission-receivables?page=&limit=&status=&search=` (`ADMIN`, MFA, `finance.read`) — Paginated Pay-on-Arrival commission receivables (`OUTSTANDING` / `SETTLED`).
  - `POST /admin/finance/payments/:id/reconcile-offline` (`ADMIN`, MFA, `finance.payout`) — Supports settling `OFFLINE` payments on bookings in `PENDING_PAYMENT` or `ARRIVAL_RESERVED` against exact expected paise amount, receipt reference, and mandatory `reason`.
- **Settings, Audited Rules & Partner Commercial Overrides (`/admin/settings`):**
  - `PUT /admin/finance/commercial-config` (`ADMIN`, MFA, `commercial.manage`) — Updates default commission bps, platform fee paise, refund windows (`partialRefundNoticeHours <= fullRefundNoticeHours`), and partial refund bps; requires mandatory audit `reason` (`min 3` chars).
  - `GET /admin/finance/commercial-targets?page=&limit=&search=` (`ADMIN`, MFA, `finance.read`) — Searchable, paginated minimal partner target directory (`userId`, `displayName`, `email`, `roles`, `partnerType`, active override).
  - `GET /admin/finance/commercial-overrides?page=&limit=&search=` (`ADMIN`, MFA, `finance.read`) — Paginated active custom partner commercial overrides.
  - `PUT /admin/finance/partners/:userId/commercial-override` (`ADMIN`, MFA, `commercial.manage`) & `DELETE /admin/finance/partners/:userId/commercial-override` (`ADMIN`, MFA, `commercial.manage`) — Upserts or resets an eligible partner's custom commercial rate to platform defaults with mandatory audit `reason` while preserving historical per-booking commission/fee snapshots.
  - `POST /admin/finance/admins/:userId/permissions` (`ADMIN`, MFA, `role.manage`) — Grants/revokes `finance.read`, `finance.refund`, `finance.payout`, or `commercial.manage` on Admin accounts with mandatory audit `reason`.
- `POST /customer/bookings` with `provider: OFFLINE` — Creates `ARRIVAL_RESERVED` only when enabled, email-verified, and phone-verified when SMS OTP is enabled; no 15-minute expiry; two active reservations maximum by default; issues a QR reservation pass.
- `POST /ops/qr/collect-arrival/:bookingId` — Farm owner or district-scoped Staff/Admin records exact amount, Cash/Farm UPI, receipt reference and reason; staff/admin require MFA. Atomically captures the offline payment, confirms the booking, creates partner earning and outstanding commission receivable, and audits collection.
- `GET /admin/finance/commission-receivables` and `POST /admin/finance/commission-receivables/:id/settle` — Finance reviews and manually reconciles commission collected by the farm; settlement is reference-backed and audited.
- `POST /owner/farms/:farmId/slots/bulk` — Creates capacity-capped recurring slots over a maximum 90-day window; existing same-time slots are skipped.
- Customer group-program APIs support requests, quote acceptance, and conversion only after an exact-quote paid booking with sufficient guest count is confirmed. Owner endpoints permit owning Farmer/Franchise/Independent Partners to quote or decline.
- `GET/POST /customer/trips`, `POST /customer/trips/:id/stops`, `POST /customer/trips/:id/reorder`, `GET /customer/loyalty` — Customer-owned manual trip planning and read-only loyalty history. Visit points accrue idempotently on completion, with the approved default rate of zero.
- `GET /public/analytics/export.csv?category=overview|discovery|farms|marketplace` — Admin + MFA category report CSV; includes period/timezone/filter metadata, excludes private contact data, labels contact clicks as intent, and neutralizes spreadsheet formulas. `overview` preserves the combined export. Scheduled email reports remain disabled.

## D-044 Admin analytics, reports, audit and system health
- Admin portal pages are separated into `/admin/analytics`, `/admin/reports`, `/admin/audit`, and `/admin/health`; each is gated by Admin session, MFA, and `audit.read` at the API.
- Report categories use the same `GET /public/analytics/summary` source and selected date/district filters. Farm lifecycle data is a current snapshot; settled payouts are platform-wide because payout batches are not district-scoped.
- `GET /admin/audit-logs` accepts `from`, `to`, `action`, `targetType`, `targetId`, `cursor`, `direction`, and `limit` (plus legacy `page` fallback when `cursor` is omitted). Date filters include the complete selected Asia/Kolkata days; pagination ordering uses keyset `(timestamp DESC, id DESC)`.

## D-045 Keyset Cursor Pagination & Multi-Role QR Gate Scanner
- High-volume and searchable list endpoints (`GET /public/farms`, `GET /public/farms/:id/reviews`, `GET /ops/farms`, `GET /ops/tickets`, `GET /ops/dddp/requests`, `GET /ops/dddps`, `GET /admin/users`, `GET /admin/partners`, `GET /admin/reviews`, `GET /admin/bookings`, `GET /admin/audit-logs`, `GET /admin/finance/{payments,refunds,payouts,payout-ready,commercial-targets,commercial-overrides,commission-receivables}`, `GET /customer/bookings`, and owner farm bookings) accept `cursor`, `direction` (`next` | `prev`), and `limit`, returning `{ items, pagination: { limit, hasNext, hasPrevious, nextCursor, prevCursor, total } }`. Malformed/tampered cursors return `400 INVALID_CURSOR`.
- `POST /gate/qr/verify` inspects the booking, latest payment, and arrival balance, returning `requiresArrivalPayment`, `nextAction` (`COLLECT_ARRIVAL_AND_CHECK_IN` | `CHECK_IN` | `CHECK_OUT` | `NONE`), and `totalPayablePaise`; `POST /gate/qr/check-in` returns `409 ARRIVAL_PAYMENT_REQUIRED` if an `ARRIVAL_RESERVED` booking has not been collected first.
- Native `/qr` portal routes (`/admin/qr`, `/staff/qr`, `/farmer/qr`, `/franchise/qr`, `/partner/qr`, preserving `/*/check-in` aliases and excluding `DDDP`) support camera (`jsQR`), QR image upload, and manual/quick-paste QR payload entry with inline Pay on Arrival gate settlement.

## D-046 Booking-Picker Gate Fallback, Separate Admin Reviews & Booking Details Modal
- `GET /ops/qr/bookings` lists cursor-paginated gate-eligible bookings (`ARRIVAL_RESERVED`, `CONFIRMED`, `CHECKED_IN`) scoped to the caller (`ADMIN` all with MFA, `STAFF` assigned districts with MFA, owners own farms; omits `qrPass.signature` and non-admin customer contact info) with `scope=today|active`, `search`, and `farmId`.
- `GET /ops/qr/bookings/:bookingId` returns role-scoped complete booking details (schedule, breakdown, payment, QR pass, refunds, review) plus computed `gate` status (`requiresArrivalPayment`, `nextAction`, `valid`, `isTodayMatch`); `POST /ops/qr/bookings/:bookingId/{verify,check-in,check-out}` share exact validation/audit transitions with the QR endpoints for authenticated operators when camera scanning is unavailable.
- Admin bookings (`/admin/bookings`) and verified guest review moderation (`/admin/reviews`) are separate routes in `OpsShell`, and all booking lists (`/admin/bookings`, `/staff/bookings`, and `OwnerBookingManager`) provide an Eye/`View` trigger opening `BookingDetailModal`.

## D-047 Farmer Portal Architecture, Security & Experiences/Slots/Bookings Upgrades
- `POST /auth/change-password` (`@Authenticated()`, rate-limited) verifies `currentPassword`, hashes `newPassword` with Argon2id, revokes all *other* active `Session` rows in a transaction, and audits `PASSWORD_CHANGED`; `POST /auth/logout-all` revokes all active `Session` rows across devices and audits `ALL_SESSIONS_REVOKED`.
- `GET /owner/bookings` returns cursor-paginated bookings across all farms owned by the caller (`farmId`, `status`, `search`, `fromDate`, `toDate` filters, validating `toDate >= fromDate`, strict `farmerUserId` isolation, no customer email/phone); `GET /owner/farms/:farmId/bookings` also supports `search`, `fromDate`, and `toDate`.
- `GET /owner/bookings/summary` returns owner-scoped visit readiness counts (`todayDate` in `Asia/Kolkata`, `todayVisitsCount`, `upcomingVisitsCount`, `checkedInNowCount`, `completedVisitsCount`, `arrivalDueCount`, `arrivalDuePaise`) and `nextVisits` (next 5 actionable visits from today onwards, omitting customer email/phone).
- `GET /owner/farms/:farmId/slots` enriches slots with `activeBookingCount`, `dateReservedByOtherExperience`, and `dateReservedBookingCode` to surface whole-farm date exclusivity cleanly alongside `OPEN`/`PAUSED`/`CANCELLED` lifecycle actions.
- `POST /farmer/farms/:id/revisions/:revisionId/respond` (`FARMER`, `farm.update.own`) lets the farm owner `ACCEPT` or `DECLINE` a DDDP coordinator's edit recommendation (direct application on `DRAFT`/`CORRECTION_REQUESTED`, or forwarded as an owner-approved `PENDING` revision on submitted/published listings; Admin cannot bypass owner consent).
- `GET /admin/revisions` (`ADMIN`, `farm.review`) returns cursor-paginated `FarmRevision` rows (`status`, `districtId`, `search` filters) with farm snapshot fields and `awaitingFarmerApproval` status for the `/admin/revisions` workspace.

## D-048 Partner & Franchise Portal Parity & Public Brand Card
- `GET /{partner,franchise}/bookings` returns cursor-paginated bookings strictly scoped to `farmerUserId` and the matching `partnerType`.
- `PUT /{partner,franchise}/farms/:id/{activities,facilities,food-items}` updates offerings on `DRAFT` / `CORRECTION_REQUESTED` partner farms (returning `409` on `PUBLISHED` farms).
- `POST /{partner,franchise}/farms/:id/{pause,resume,clone-draft}` reuses shared lifecycle transitions (`pausedByUserId`, resetting `publicContactConsent` to `false` on rejected clones).
- `GET /public/farms/:slug` returns `partnerProfile` (`businessBrandName`, `description`, `websiteUrl`) for `INDEPENDENT` farms while keeping `contactEmail` and `contactPhone` private.

## D-049 Owner-Managed Farm Stay Capacity & Slot Guest Limits
- Removed Admin Visitor Capacity Approval enforcement (`POST /admin/farms/:id/capacity` and `POST /farmer/farms/:id/capacity-request`); published farms create availability slots directly with their own `totalCapacity`, and `POST /customer/bookings` validates `guestCount` between `experience.minGuests` and `slot.totalCapacity` (`remainingSeats`).

## D-051 Revenue Ledger, Payout Profiles, Host Payout Requests & Admin Inspection
- `GET/PUT /owner/payout-profile` (`FARMER`, `FRANCHISE_PARTNER`, `INDEPENDENT_PARTNER`) — Gets or updates private Bank Transfer (`accountNumber`, `ifscCode`, `bankName`) and/or `UPI` (`upiId`) + optional `panNumber` in `user_payout_profiles`; audit logs store masked summaries only.
- `GET /owner/finance/revenue` (`FARMER`, `FRANCHISE_PARTNER`, `INDEPENDENT_PARTNER`) — Accepts `farmId`, `partnerType`, `fromDate`, `toDate`, `cursor`, `direction`, `limit`; returns wallet balances (`availableForPayoutPaise` from `COMPLETED` online visits, `pendingVisitHoldPaise`, `outstandingCommissionReceivablePaise`, `lifetimePaidPaise`), timeframe totals, cursor-paginated bookings ledger (`payoutUnlockState`), and payout history.
- `POST /owner/payouts/request` (`FARMER`, `FRANCHISE_PARTNER`, `INDEPENDENT_PARTNER`) — Advisory-locked single open batch claim of all unlocked `PartnerEarning` rows requiring a saved payout profile (`400 PAYOUT_DETAILS_REQUIRED`).
- `GET /admin/finance/partners/:userId/details` (`ADMIN`, MFA, `finance.read`) — Returns full recipient finance ledger, full bank/UPI/PAN profile for verified settlement, active commercial terms, and `OUTSTANDING` Pay-on-Arrival receivables; `PATCH /admin/finance/payouts/:id/status` supports `UPI` transfers, manual `deductionPaise`, atomic `offsetReceivableIds` settlement on `PAID`, and `PartnerEarning` release on `FAILED`.

## D-052 Admin Platform Revenue & Earnings Dashboard
- `GET /admin/finance/platform-revenue` (`ADMIN`, MFA, `finance.read`) — Aggregates bookings received, guest payments collected, realized platform profit (`onlineCommissionPaise + onlineServiceFeePaise + poaSettledCommissionPaise`, net of refunds and excluding withheld Tax/TDS), pending POA receivables, host payout escrow status, daily series, host breakdown, and cursor-paginated booking ledger filtered by `dateField` (`BOOKED_AT` in IST or `VISIT_DATE`), `fromDate`, `toDate`, `districtId`, `partnerType`, `provider`, `status`, and `search`.
- `GET /admin/finance/platform-revenue/export.csv` (`ADMIN`, MFA, `finance.read`) — Exports formula-neutralized (`escapeAnalyticsCsvCell`), PII-free CSV revenue breakdown matching the active filters.

The D-042 customer and owner experiences are available in the website/mobile customer workspace and the Farmer, Franchise Partner, and Independent Network Partner booking portal. The UI calls the existing owner bulk-slot and group-request endpoints; role authorization remains enforced by the API. PostgreSQL integration coverage checks ownership, concurrent reservation limits, trip stop ordering, completed-visit loyalty accrual, and the exact no-show deadline.
