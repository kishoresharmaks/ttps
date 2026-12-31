# PHASE 09B — Mobile Trips Tab Removal & Group Programs / Loyalty Integration Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile` (`com.thathathotam.ttps`)  
**Scope:** Removed the mobile `Trips` tab and Trip Planner UI, retired `LegacyAppContext.tsx`, moved `locale` into `AuthContext.tsx`, and implemented Vayal-styled Group Programs and Loyalty Points in `GroupsAndRewardsScreen.tsx`.

---

## 1. Files Modified / Created / Removed

- **Deleted:** `apps/mobile/src/LegacyAppContext.tsx`
- **Created:** `apps/mobile/src/screens/GroupsAndRewardsScreen.tsx`, `apps/mobile/src/screens/groups-loyalty.test.ts`, `docs/mobile/PHASE-09B-MOBILE-GROUPS-LOYALTY-REPORT.md`
- **Modified:** `apps/mobile/src/auth/AuthContext.tsx`, `apps/mobile/src/mobile-api.ts`, `apps/mobile/src/navigation/navigation.types.ts`, `apps/mobile/src/navigation/AppNavigator.tsx`, `apps/mobile/src/screens/NavigationFoundationViews.tsx`, `apps/mobile/src/App.tsx`.

---

## 2. Legacy Context Retirement & Navigation Changes

- **Locale Migration ([AuthContext.tsx](../../apps/mobile/src/auth/AuthContext.tsx)):** Added `locale` and `setLocale` (syncing `preferredLocale` from `/auth/me` & `/customer/profile` and persisting `PATCH /auth/me/locale` when authenticated) so `AppNavigator` no longer depends on `LegacyAppContext.tsx`.
- **Trips Tab Removal ([navigation.types.ts](../../apps/mobile/src/navigation/navigation.types.ts), [AppNavigator.tsx](../../apps/mobile/src/navigation/AppNavigator.tsx)):** Removed `Trips` from `MainTabParamList`, removed the `Trips` tab registration and Trip Planner UI, and replaced it with `GroupsRewards` (`Groups & Points`) wrapped in `ProtectedGate`, plus a quick-access button in `ProfileFoundationScreen`.
- **LegacyAppContext Retired:** Removed `<LegacyAppProvider>` from `App.tsx` and deleted `apps/mobile/src/LegacyAppContext.tsx` after confirming zero remaining consumers.

---

## 3. Group Programs & Loyalty Implementation

- **API Contracts Reused ([mobile-api.ts](../../apps/mobile/src/mobile-api.ts)):**
  - `GET /public/farms?groupVisitSuitable=true` (`fetchMobileFarmsPage`)
  - `GET /customer/group-program-requests` (`fetchCustomerGroupRequests`)
  - `POST /customer/group-program-requests` (`createCustomerGroupRequest`)
  - `POST /customer/group-program-requests/:id/accept` (`acceptCustomerGroupQuote`)
  - `POST /customer/group-program-requests/:id/bookings/:bookingId` (`linkCustomerGroupBooking`)
  - `GET /customer/loyalty` (`fetchCustomerLoyaltyAccount`)
- **UI ([GroupsAndRewardsScreen.tsx](../../apps/mobile/src/screens/GroupsAndRewardsScreen.tsx)):**
  - **Group Programs:** Submit school/corporate/community enquiries for `groupVisitSuitable` live farms, view request status (`REQUESTED`, `QUOTED`, `DECLINED`, `ACCEPTED`, `CONVERTED`), view host quotes/notes, accept quotes, link matching paid bookings, and jump to linked bookings (`BookingHold`).
  - **Visit Points (Loyalty):** Displays server-authoritative `pointsBalance`, `lifetimePoints`, `tier`, and ledger history (`entries ?? ledger`) with loading, empty, error, and pull-to-refresh states.

---

## 4. Verification Results

- `pnpm --filter @ttps/mobile lint` → **Passed**
- `pnpm --filter @ttps/mobile typecheck` → **Passed**
- `pnpm --filter @ttps/mobile test` → **Passed** (9 test files, 34 tests including 2 new tests in `groups-loyalty.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (728 modules bundled)
- `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 passed** (pre-existing monorepo package pin warnings only)

---

## 5. Remaining Backend Gaps & Scope Confirmation

- **Remaining Backend Gap:** `linkCustomerGroupBooking` (`phase3.service.ts:63`) requires `booking.totalPayablePaise === request.quotedTotalPaise`, and there is still no custom-quote checkout endpoint on `@ttps/api` when a host quotes a discounted lump sum.
- **Untouched Confirmation:** Confirmed via `git status --short apps/api packages/shared apps/web apps/portal` that **zero** backend, Prisma schema/migration, `@ttps/shared`, customer web, or web portal files were modified.
