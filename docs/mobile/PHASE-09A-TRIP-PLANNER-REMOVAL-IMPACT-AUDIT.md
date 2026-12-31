# PHASE 09A — Trip Planner Removal Impact Audit (READ-ONLY)

**Date:** 2026-12-18  
**Workspace Root:** `d:\cllient\ttps\project` (`ttps-monorepo`, `pnpm@11.9.0`, `turbo@2.11.14`)  
**Mode:** Strictly Read-Only Audit (zero files modified, deleted, or migrated).

---

## 1. Executive Summary

- **Web Portals (`apps/portal`):** **Zero** Trip Planner pages, routes, navigation links, permissions, or components exist across Admin, Staff, Farmer, Franchise Partner, Independent Partner, or DDDP portals. Only **Group Program** host management exists in `OwnerBookingManager.tsx` (which must be **retained**).
- **Mobile App (`apps/mobile`):** The `Trips` tab (`AppNavigator.tsx:182`) currently mounts `LegacyAppContext.renderSection('plans', ...)`, which mixes Trip Planner state (`myTrips`, `newTripTitle`, `activeTripId`, `tripFarmId`) with Group Program Requests and Loyalty Points. Removing the `Trips` tab and trip state will **not** affect Discover, Explore, FarmDetails, Auth, Bookings, Razorpay, QR Passes, Cancellations, Refunds, or Reviews, provided Group Programs and Loyalty are extracted into a dedicated Vayal screen.
- **Customer Web (`apps/web`):** `CustomerPhase3Workspace.tsx` (`/[locale]/my-experiences`) mixes the Trip Planner section (`#trip-planner-title`) with Group Program Requests (`#group-visit-title`) and Loyalty (`#loyalty-title`). Only the Trip Planner section and its state/handlers are safe to remove.
- **Backend & Database (`apps/api`, `packages/shared`, `prisma/schema.prisma`):** Trip Planner is cleanly isolated to `CustomerTrip`, `CustomerTripStop`, `CustomerTripStatus`, 4 endpoints in `CustomerPhase3Controller`, 4 methods in `Phase3Service`, and 3 Zod schemas in `packages/shared/src/phase2.ts`. None of these are used by Group Programs or Loyalty.

---

## 2. Exact Inventory of Trip Planner Functionality

1. **Database (`apps/api/prisma/schema.prisma`):**
   - `enum CustomerTripStatus` (line 142)
   - `model CustomerTrip` (`@@map("customer_trips")`, lines 1242–1259)
   - `model CustomerTripStop` (`@@map("customer_trip_stops")`, lines 1261–1280)
   - Inverse relation arrays on shared models: `User.customerTrips` (311), `Farm.tripStops` (529), `Experience.tripStops` (927), `Booking.tripStops` (1005).
2. **Shared Contracts (`packages/shared/src/phase2.ts`):**
   - `createCustomerTripSchema` (226), `addCustomerTripStopSchema` (235), `reorderCustomerTripStopsSchema` (241), and inferred types (787–788).
3. **Backend API (`apps/api/src/marketplace/`):**
   - `CustomerPhase3Controller` (`phase3.controller.ts:30–37`): `POST /customer/trips`, `GET /customer/trips`, `POST /customer/trips/:id/stops`, `POST /customer/trips/:id/reorder`.
   - `Phase3Service` (`phase3.service.ts:71–102`): `createTrip`, `listTrips`, `addTripStop`, `reorderTripStops`.
   - Integration tests: `marketplace.integration.spec.ts:84, 1133–1160`.
4. **Customer Web (`apps/web/src/components/CustomerPhase3Workspace.tsx`):**
   - `trips` state, `createTrip`, `addStop`, `reorderTrip`, and `<section aria-labelledby="trip-planner-title">` (lines 42, 92–119, 128–138).
5. **Customer Mobile (`apps/mobile/src/`):**
   - `MainTabParamList.Trips` (`navigation.types.ts:7`), `Tab.Screen name="Trips"` (`AppNavigator.tsx:182–200`), and trip state/UI inside `LegacyAppContext.tsx` (`myTrips`, `newTripTitle`, `activeTripId`, `tripFarmId`, `createMobileTrip`, `addMobileTripFarm`, lines 106–130, 244–302, 491–501).

---

## 3. Portal-by-Portal Findings (`apps/portal`)

| Portal | Trip Planner UI/Routes | Group Programs / Loyalty | Notes |
| :--- | :--- | :--- | :--- |
| **Admin (`/admin`)** | None | None | No trip or coordinator permissions in `seed.ts` |
| **Staff (`/staff`)** | None | None | `/staff/qr` handles single-booking gate passes only |
| **Farmer (`/farmer`)** | None | `OwnerBookingManager.tsx` (`groupRequests`) | Group quote/decline must be **retained** |
| **Franchise (`/franchise`)** | None | `OwnerBookingManager.tsx` (`groupRequests`) | Group quote/decline must be **retained** |
| **Independent (`/partner`)** | None | `OwnerBookingManager.tsx` (`groupRequests`) | Group quote/decline must be **retained** |
| **DDDP (`/dddp`)** | None | None | District farm readiness only |

---

## 4. Mobile App Findings (`apps/mobile`)

- `DiscoverScreen`, `ExploreScreen`, `FarmDetailsScreen`, `AuthFlowScreen`, `BookingFlowScreen`, `BookingHoldScreen`, `BookingPassScreen`, `BookingCancellationScreen`, `RefundDetailsScreen`, `BookingReviewScreen`, and `MyBookingsScreen` have **zero** dependencies on Trips.
- `LegacyAppContext.tsx` is still mounted **only** to serve `Trips` (`renderSection('plans', ...)`), which bundles `myTrips` alongside `myGroupRequests` and `loyaltyPoints`.
- **Safe Removal Path:** Remove `Trips` from `MainTabParamList` and `AppNavigator.tsx`, replace `LegacyAppContext` usage with a dedicated Vayal **Group Programs & Loyalty** screen (or tab under `Profile` / `Group & Points`) in Phase 09B.

---

## 5. Group Programs & Loyalty Protection Findings (MUST REMAIN INTACT)

- **Group Programs (`GroupProgramRequest`, `Phase3Service:16–69`, `CustomerPhase3Controller:21–28`, `OwnerGroupProgramsController:42–52`, `OwnerBookingManager.tsx:173,310`, `CustomerPhase3Workspace.tsx:140–157`):**
  - Customer submission (`POST /customer/group-program-requests`), owner quote/decline (`POST /owner/farms/group-program-requests/:id/respond`), customer accept (`POST .../accept`), and paid booking link (`POST .../bookings/:bookingId`) are completely independent of `CustomerTrip`.
  - **Existing Gaps to Note (not caused by Trips):** No custom-price checkout for discounted `quotedTotalPaise`, no Admin/Staff group oversight, and no group-level cancellation/completion workflow.
- **Loyalty (`LoyaltyAccount`, `LoyaltyLedger`, `Phase3Service:104–107`, `CustomerPhase3Controller:38–39`, `bookings.service.ts:2420–2425`):**
  - Points are awarded atomically inside `executeQrCheckOut` (`bookings.service.ts`) based on `PlatformCommercialConfig.loyaltyPointsPer100Inr` and `Booking.totalPayablePaise`. Zero dependency on `CustomerTrip`.

---

## 6. Removal Impact Matrix

| Area | File / Component / API / Model | Current Purpose | Removal Impact | Shared Dependencies | Recommendation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Mobile Nav | `apps/mobile/src/navigation/navigation.types.ts` (`Trips`) & `AppNavigator.tsx` (`Tab.Screen name="Trips"`) | Renders legacy `plans` tab | Removes Trips tab only | Extract Group Programs & Loyalty first or concurrently | **Safe to remove** |
| Mobile Legacy | `apps/mobile/src/LegacyAppContext.tsx` | Legacy `discover`/`bookings`/`plans` bridge | Only `Trips` tab uses it now | `myGroupRequests`, `loyaltyPoints`, `locale` | **Safe to remove** (after Group/Loyalty screen replaces `plans`) |
| Web UI | `apps/web/src/components/CustomerPhase3Workspace.tsx` (`#trip-planner-title`, lines 128–138) | Customer trip planner section | Removes trip UI on `/my-experiences` | Shares component file with Group & Loyalty sections | **Safe to remove** (UI section + trip state only; keep Group & Loyalty) |
| Shared | `packages/shared/src/phase2.ts` (`createCustomerTripSchema`, `addCustomerTripStopSchema`, `reorderCustomerTripStopsSchema`) | Trip Zod validation | None on Group/Loyalty/Bookings | Same file holds Group/Booking schemas | **Safe to remove** (trip schemas only) |
| Backend API | `phase3.controller.ts:30–37` & `phase3.service.ts:71–102` | `POST/GET /customer/trips*` | Removes trip endpoints | Same file holds Group & Loyalty methods | **Safe to remove** (trip methods/routes only) |
| Database | `schema.prisma` (`CustomerTrip`, `CustomerTripStop`, `CustomerTripStatus`) & `User`/`Farm`/`Experience`/`Booking` inverse fields | Persist personal trips & stops | Requires forward Prisma migration (`DROP TABLE`) | Touches `User`, `Farm`, `Experience`, `Booking` relation lists only | **Safe to remove** (via forward migration; no shared data lost) |
| Tests | `apps/api/src/marketplace/marketplace.integration.spec.ts:84,1133–1160` | Tests trip CRUD/reorder & cleanup | Remove trip assertions only | Same test block tests Group Requests (1162+) | **Safe to remove** (trip lines only; keep Group & Loyalty tests) |
| Group Programs | `GroupProgramRequest`, `Phase3Service:16–69`, `OwnerGroupProgramsController`, `OwnerBookingManager.tsx` | Group enquiries, quotes, booking link | **N/A** | `Farm`, `Booking`, `AuditLog` | **Shared dependency — MUST RETAIN** |
| Loyalty | `LoyaltyAccount`, `LoyaltyLedger`, `bookings.service.ts:2420–2425`, `Phase3Service:104–107` | Visit points accrual & ledger | **N/A** | `User`, `Booking`, `PlatformCommercialConfig` | **Shared dependency — MUST RETAIN** |

---

## 7. Recommended Cleanup Sequence (Dependency-Aware)

### Phase A — UI & Frontend Removal (Low Risk, Zero DB Migration)
1. **Mobile (`apps/mobile`):** Build dedicated Vayal **Group Programs & Loyalty** screen, remove `Trips` tab from `navigation.types.ts` and `AppNavigator.tsx`, and retire `LegacyAppContext.tsx` (after ensuring `AppNavigator` reads `locale` from `AuthContext` or a small `LocaleContext`).
2. **Customer Web (`apps/web`):** Remove `trips` state/handlers and `#trip-planner-title` section from `CustomerPhase3Workspace.tsx` (keep Group Requests & Loyalty intact; update copy from `"Trips, group requests and loyalty points"`).
3. **Portal (`apps/portal`):** No changes needed (zero trip planner UI exists).

### Phase B — Backend, Shared & Database Removal (Requires Migration)
4. **Backend (`apps/api`):** Remove the 4 `/customer/trips*` routes from `CustomerPhase3Controller` and `createTrip`/`listTrips`/`addTripStop`/`reorderTripStops` from `Phase3Service`; remove trip assertions from `marketplace.integration.spec.ts`.
5. **Shared (`packages/shared`):** Remove `createCustomerTripSchema`, `addCustomerTripStopSchema`, `reorderCustomerTripStopsSchema` and their types from `phase2.ts`.
6. **Database (`prisma/schema.prisma`):** Remove `CustomerTrip`, `CustomerTripStop`, `CustomerTripStatus`, and the 4 inverse `customerTrips`/`tripStops` fields, then generate a **forward** Prisma migration (`DROP TABLE customer_trip_stops; DROP TABLE customer_trips; DROP TYPE "CustomerTripStatus";`) — never edit old migrations.
7. **Verification:** Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm --filter @ttps/api run test:db`, `pnpm build`, and empty-DB migration check.

---

## 8. Required Regression Protection

After removal, verify all of the following remain green:
- Customer auth, `SecureStore` session, refresh rotation, and `/customer/profile`.
- Public farm discovery (`Discover`, `Explore`, `FarmDetails`) and availability.
- Individual booking holds, Razorpay checkout/verify/webhooks, Pay on Arrival, and QR gate passes.
- Booking cancellation, refund tracking, and verified reviews.
- **Group Programs:** customer enquiry, owner quote/decline (`OwnerBookingManager.tsx`), customer accept, and paid booking linkage (`marketplace.integration.spec.ts`).
- **Loyalty:** `GET /customer/loyalty` and post-checkout point accrual (`bookings.service.ts`).

---

## 9. Risks & Unresolved Questions

- **Risks:**
  1. `LegacyAppContext.tsx` currently holds `locale` state for `AppNavigator.tsx`; removing `LegacyAppContext.tsx` requires moving `locale` state into `AuthContext` or a lightweight `LocaleContext`.
  2. Dropping `customer_trips` / `customer_trip_stops` in production will permanently delete any existing customer planning lists (acceptable per business decision, but should be confirmed before running `prisma migrate deploy` in production).
- **Unresolved Questions:**
  1. Should Phase 09B remove **only** the UI (`Phase A`) or also drop the backend endpoints and database tables (`Phase B`)?
  2. In `@ttps/mobile`, should Group Programs & Loyalty live on a dedicated 5th tab (replacing `Trips` with `Rewards` / `Groups`) or inside the `Profile` tab?
