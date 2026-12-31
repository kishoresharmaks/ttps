# PHASE 07 — TTPS QR Gate Pass & Check-in Implementation Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile` (`com.thathathotam.ttps`)  
**Scope:** Customer QR gate pass eligibility, backend-issued payload rendering (`react-native-qrcode-svg`), lifecycle handling, and staff check-in contract verification (no customer-side scanner or backend mutations added).

---

## 1. Verified QR & Check-in Backend Contracts (`@ttps/api`)

No backend changes were required:
- **Customer Pass Retrieval:** `GET /customer/bookings` and `GET /customer/bookings/:id` (`@RequireRoles('CUSTOMER')`, ownership enforced) return `qrPass: { passCode, signature, status }`.
- **QR Payload Format:** JSON `{ passCode, signature }` matching `apps/web/src/components/QrPassCard.tsx` and `apps/portal/src/lib/qr-scanner-utils.ts`. Contains no passwords, tokens, payment secrets, or private customer PII.
- **Staff / Owner Check-in Integration (`@ttps/portal` & `@ttps/api`):**
  - Implemented in `apps/portal/src/components/GatePassCheckInCard.tsx` using `POST /ops/qr/{verify,check-in,check-out}` and `POST /ops/qr/bookings/:bookingId/{verify,check-in,check-out}` (`@RequireRoles('FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER', 'STAFF', 'ADMIN')`).
  - **Duplicate & Replay Protection (`bookings.service.ts`):** `executeQrCheckIn` enforces visit-date match (`QR_PASS_DATE_EXPIRED`, `QR_PASS_NOT_YET_VALID`), requires Pay-on-Arrival collection first (`ARRIVAL_PAYMENT_REQUIRED`), atomically updates `qrVisitPass` (`status: 'ISSUED' -> 'CHECKED_IN'`) and `booking` (`status: 'CONFIRMED' -> 'CHECKED_IN'`) inside `prisma.$transaction` (`QR_CHECKIN_INVALID_STATE` on concurrent/duplicate scan), and writes `BOOKING_QR_CHECKED_IN` audit logs.

---

## 2. Customer Gate Pass Implementation (`apps/mobile`)

- **Eligibility & Payload Helpers ([qr-pass.ts](../../apps/mobile/src/lib/qr-pass.ts)):**
  - `evaluateBookingQrPassEligibility(booking, todayIso)` classifies passes into `ACTIVE`, `CHECKED_IN`, `COMPLETED`, `EXPIRED`, `REVOKED`, `CANCELLED`, `REFUNDED`, `PENDING_PAYMENT`, or `UNAVAILABLE`.
  - Active QR is displayed **only** when `qrPass.status === 'ISSUED'`, the visit date has not passed, and either (`booking.status === 'CONFIRMED'` with `payment.status === 'CAPTURED'`) or `booking.status === 'ARRIVAL_RESERVED'`.
  - `buildBackendQrPayload` serializes only `{ passCode, signature }`.
- **Dedicated Gate Pass Screen ([BookingPassScreen.tsx](../../apps/mobile/src/screens/booking/BookingPassScreen.tsx)):**
  - Fetches authoritative `GET /customer/bookings/:id` on mount and on **"Refresh Pass"**.
  - Renders a high-contrast `QRCode` (`react-native-qrcode-svg`, 210dp, `#133822` on `#FFFFFF` with `spacing.lg` quiet zone), readable `passCode`, **Copy Pass Code** (`expo-clipboard`), booking/payment/pass statuses, and arrival instructions.
  - Displays clear non-scannable status cards for `CHECKED_IN`, `COMPLETED`, `EXPIRED`, `REVOKED`, `CANCELLED`, `REFUNDED`, `PENDING_PAYMENT`, and `UNAVAILABLE`.
- **Connected Screens:** Added `BookingPass` route in [navigation.types.ts](../../apps/mobile/src/navigation/navigation.types.ts) and [AppNavigator.tsx](../../apps/mobile/src/navigation/AppNavigator.tsx); wired conditional **"View Gate Pass"** buttons in [MyBookingsScreen.tsx](../../apps/mobile/src/screens/MyBookingsScreen.tsx) and [BookingHoldScreen.tsx](../../apps/mobile/src/screens/booking/BookingHoldScreen.tsx).

---

## 3. Files Changed

- **Created:** `apps/mobile/src/lib/qr-pass.ts`, `apps/mobile/src/lib/qr-pass.test.ts`, `apps/mobile/src/screens/booking/BookingPassScreen.tsx`, `docs/mobile/PHASE-07-REPORT.md`.
- **Modified:** `apps/mobile/src/navigation/navigation.types.ts`, `apps/mobile/src/navigation/AppNavigator.tsx`, `apps/mobile/src/screens/MyBookingsScreen.tsx`, `apps/mobile/src/screens/booking/BookingHoldScreen.tsx`.
- **Backend Changes:** None.

---

## 4. Verification Results

- `pnpm --filter @ttps/mobile lint` → **Passed**
- `pnpm --filter @ttps/mobile typecheck` → **Passed**
- `pnpm --filter @ttps/mobile test` → **Passed** (7 test files, 28 tests including 4 QR eligibility & payload tests in `qr-pass.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (725 modules bundled)
- `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 passed** (pre-existing monorepo package pin warnings only)

---

## 5. Remaining Limitations & Scope Confirmation

- Native Android runtime QR rendering & scanning QA awaits EAS Build on an Android device/emulator.
- Booking cancellations/refunds, verified review submission, and Phase 3 Trips/Group/Loyalty screen polish were **not** implemented in Phase 07 and remain scoped to Phases 08–09.
