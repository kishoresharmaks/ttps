# PHASE 08 — Cancellation, Refunds & Verified Reviews Report

**Date:** 2026-12-18  
**Package:** `@ttps/mobile` (`com.thathathotam.ttps`)  
**Scope:** Customer-facing booking cancellation, refund status tracking, verified visit review submission, and conditional lifecycle actions in `MyBookingsScreen` and `BookingHoldScreen`.

---

## 1. Verified Backend Contracts (`@ttps/api`)

No backend changes were required; all contracts were verified against `packages/shared/src/phase2.ts` and `apps/api/src/marketplace/bookings.service.ts`:
- **Cancellation (`POST /customer/bookings/:id/cancel`):**
  - Body: `{ reason }` (`cancelBookingSchema`, 3–500 chars).
  - Enforces customer ownership (`403 BOOKING_OWNERSHIP_FORBIDDEN`), restricts cancellation to `PENDING_PAYMENT`, `ARRIVAL_RESERVED`, and `CONFIRMED` (`409 BOOKING_NOT_CANCELLABLE` for `CHECKED_IN`/`COMPLETED`/`CANCELLED`/`EXPIRED`), atomically updates `status = 'CANCELLED'`, revokes `qrVisitPass` (`REVOKED`), releases slot seats, and creates a `Refund` (`status: 'REQUESTED'`) inside `prisma.$transaction` when a `CAPTURED` payment exists and `refundAmountPaise > 0`.
  - Returns `{ booking, refund }` (cancelling does **not** mean the refund has settled).
- **Refund Tracking (`GET /customer/bookings/:id`):**
  - Returns `refunds: [{ id, amountPaise, status, reason, providerRefundId, processedAt, createdAt, updatedAt }]`.
  - Refund statuses (`REFUND_STATUSES`): `REQUESTED`, `APPROVED`, `PROCESSED`, `FAILED`, `REJECTED`. Admin finance executes Razorpay refunds and reconciles webhooks server-side.
- **Verified Reviews (`POST /customer/bookings/:id/review`):**
  - Body: `{ rating: 1..5, comment?: string }` (`createBookingReviewSchema`; sub-ratings and photo uploads are not supported by the backend schema and were not invented).
  - Enforces customer ownership, `COMPLETED` booking status (`409 REVIEW_REQUIRES_COMPLETED_VISIT`), and unique `bookingId` (`409 BOOKING_ALREADY_REVIEWED`). Returns created review with `moderationStatus`. Public `GET /public/farms/:slug/reviews` returns only `PUBLISHED` reviews.

---

## 2. Implemented Screens & Lifecycle Integration (`apps/mobile`)

- **[booking-lifecycle.ts](../../apps/mobile/src/lib/booking-lifecycle.ts):** Pure helpers `canCancelBooking`, `canReviewBooking`, `hasRefundRecord`, and `describeRefundStatus`.
- **[BookingCancellationScreen.tsx](../../apps/mobile/src/screens/booking/BookingCancellationScreen.tsx):** Displays authoritative booking summary, backend cancellation policy (`fullRefundNoticeHours`, `partialRefundNoticeHours`, `partialRefundBps`), preset reasons + optional remarks, explicit 2-step confirmation, double-tap mutex, and post-cancel distinction between `CANCELLED` booking and `REQUESTED` refund.
- **[RefundDetailsScreen.tsx](../../apps/mobile/src/screens/booking/RefundDetailsScreen.tsx):** Displays original payment summary, refund reference, refund amount, distinct lifecycle status (`REQUESTED`/`APPROVED`/`PROCESSED`/`FAILED`/`REJECTED`), timestamps, and manual **Refresh Refund Status**.
- **[BookingReviewScreen.tsx](../../apps/mobile/src/screens/booking/BookingReviewScreen.tsx):** Enforces `COMPLETED` eligibility, renders accessible 1–5 star controls + optional comment, prevents duplicate submission, and shows `moderationStatus` distinctly from submission.
- **Connected Views:** Updated [MyBookingsScreen.tsx](../../apps/mobile/src/screens/MyBookingsScreen.tsx), [BookingHoldScreen.tsx](../../apps/mobile/src/screens/booking/BookingHoldScreen.tsx), [navigation.types.ts](../../apps/mobile/src/navigation/navigation.types.ts), and [AppNavigator.tsx](../../apps/mobile/src/navigation/AppNavigator.tsx) with conditional `Cancel Booking`, `View Refund`, `Write Review`, and `View Submitted Review` actions.

---

## 3. Files Changed

- **Created:** `apps/mobile/src/lib/booking-lifecycle.ts`, `apps/mobile/src/lib/booking-lifecycle.test.ts`, `apps/mobile/src/screens/booking/BookingCancellationScreen.tsx`, `apps/mobile/src/screens/booking/RefundDetailsScreen.tsx`, `apps/mobile/src/screens/booking/BookingReviewScreen.tsx`, `docs/mobile/PHASE-08-REPORT.md`.
- **Modified:** `apps/mobile/src/mobile-api.ts`, `apps/mobile/src/navigation/navigation.types.ts`, `apps/mobile/src/navigation/AppNavigator.tsx`, `apps/mobile/src/screens/MyBookingsScreen.tsx`, `apps/mobile/src/screens/booking/BookingHoldScreen.tsx`.
- **Backend Changes:** None.

---

## 4. Verification Results

- `pnpm --filter @ttps/mobile lint` → **Passed**
- `pnpm --filter @ttps/mobile typecheck` → **Passed**
- `pnpm --filter @ttps/mobile test` → **Passed** (8 test files, 32 tests including 4 lifecycle tests in `booking-lifecycle.test.ts`)
- `pnpm --filter @ttps/mobile build` (`expo export --platform web --output-dir dist`) → **Passed** (729 modules bundled)
- `npx --yes expo-doctor` (in `apps/mobile`) → **19/20 passed** (pre-existing monorepo package pin warnings only)

---

## 5. Remaining Limitations & Scope Confirmation

- Native Android runtime validation awaits EAS Build on an Android device/emulator.
- Phase 3 Trips, Group Program Requests, and Loyalty Points polish remain scoped to Phase 09.
