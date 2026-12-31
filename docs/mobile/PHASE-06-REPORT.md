# PHASE 06 — Native Razorpay Android Payment Integration Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile` (`com.thathathotam.ttps`)  
**Scope:** Native Android Razorpay checkout integration (`react-native-razorpay@3.0.0`), backend order/signature verification/webhook contract verification, duplicate-payment & hold-expiry protection, and unit/security tests.

---

## 1. Verified Backend Payment Contracts (`@ttps/api`)

No backend changes were required; all payment contracts were verified in `apps/api/src/marketplace/bookings.service.ts` and `packages/shared/src/phase2.ts`:
- `POST /customer/bookings/:id/razorpay/checkout` (`@RequireRoles('CUSTOMER')`):
  - Runs expiry sweep (`runExpiry`), enforces booking ownership, rejects expired holds (`409 BOOKING_HOLD_EXPIRED`) and non-payable statuses (`409 BOOKING_NOT_PAYABLE`), and returns `{ mode: 'RAZORPAY', keyId, orderId, amountPaise, currency, bookingCode, expiresAt }`.
  - Only the public `keyId` is returned; `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` stay strictly server-side.
- `POST /customer/bookings/:id/razorpay/verify` (`@RequireRoles('CUSTOMER')`):
  - Accepts `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }`.
  - Enforces ownership, `RAZORPAY` provider, `orderId` match (`400 RAZORPAY_ORDER_MISMATCH`), idempotency (`CONFIRMED` + `CAPTURED` returns `alreadySettled: true`), and server-side HMAC signature verification.
- `POST /public/webhooks/payments/razorpay` (`@Public()`):
  - Verifies `x-razorpay-signature` against raw request body (`rawBody`) and `RAZORPAY_WEBHOOK_SECRET`, deduplicates events via `payment_webhook_events` unique `(provider, eventId)`, and protects captured payments from out-of-order failure events.

---

## 2. Native SDK Integration & Payment Flow

- **Platform-Guarded SDK Wrapper ([razorpay-native.ts](../../apps/mobile/src/lib/razorpay-native.ts)):**
  - Lazily loads `react-native-razorpay` only when `Platform.OS === 'android'` so Vitest and `expo export --platform web` never crash.
  - Maps server-issued `keyId`, `orderId`, `amountPaise`, `currency`, `bookingCode`, and customer prefill (`buildRazorpayCheckoutOptions`).
  - Distinguishes user checkout cancellation (`RazorpayCheckoutCancelledError`) from payment errors.
- **Authoritative Flow Orchestrator ([razorpay-flow.ts](../../apps/mobile/src/lib/razorpay-flow.ts)):**
  1. Re-fetches `GET /customer/bookings/:id` before opening checkout (blocks expired/already-confirmed bookings without creating duplicate orders).
  2. Calls `POST /customer/bookings/:id/razorpay/checkout`.
  3. Opens native Android Razorpay Checkout (`openNativeRazorpayCheckout`).
  4. Sends SDK output to `POST /customer/bookings/:id/razorpay/verify`.
  5. Re-fetches `GET /customer/bookings/:id` and reports `CONFIRMED` **only** when the backend confirms `CONFIRMED` / `CAPTURED`; otherwise reports `VERIFICATION_PENDING`, `CANCELLED`, `EXPIRED`, or `FAILED`.
- **UI Integration ([BookingHoldScreen.tsx](../../apps/mobile/src/screens/booking/BookingHoldScreen.tsx)):**
  - Adds synchronous `payingMutexRef` + loading state to block rapid repeated `Pay Now` taps.
  - Displays clear result banners (`Payment Confirmed`, `Payment Verification Pending`, `Checkout Cancelled`, `Hold Expired`, `Payment Not Completed`), `Retry Pay Now (Razorpay)` when eligible, and `Refresh Payment Status`.

---

## 3. Files Changed

- **Created:** `apps/mobile/src/lib/razorpay-native.ts`, `apps/mobile/src/lib/razorpay-flow.ts`, `apps/mobile/src/lib/razorpay.test.ts`, `docs/mobile/PHASE-06-REPORT.md`.
- **Modified:** `apps/mobile/src/mobile-api.ts`, `apps/mobile/src/screens/booking/BookingHoldScreen.tsx`.
- **Backend Changes:** None.

---

## 4. Verification Results

- `pnpm --filter @ttps/mobile lint` → **Passed**
- `pnpm --filter @ttps/mobile typecheck` → **Passed**
- `pnpm --filter @ttps/mobile test` → **Passed** (6 test files, 24 tests including 6 payment security tests in `razorpay.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (668 modules bundled cleanly)
- `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 passed** (pre-existing monorepo package pin warnings only)

---

## 5. Android Build & Sandbox Test Procedure

- **Native Android Build / Runtime Status:** Native Android APK/AAB compilation and live `RazorpayCheckout.open()` execution were **not** run locally because `ANDROID_HOME` (`C:\Users\krish\AppData\Local\Android\Sdk`) is not present on this Windows workstation. Native checkout must be tested via an **EAS Build** (`eas build --platform android --profile preview` or `development`).
- **Safe Sandbox Manual Procedure (on Android device/emulator):**
  1. Configure Razorpay **Test Mode** keys (`RAZORPAY_KEY_ID=rzp_test_*`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) on `@ttps/api` (never in mobile env).
  2. Build and install the Android `preview` or `development` APK via EAS Build pointing `EXPO_PUBLIC_API_URL` to the test API.
  3. Sign in as a test customer, create a farm booking hold, tap **Pay Now (Razorpay)**, and test: (a) UPI/Netbanking test success → verify `CONFIRMED` status, (b) back-button cancel → verify `CANCELLED` + retry eligibility, and (c) test failure → verify `FAILED` + retry eligibility.
