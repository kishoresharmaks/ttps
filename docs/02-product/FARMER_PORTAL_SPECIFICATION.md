# Farmer Website Portal Specification

**Platform:** Website portal.

## Purpose
Allow a farmer to register, manage their account and farms, submit farm information for TTPS verification, and track application status.

## Account and onboarding
- Register and accept applicable terms.
- View TTPS master app/product introduction.
- Review subscription information where approved.
- Add first farm and access dashboard.
- One mobile number per farmer account (per product rule).
- One farmer may manage multiple farms.
- Keep email private; do not publish it in public farm details.
- Provide secure session/logout and account recovery according to approved authentication design.

## Dashboard/navigation
- Account and farm summary.
- My Farms.
- Add Farm.
- Farm Profile.
- Farm Photos.
- Farm Activities.
- Farm Facilities.
- Food Menu.
- Application Status.
- DDDP Request & Status.
- Subscription information.
- Master App introduction/future services.
- Explore Farms as Visitor.
- Profile and Logout.

## Farm information
Capture only fields approved in the current form specification. The master product document includes:
- Farm name, story and description.
- Farmer's relationship to the farm.
- Address, village/area, city, taluk, district and pincode.
- Map location/coordinates.
- Total farm area in acres.
- Well, pump-set and fencing information.
- Parking and vehicle capacity.
- Dining area and size.
- Bathroom, toilet and resting-room availability/counts.
- Road access and car/van/bus access.
- Group-visit suitability and farmer-suggested capacity.
- Activities and facilities.
- Food availability/type/menu.
- High-level farm-stay availability.
- Multiple photos and cover photo.

## Submission lifecycle
Farmer enters information → previews → submits for verification → sees status → responds to correction request if any → Admin-authorized decision → eligible listing may be activated.

Farmer cannot self-approve, self-verify or independently publish a farm as verified.

## Capacity rule
Farmer-suggested capacity is not the approved maximum. Admin approval is required. Phase 1 capacity is informational and is not real-time availability.

## DDDP support
Farmer may request DDDP support after submitting a farm application. Farmer requests; authorized Staff/Admin performs actual assignment/reassignment.

## Offers and future capabilities
Offers may be managed when that capability is activated. Do not expose booking, live availability, payment, refund or payout functionality as Phase 1 functionality.

## Acceptance checks
- A farmer can manage only authorized farms.
- Multiple farms under one farmer are supported without leaking access across owners.
- Submitted applications have clear statuses and correction feedback.
- Public listing requires approval.
- Sensitive fields remain private.
- All changes are validated server-side and audited where appropriate.

## Implemented F-201 status
- **API (`apps/api/src/farmer`):** `POST /farmer/register` (terms acceptance required; duplicate email/phone refused with `409`), `GET /farmer/profile`, and `PATCH /farmer/profile` (server-side validation, duplicate email/phone refusal, audit logging).
- **Portal (`apps/portal`):** Bilingual (`en` / `ta`) routes `/farmer`, `/farmer/register`, `/farmer/login`, and `/farmer/profile`.

## Implemented F-202 status
- **API (`apps/api/src/farmer`):** `GET/POST /farmer/farms`, `GET/PATCH /farmer/farms/:id`, and `PUT /farmer/farms/:id/activities`, `/facilities`, `/food-items` with strict server-side ownership enforcement (`403`), eligible district validation (`ONBOARDING`/`LIVE`), separate `suggestedCapacity` vs `approvedCapacity`, D-013 public contact consent tracking, and pending `FarmRevision` creation for `PUBLISHED` farms.
- **Portal (`apps/portal`):** Bilingual `My Farms` dashboard section (`/farmer`), `/farmer/farms/new`, and `/farmer/farms/[id]`.

## Implemented F-203 status
- **API (`apps/api/src/media`, `apps/api/src/farmer`):** `MediaStorage` abstraction (`LocalMediaStorage` + `S3MediaStorage`), server-side JPEG/PNG/WebP magic-byte & `<= 5 MiB` size validation, and `POST/PATCH/DELETE /farmer/farms/:farmId/media` endpoints with strict ownership & audit logging.
- **Portal (`apps/portal`):** Farm Photos upload, cover selection, moderation status display, and removal on `/farmer/farms/[id]`.

## Implemented F-204 status
- **Shared & API (`packages/shared/src/farm-lifecycle.ts`, `apps/api/src/farmer/farmer-lifecycle.service.ts`):** `GET /farmer/farms/:id/preview`, `POST /farmer/farms/:id/submit`, `GET /farmer/farms/:id/status`, `POST /farmer/farms/:id/pause`, `POST /farmer/farms/:id/resume`, and `POST /farmer/farms/:id/resubmit-draft` enforcing `FARM_LIFECYCLE.md` rules server-side.
- **Portal (`apps/portal`):** `/farmer/farms/[id]/preview` readiness checklist & submission flow, plus status history, pause/resume, and rejected-draft cloning on `/farmer/farms/[id]`.

## Implemented Portal UX & Support Parity (`D-034`)
- Dedicated `/farmer/check-in` and inline Guest Gate Check-In inside `OwnerBookingManager.tsx` (sharing `GatePassCheckInCard.tsx` with `/staff/qr`) so farmers remain cleanly inside `FarmerShell`.
- Dedicated `/farmer/support` (Appeals & Help Desk) wired to `POST /governance/tickets` (`MODERATION_APPEAL`, `LISTING_QUALITY`, `SAFETY_INCIDENT`) and `GET /governance/tickets/mine`, plus direct appeal links on `REJECTED`/`SUSPENDED` farms.
- Live 1-click activity & facility preset chips on `/farmer/farms/[id]` fed by `GET /public/catalogues`, expanded section jump navigation, and "View Public Website" visitor link on `/farmer`.

## Phase 3 owner booking operations (D-042)
- Farmer, Franchise Partner and Independent Network Partner farm booking screens use `OwnerBookingManager` to generate recurring slots by date window, selected weekdays, experience, time and capacity through the server-validated bulk-slot endpoint.
- The same owner-scoped screen lists group-program requests and allows the owning farm to quote or decline them. Authorization and request/quote validation remain server-side.
