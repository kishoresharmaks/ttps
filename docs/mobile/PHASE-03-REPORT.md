# PHASE 03 — TTPS Discover, Explore & Farm Details Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile`  
**Scope:** Customer-facing **Discover**, **Explore**, and **Farm Details** screens using the Phase 02 Vayal Organic Modernism design system, React Navigation stack/tabs, and verified `@ttps/api` endpoints.

---

## 1. Screens & Components Implemented

- **[DiscoverScreen.tsx](../../apps/mobile/src/screens/DiscoverScreen.tsx):**
  - Welcome header with `en`/`ta` locale switcher.
  - Search input (`Search farms and experiences`) routing into `Explore` with query params.
  - Horizontally scrollable **Featured Farms** (`GET /public/farms?limit=6`).
  - **Farm Categories** & **Popular Farm Activities** (`GET /public/catalogues`).
  - **Live Districts** chips (`GET /districts`) and shortcut to `MyBookings`.
  - Pull-to-refresh, loading, empty, and error/retry states.
- **[ExploreScreen.tsx](../../apps/mobile/src/screens/ExploreScreen.tsx):**
  - 350ms debounced search with `AbortController` + request-sequence guard preventing stale responses.
  - District, Category (`FARM_CATEGORY`), Dining (`hasDining`), Farm Stay (`hasFarmStay`), and Group Visits (`groupVisitSuitable`) filters + **Clear Filters**.
  - Keyset cursor pagination (`cursor` / `nextCursor` "Load More Farms").
  - Preserves filters when pushing `FarmDetails` on `RootStack` and returning via Back.
  - Note: Price and geo-radius filters are intentionally omitted because `GET /public/farms` does not support them.
- **[FarmDetailsScreen.tsx](../../apps/mobile/src/screens/FarmDetailsScreen.tsx):**
  - Horizontal swipeable photo gallery with graceful missing-image fallback (`FarmImage.tsx`).
  - Bilingual farm name, story, description, partner branding (`INDEPENDENT` business brand + safe `http`/`https` website link vs `TTPS Franchise`), and public `farmerDisplayName` (no private email/phone exposed).
  - Full address, road/parking access, activities, facilities, dining/food menu, experiences & pricing (`pricePerPersonPaise`, duration, guest range, seasonal notes), informational capacity notice, and refund policy (`commercialTerms`).
  - Contact & inquiry actions: Call (`tel:`), WhatsApp (`wa.me/`), Google Maps Directions, Copy Link (`expo-clipboard`), Share (`Share.share`) with `platform: 'mobile'` analytics.
  - Accessible booking entry point ("Proceed to Booking" → `MyBookings`), without implementing booking or payment logic in Phase 03.
- **Reusable Components:** [FarmImage.tsx](../../apps/mobile/src/components/FarmImage.tsx), [FarmCard.tsx](../../apps/mobile/src/components/FarmCard.tsx).

---

## 2. API Endpoints & Contracts Verified / Reused

No backend changes were required (`@ttps/api` already exposes all needed contracts):
- `GET /districts` (`fetchMobileDistricts`)
- `GET /public/catalogues` (`fetchMobileCatalogues`)
- `GET /public/farms` (`fetchMobileFarmsPage` with `cursor`, `limit`, `search`, `districtId`, `categoryCode`, `hasDining`, `hasFarmStay`, `groupVisitSuitable`)
- `GET /public/farms/:slug` (`fetchMobileFarmBySlug`)
- `GET /public/farms/:slug/availability` (`fetchMobileFarmAvailability`, including `experiences`, `commercialTerms`)
- `GET /public/farms/:slug/reviews` (`fetchMobileFarmReviews`)
- `POST /public/analytics/events` (`trackMobileEvent`, `platform: 'mobile'`)

---

## 3. Files Changed

- **Modified:** `apps/mobile/src/mobile-api.ts`, `apps/mobile/src/mobile-api.test.ts`, `apps/mobile/src/navigation/navigation.types.ts`, `apps/mobile/src/navigation/AppNavigator.tsx`.
- **Created:** `apps/mobile/src/components/FarmImage.tsx`, `apps/mobile/src/components/FarmCard.tsx`, `apps/mobile/src/screens/DiscoverScreen.tsx`, `apps/mobile/src/screens/ExploreScreen.tsx`, `apps/mobile/src/screens/FarmDetailsScreen.tsx`, `docs/mobile/PHASE-03-REPORT.md`.

---

## 4. Verification Results

- `pnpm --filter @ttps/mobile lint` → **Passed**
- `pnpm --filter @ttps/mobile typecheck` → **Passed**
- `pnpm --filter @ttps/mobile test` → **Passed** (3 test files, 7 tests: `theme.test.ts`, `mobile-api.test.ts`, `app-info.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (598 modules bundled)
- `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 passed** (pre-existing monorepo package pin warnings only)

---

## 5. Remaining Limitations & Scope Confirmation

- Native Android device/emulator runtime verification is pending EAS Build (`expo export` web bundle does not substitute for Android runtime QA).
- **Scope Confirmation:** Authentication, booking creation, availability reservation, Razorpay checkout, QR gate passes, cancellations/refunds, reviews submission, trips/group programs, and loyalty were **not** implemented in Phase 03.
