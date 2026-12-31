# PHASE 05 — TTPS Availability & Booking Implementation Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile`  
**Scope:** End-to-end customer availability, experience/date/guest selection, server-calculated price breakdown, temporary reservation holds, `409 Conflict` recovery, booking summary/confirmation, and backend-connected `MyBookings` screen (excluding Razorpay checkout, QR passes, cancellation/refunds, reviews, and Phase 3 polish).

---

## 1. Verified Backend Contracts (`@ttps/api`)

No backend changes were required; all endpoints were verified against `packages/shared/src/phase2.ts`, `apps/api/src/marketplace/experience-slots.service.ts`, and `bookings.service.ts`:
- `GET /public/farms/:slug/availability`: Returns `experiences`, `slots` (`bookedOnDate`, `completedOnDate`, `bookable`, `remainingSeats`, `status`), `paymentOptions`, and `commercialTerms` (`platformFeePaise`, `fullRefundNoticeHours`, `partialRefundNoticeHours`, `partialRefundBps`).
- `POST /customer/bookings` (`@RequireRoles('CUSTOMER')`): Accepts `{ farmId, experienceId, slotId, guestCount, idempotencyKey, provider, guestNotes? }`. Returns `{ idempotentReplay, booking, payment, checkout }`.
  - Hold duration is server-controlled (`BOOKING_HOLD_MINUTES = 15`, returned in `booking.expiresAt`).
  - `409 Conflict` codes: `DUPLICATE_PENDING_BOOKING` (includes `details.existingBooking`), `FARM_DATE_ALREADY_BOOKED`, `CUSTOMER_ALREADY_BOOKED_DATE`, `HOLD_LIMIT_REACHED`, `PAY_ON_ARRIVAL_LIMIT_REACHED`, and `REHOLD_COOLDOWN`.
- `GET /customer/bookings`: Cursor-paginated `{ items, pagination }` scoped to `customerUserId`.
- `GET /customer/bookings/:id`: Authoritative booking detail with `farm`, `experience`, `slot`, `payments`, `refunds`, `qrPass`, and `review`.

---

## 2. Implemented Workflow & Components

- **Booking Entry Flow ([FarmDetailsScreen.tsx](../../apps/mobile/src/screens/FarmDetailsScreen.tsx), [AppNavigator.tsx](../../apps/mobile/src/navigation/AppNavigator.tsx)):**
  - Tapping `Select & Book` or `Check Availability & Book` checks `useAuth().isAuthenticated`.
  - Unauthenticated users route through `BookingAuthGate` (`AuthFlowScreen`) and automatically land in `BookingFlow` with their selected `slug` and `experienceId` preserved after login.
- **Availability, Date, Guest & Hold Creation ([BookingFlowScreen.tsx](../../apps/mobile/src/screens/booking/BookingFlowScreen.tsx)):**
  - Displays active experiences (`pricePerPersonPaise`, duration, guest bounds, seasonal notes).
  - Shows open vs `bookedOnDate`/unavailable slots, validates guest count against `[minGuests, min(maxGuests, remainingSeats)]`, and displays estimated subtotal + `platformFeePaise` + refund policy (never sends client price to API).
  - Uses per-attempt `idempotencyKey` to prevent duplicate hold submissions.
  - Handles `409 DUPLICATE_PENDING_BOOKING` with **"Resume Existing Hold"** (`BookingHoldScreen`) and refreshes availability on `409 FARM_DATE_ALREADY_BOOKED`.
- **Hold Countdown, Recovery & Summary ([BookingHoldScreen.tsx](../../apps/mobile/src/screens/booking/BookingHoldScreen.tsx), [booking-recovery.ts](../../apps/mobile/src/lib/booking-recovery.ts)):**
  - Persists non-sensitive `{ bookingId, farmSlug, farmName }` for restart recovery and re-fetches `GET /customer/bookings/:id` on mount, `AppState` foreground return, and when countdown reaches `00:00`.
  - Computes countdown from server `expiresAt` (`computeRemainingHoldSeconds`); clearly distinguishes unpaid `PENDING_PAYMENT` holds from `ARRIVAL_RESERVED` / `CONFIRMED` / `EXPIRED`.
- **My Bookings ([MyBookingsScreen.tsx](../../apps/mobile/src/screens/MyBookingsScreen.tsx)):**
  - `Upcoming` and `Past & Closed` tabs, saved hold recovery banner, cursor pagination (`Load More Bookings`), pull-to-refresh, booking + payment status badges, and navigation to `BookingHold`.

---

## 3. Files Changed

- **Created:** `apps/mobile/src/lib/booking-recovery.ts`, `apps/mobile/src/screens/booking/BookingFlowScreen.tsx`, `apps/mobile/src/screens/booking/BookingHoldScreen.tsx`, `apps/mobile/src/screens/booking/booking.test.ts`, `apps/mobile/src/screens/MyBookingsScreen.tsx`, `docs/mobile/PHASE-05-REPORT.md`.
- **Modified:** `apps/mobile/src/mobile-api.ts`, `apps/mobile/src/navigation/navigation.types.ts`, `apps/mobile/src/navigation/AppNavigator.tsx`, `apps/mobile/src/screens/FarmDetailsScreen.tsx`.

---

## 4. Verification Results

- `pnpm --filter @ttps/mobile lint` → **Passed**
- `pnpm --filter @ttps/mobile typecheck` → **Passed**
- `pnpm --filter @ttps/mobile test` → **Passed** (5 test files, 18 tests including 5 new tests in `booking.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (614 modules bundled)
- `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 passed** (pre-existing monorepo package pin warnings only)

---

## 5. Remaining Limitations & Scope Confirmation

- Native Android runtime verification awaits EAS Build.
- Razorpay native checkout, QR gate pass rendering, booking cancellation/refunds, verified review submission, and Phase 3 Trips/Loyalty screen polish were **not** implemented in Phase 05 and remain scoped to Phases 06–09.
