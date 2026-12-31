# PHASE 09 — Multi-Farm Trips & Group Programs: Pre-Implementation Business Logic Audit

**Date:** 2026-12-18  
**Mode:** Strictly Read-Only Audit (no source, schema, migration, or dependency changes).

---

## 1. Executive Summary

- **Curated / Organized Multi-Farm Trips:** **MISSING.** The repository does **not** have an organized multi-farm trip business workflow (no Admin/Franchise/Partner trip creation, proposal, approval, farm invitation/confirmation, coordinator assignment, trip-level pricing/booking, or trip execution/completion). What exists (`CustomerTrip` + `CustomerTripStop` in `Phase3Service`) is strictly a **customer-owned personal planning list** ("Planning only; adding a farm does not reserve a visit slot").
- **Group Programs:** **PARTIAL (Enquiry / Quote / Manual-Link Workflow Only).** `GroupProgramRequest` supports customer enquiry submission, single-farm host quote/decline (`OwnerBookingManager.tsx`), customer quote acceptance, and linking a separate paid `Booking` (`CONVERTED`). It lacks Admin/Staff oversight, direct quoted-price checkout, coordinator assignment, and completion tracking.
- **Mobile App (`@ttps/mobile`):** Currently exposes basic Phase 3 Trips, Group Requests, and Loyalty inside the pre-Phase 02 `LegacyAppContext.tsx` (`Trips` tab), which is not yet migrated to the Vayal design system or connected to Phase 05–08 booking/payment/QR screens.

---

## 2. Actual Existing Architecture

- **Monorepo:** `ttps-monorepo` (`pnpm@11.9.0`, `turbo@2.11.14`):
  - `packages/shared` (`@ttps/shared`): Zod contracts (`phase2.ts`, `roles.ts`, `public.ts`, `auth.ts`, `locales.ts`).
  - `apps/api` (`@ttps/api`): NestJS 12 + Prisma 7 + PostgreSQL/PostGIS + Redis (`Phase3Service`, `CustomerPhase3Controller`, `OwnerGroupProgramsController`, `BookingsService`).
  - `apps/portal` (`@ttps/portal`): Next.js 16 operations portal (`/admin`, `/staff`, `/farmer`, `/dddp`, `/franchise`, `/partner`).
  - `apps/web` (`@ttps/web`): Next.js 16 customer website (`CustomerPhase3Workspace.tsx`).
  - `apps/mobile` (`@ttps/mobile`): Expo 58 / React Native 0.89 Android-only customer app (Phases 01–08 complete; `Trips` tab still mounts `LegacyAppContext`).

---

## 3. Verified Role and Permission Matrix

Verified in `apps/api/prisma/schema.prisma`, `packages/shared/src/roles.ts`, and `apps/api/prisma/seed.ts`:

| Role | DB `RoleCode` | Auth / Portal | Scope & Trip / Group Capabilities |
| :--- | :--- | :--- | :--- |
| **TTPS Admin** | `ADMIN` | JWT + `@RequireMfa()` (`/admin`) | All 24 permissions (`seed.ts:64`). **Zero** trip organization or group program endpoints. |
| **Staff / Operations** | `STAFF` | JWT + `@RequireMfa()` (`/staff`) | District-scoped (`StaffDistrictScope`) farm review/moderation + delegated permissions. **Zero** trip or group program endpoints. |
| **Farmer / Farm Owner** | `FARMER` | JWT (`/farmer`) | Owns farms (`farm.farmerUserId === userId`). Can `GET/POST` group requests on own farms via `OwnerGroupProgramsController` & `OwnerBookingManager.tsx`. **Zero** trip participation/confirmation workflows. |
| **Franchise Partner** | `FRANCHISE_PARTNER` | JWT (`/franchise`) | Same `OwnerGroupProgramsController` access on **own** farms only (`farm.farmerUserId`). Cannot access other farms in a region or organize multi-farm trips. |
| **Independent Network Partner** | `INDEPENDENT_PARTNER` | JWT (`/partner`) | Same `OwnerGroupProgramsController` access on **own** farms only (`farm.farmerUserId`). Cannot propose or organize multi-farm trips. |
| **Customer** | `CUSTOMER` | JWT (`@ttps/web`, `@ttps/mobile`) | Can create personal `CustomerTrip`s, submit `GroupProgramRequest`s, accept quotes, and link paid bookings (`CustomerPhase3Controller`). |
| **Trip Coordinator** | **Does not exist** | None | Not in `RoleCode` enum, `seed.ts`, or any controller/portal. |

---

## 4. Trip Organization Capabilities

- **TTPS Admin / Operations:** **MISSING.** No endpoints or portal pages exist to create curated trips, define trip itineraries, select participating farms, assign coordinators, approve partner trips, or publish/suspend/cancel trips.
- **Franchise Partner:** **MISSING.** No regional trip proposal, cross-farm selection, or trip coordination permissions/APIs exist.
- **Farmer / Farm Owner:** **MISSING.** No trip invitations, acceptance/rejection, readiness confirmation, or trip milestone endpoints exist.
- **Independent Network Partner:** **MISSING.** No trip proposal or cross-farm coordination exists.
- **Staff / Operations:** **MISSING.** No trip attendance, trip check-in coordination, or trip incident endpoints exist (`/staff/qr` handles individual farm `Booking` passes only).

---

## 5. Multi-Farm Itinerary Capabilities

- **What Exists:** `CustomerTrip` (`id`, `customerUserId`, `title`, `startDate`, `endDate`, `notes`, `status: CustomerTripStatus`, `shareSlug`) and `CustomerTripStop` (`tripId`, `farmId`, `sortOrder`, `plannedDate`, `experienceId`, `bookingId`) in `schema.prisma:1242-1280`.
  - Endpoints (`phase3.controller.ts:30-37`): `POST /customer/trips`, `GET /customer/trips`, `POST /customer/trips/:id/stops` (advisory lock `trip:${tripId}`), `POST /customer/trips/:id/reorder`.
- **What Is Missing:**
  - `CustomerTripStop.bookingId` exists in Prisma, but **no endpoint exists to link a `Booking` to a `CustomerTripStop` or remove a stop**.
  - No per-farm invitation/confirmation, no travel-interval/geo validation, no shared capacity or itinerary-level booking, and no curated trip lifecycle (`DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED → PUBLISHED → BOOKING_OPEN → BOOKING_CLOSED → IN_PROGRESS → COMPLETED`).

---

## 6. Group Program Capabilities

- **Classification:** Implemented as an **enquiry / quote / manual-link workflow only** (`GroupProgramRequest` in `schema.prisma:1217-1240`, `Phase3Service:16-69`, `OwnerBookingManager.tsx:173,310`, `CustomerPhase3Workspace.tsx`).
- **Distinction (Request vs. Confirmed Booking):**
  - `GroupProgramRequest` (`REQUESTED → QUOTED → ACCEPTED → CONVERTED` or `DECLINED`) does **not** reserve slots or hold inventory.
  - A confirmed group booking only occurs when the customer separately books a regular `Booking` (with `CAPTURED` payment) and links it via `POST /customer/group-program-requests/:id/bookings/:bookingId`.
- **Gaps:**
  - `linkGroupBooking` (`phase3.service.ts:63`) requires `booking.totalPayablePaise === request.quotedTotalPaise` when quoted, yet there is **no custom-quote checkout endpoint**—regular bookings always compute `pricePerPersonPaise * guestCount + platformFeePaise`, which fails if a host quotes a custom group discount or lump sum.
  - No Admin/Staff approval, no group coordinator assignment, no group-specific cancellation/refund handling, and no `COMPLETED` status transition.

---

## 7. Customer Mobile App Coverage (`apps/mobile`)

- `AppNavigator.tsx` currently routes the `Trips` tab to `LegacyAppContext.renderSection('plans', ...)`.
- `LegacyAppContext.tsx:491-525` has basic unstyled forms for `POST /customer/trips`, `stops`, `reorder`, `group-program-requests`, `accept`, `bookings/:bookingId`, and `GET /customer/loyalty`—not integrated with Phase 02 Vayal UI components, Phase 05–08 booking/payment/QR screens, or `AuthContext` token refresh (`mobileCustomerRequest` without manual token).
- No curated multi-farm trip discovery, trip detail, trip booking, or trip checkout screens exist.

---

## 8. Portal Coverage (`apps/portal`)

- **Admin (`/admin`), Staff (`/staff`), DDDP (`/dddp`):** **MISSING** for both Multi-Farm Trips and Group Programs.
- **Farmer (`/farmer`), Franchise (`/franchise`), Independent Partner (`/partner`):**
  - **Group Programs:** **Implemented & Functional** in `OwnerBookingManager.tsx` (view requests per owned farm, enter quote `₹` + host notes, send quote or decline).
  - **Multi-Farm Trips:** **MISSING** across all portals.

---

## 9. Database and API Evidence

- **Prisma Models (`apps/api/prisma/schema.prisma`):** `GroupProgramRequest` (1217), `CustomerTrip` (1242), `CustomerTripStop` (1261), `LoyaltyAccount` (1282), `LoyaltyLedger` (1297).
- **API Controllers & Services:** `apps/api/src/marketplace/phase3.controller.ts` (`CustomerPhase3Controller`, `OwnerGroupProgramsController`), `apps/api/src/marketplace/phase3.service.ts`.
- **Shared Schemas (`packages/shared/src/phase2.ts`):** `createGroupProgramRequestSchema` (207), `respondGroupProgramRequestSchema` (218), `createCustomerTripSchema` (226), `addCustomerTripStopSchema`, `reorderCustomerTripStopsSchema`.

---

## 10. Security and Consistency Findings

1. **Custom Quote vs. Standard Booking Price Mismatch (`phase3.service.ts:63`):** Requiring `booking.totalPayablePaise === request.quotedTotalPaise` blocks linking a discounted group quote unless a dedicated quoted-booking checkout path exists.
2. **Owner-Only Group Scoping (`phase3.service.ts:28-40`):** Properly enforces `farm.farmerUserId === actor.userId` (or `ADMIN`), preventing cross-partner access.
3. **No Cross-Farm Coordinator Guard:** If Franchise/Staff trip organization is added later, new district/region scope checks and farm-owner consent checks will be required so partners cannot publish unconfirmed farms.
4. **Missing Stop Deletion / Booking Link (`phase3.service.ts:71-102`):** `CustomerTripStop` cannot unlink/remove stops or link bookings via API despite schema columns existing.

---

## 11. Complete Business Logic Matrix

| Business capability | Database | Backend | Portal | Mobile | Authorization | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Trip creation | Customer-only (`CustomerTrip`) | Customer-only (`POST /customer/trips`) | MISSING | Legacy UI (`LegacyAppContext`) | `CUSTOMER` only | **PARTIAL** |
| Trip proposal | MISSING | MISSING | MISSING | NOT_APPLICABLE | MISSING | **MISSING** |
| Trip approval | MISSING | MISSING | MISSING | NOT_APPLICABLE | MISSING | **MISSING** |
| Farm participation | Customer stop only | Customer add-stop only | MISSING | Legacy UI | `CUSTOMER` only | **MISSING** |
| Farm confirmation | MISSING | MISSING | MISSING | NOT_APPLICABLE | MISSING | **MISSING** |
| Itinerary management | `CustomerTripStop` | `addTripStop`, `reorderTripStops` | MISSING | Legacy UI (no remove/edit) | `CUSTOMER` only | **PARTIAL** |
| Coordinator assignment | MISSING | MISSING | MISSING | NOT_APPLICABLE | MISSING | **MISSING** |
| Trip publication | MISSING (`shareSlug` unused) | MISSING | MISSING | MISSING | MISSING | **MISSING** |
| Customer booking | Individual `Booking` only | Individual `createBooking` only | Individual only | Individual only | `CUSTOMER` | **MISSING** (for curated trips) |
| Group program request | `GroupProgramRequest` | `createGroupRequest`, `listCustomerGroupRequests` | Owner list | Legacy UI | `CUSTOMER` + `PUBLISHED`/`LIVE`/`groupVisitSuitable` | **COMPLETE** |
| Group approval | `GroupProgramStatus` | `respondGroupRequest`, `acceptGroupQuote` | `OwnerBookingManager.tsx` (`QUOTE`/`DECLINE`) | Legacy UI (`accept`) | Owner (`farmerUserId`) / `ADMIN` / `CUSTOMER` | **PARTIAL** (no Admin oversight) |
| Group booking | `convertedBookingId` | `linkGroupBooking` (manual link only) | Via normal bookings | Legacy UI (manual link) | `CUSTOMER` + `CAPTURED` payment | **PARTIAL** (no quote-price checkout) |
| Trip execution | MISSING | MISSING | MISSING | MISSING | MISSING | **MISSING** |
| Cancellation | Individual `Booking` only | Individual `cancelBooking` | Individual only | Individual only | `CUSTOMER` / Owner / `ADMIN` | **PARTIAL** (no trip/group cascade) |
| Refund | Individual `Refund` only | Individual `processRefund` | Admin Finance | Individual `RefundDetailsScreen` | `ADMIN` (`finance.refund`) | **PARTIAL** (no trip/group cascade) |
| Trip completion | MISSING | MISSING | MISSING | MISSING | MISSING | **MISSING** |

---

## 12. Missing Functionality Summary

1. Entire **Curated Multi-Farm Trip** domain (models, lifecycle states, Admin/Franchise/Farmer/Staff workflows, trip-level booking/checkout, and execution/completion).
2. **Group Program** quote-to-checkout bridge (paying an accepted `quotedTotalPaise` directly) and Admin/Staff group oversight.
3. **Personal Trip** stop removal, date/booking linking, and Vayal UI migration on `@ttps/mobile`.

---

## 13. Business Decisions Requiring Owner Approval (Pending)

1. **Trip Organization Model:**
   - **Model A (Centralized):** TTPS Admin/Staff organize all curated trips. Supported cleanly by adding `CuratedTrip` models + `/admin`/`/staff` endpoints; lowest risk of unauthorized farm inclusion.
   - **Model B (Regional):** Franchise Partners organize trips in assigned districts with TTPS Admin approval. Requires adding district-scope to `FRANCHISE_PARTNER` (`PartnerProfile` / `DistrictScope`), proposal/approval states, and mandatory farm-owner confirmation.
   - **Model C (Hybrid):** Both TTPS Ops and authorized Franchise Partners organize trips with central Admin approval. Requires all Model B controls plus role-based creator attribution.
   - *(Owner decision required; no model selected by this audit.)*
2. **Group Quote Checkout Policy:** Should an accepted `GroupProgramRequest` (`quotedTotalPaise`) generate a custom-priced `Booking` directly, or remain tied to standard per-person slot pricing?
3. **Phase 09 Mobile Scope:** Should Phase 09 implement **Personal Trip Planner + Group Program Requests + Loyalty** (matching existing backend APIs) in `@ttps/mobile`, OR wait for a new backend **Curated Multi-Farm Trips** module first?

---

## 14. Recommended Phase 09 Scope (Based on Actual Verified Gaps)

- **Option 1 (Mobile-Only, Zero Backend Scope Creep — Recommended if Curated Trips are deferred):**
  - Replace `LegacyAppContext` `Trips` tab with Vayal-styled **TripsScreen** (personal `CustomerTrip` planner), **GroupProgramsScreen** (request, view quote, accept, link confirmed booking), and **LoyaltyScreen** (`GET /customer/loyalty` balance & ledger) using `AuthContext` + Phase 02 UI components, plus optional small API additions (`DELETE /customer/trips/:id/stops/:stopId`).
- **Option 2 (Full Curated Trips + Group Checkout):**
  - Requires new Prisma models (`CuratedTrip`, `CuratedTripStop`, `TripParticipation`), Admin/Franchise/Farmer/Staff portal screens, and trip booking/refund cascade **before** mobile screens can be built.

---

## 15. Prioritized Plan (Pending Owner Approval)

1. Obtain Owner Decision on **Organization Model (A/B/C)** and **Phase 09 Scope (Option 1 vs Option 2)**.
2. If Option 1: Build Vayal `TripsScreen`, `GroupProgramsScreen`, and `LoyaltyScreen` in `@ttps/mobile` and retire `LegacyAppContext.tsx`.
3. If Option 2: Design & migrate curated trip schema/RBAC -> build backend APIs & tests -> build Portal workflows -> build `@ttps/mobile` discovery/booking screens.

---

## 16. Risks and Dependencies

- Building curated multi-farm trip UI in `@ttps/mobile` before backend models/endpoints exist would require fake/mock data (forbidden).
- `GroupProgramRequest` quote linking (`totalPayablePaise === quotedTotalPaise`) will reject discounted quotes in production unless a dedicated quote-checkout flow is approved and built.
