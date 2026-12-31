# Phase 10B-2B Final Safety Audit — Group Booking Safety Corrections + Razorpay Payment Integration

**Mode:** Strict Read-Only Audit  
**Scope:** Independent code and test verification of Phase 10B-2B prior to Phase 10B-2C approval.

---

## 1. Executive Summary & Overall Recommendation

**Recommendation: GO for Phase 10B-2C.**

All four high-priority Phase 10B-2A findings (**H-1** to **H-4**) are resolved in the codebase and verified by real PostgreSQL integration tests. Razorpay order creation, HMAC checkout signature verification, raw-body webhook processing, `GROUP_QUOTED` settlement (`Booking -> CONFIRMED`, `GroupProgramRequest -> CONVERTED`, `QrVisitPass -> ISSUED`), multi-day release on failure/cancellation/expiry, and standard booking Day 1..N conflict protection all operate within consistent transaction boundaries and lock ordering.

No **CRITICAL** or **HIGH** defects remain. Two **LOW** observations (minor test-matrix gaps on `GROUP_QUOTED`-specific `PartnerEarning` / out-of-order `payment.failed` assertions, and benign pre-lock `createOrder` on concurrent distinct keys) do not block Phase 10B-2C.

---

## 2. H-1 to H-4 Verification

### H-1: Multi-Day No-Show Expiry (`apps/api/src/marketplace/booking-expiry.service.ts:169-174`)
- Verified `expireNoShowArrivalReservationsInTx` branches on `booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId` and calls `releaseGroupSlotsTx(tx, booking.groupProgramRequestId)` exclusively (no separate Day 1 decrement).
- `QrVisitPass` transitions `ISSUED -> REVOKED`, `Booking` transitions `ARRIVAL_RESERVED -> EXPIRED`, and `GroupProgramRequest` remains `CONVERTED` (`convertedBookingId` preserved), preventing invalid checkout retries while freeing all Day 1..N slots.
- Standard `STANDARD` bookings retain single-slot release.

### H-2: Failed Payment & Cancellation (`apps/api/src/marketplace/bookings.service.ts:742-751, 1852-1863`)
- Verified both `releaseFailedPaymentInTx` and `cancelBooking` branch on `booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId` and call `releaseGroupSlotsTx(tx, ...)` exclusively.
- Conditional booking status claims (`WHERE status = 'PENDING_PAYMENT'` in `releaseFailedPaymentInTx`, `WHERE status IN ('PENDING_PAYMENT', 'ARRIVAL_RESERVED', 'CONFIRMED')` in `cancelBooking`) plus `releaseGroupSlotsTx`'s `FOR UPDATE` + `reserved_seats > 0` CTE prevent duplicate releases.

### H-3: Standard Booking Multi-Day Conflict (`apps/api/src/marketplace/bookings.service.ts:325-346`)
- Verified `BookingsService.createBooking` acquires `cust:<customerUserId>` then `farmdate:<farmId>:<slotDateIso>`, and queries `GroupProgramSlot` for `(farmId, slotDate)` with `reservedSeats > 0` linked to active `GROUP_QUOTED` bookings (`ARRIVAL_RESERVED | CONFIRMED | CHECKED_IN | COMPLETED | non-expired PENDING_PAYMENT`).
- Day 1, Day 2, and final-day conflicts are rejected with `409 FARM_DATE_ALREADY_BOOKED`; outside dates and released reservations remain bookable.

### H-4: OFFLINE / Pay on Arrival (`apps/api/src/marketplace/group-checkout.service.ts`)
- Enforces `payOnArrivalEnabled`, customer email/phone verification, and `payOnArrivalMaxActivePerCustomer` inside the transaction.
- Creates `ARRIVAL_RESERVED` booking, `Payment(provider: 'OFFLINE', status: 'CREATED')`, `QrVisitPass(status: 'ISSUED')` using `BookingsService.computeQrSignature`, and atomically converts `GroupProgramRequest` (`ACCEPTED -> CONVERTED`).

---

## 3. Razorpay Order Creation & Idempotency Audit

- **Server-side pricing (`group-checkout.service.ts:229-233`):** `PaymentGatewayRegistry.createOrder` receives `requestPre.quotedTotalPaise` and `'INR'`; no client-supplied price or currency is accepted.
- **Pre-order & active-hold short-circuit:** Validates `ACCEPTED`, `quoteExpiresAt > now`, `quotedTotalPaise > 0`, and checks `preActive` before calling `gatewayRegistry.createOrder`.
- **Transaction boundary around external HTTP call:** `createOrder` runs outside `prisma.$transaction` (matching `BookingsService.createBooking`), so external Razorpay API latency never holds DB locks; DB failures roll back cleanly without orphaned `Booking` or `Payment` rows.
- **Idempotency:** Checked pre-lock, under `cust:<customerUserId>` lock, and via `P2002` catch on `Booking.idempotencyKey`. Distinct keys while an active `PENDING_PAYMENT` hold exists reuse that hold (`reusedPendingCheckout: true`).

---

## 4. Payment Verification Audit (`BookingsService.verifyRazorpayPayment`, `bookings.service.ts:952-1077`)

- Verifies booking ownership (`booking.customerUserId === customerUserId`, else `403`).
- Validates `payment.provider === 'RAZORPAY'` (`400`) and `payment.providerOrderId === dto.razorpayOrderId` (`400`).
- Verifies HMAC checkout signature via `gatewayRegistry.verifyRazorpayCheckoutSignature` (`403`).
- Fetches authoritative payment details via `gatewayRegistry.fetchRazorpayPayment` outside DB lock and enforces `order_id`, `amount === booking.totalPayablePaise`, `currency === payment.currency`, and `status in ('captured', 'authorized')` (`409`).
- Re-sweeps expired holds and conditionally claims `PENDING_PAYMENT` with `expiresAt > now` inside `prisma.$transaction`; expired holds reject with `409 BOOKING_HOLD_EXPIRED`.

---

## 5. Webhook Audit (`BookingsService.handlePaymentWebhook`, `bookings.service.ts:1405-1501`)

- Raw request body (`req.rawBody`) signature verification enforced in `PublicMarketplaceController.handleWebhook` (`marketplace.controller.ts:157-176`).
- Deduplicates events via `PaymentWebhookEvent` (`P2002` returns `{ duplicateEvent: true, alreadySettled: true }`).
- Validates `provider`, `amountPaise`, and `currency` against the `Payment` record.
- **Out-of-order protection:** `releaseFailedPaymentInTx` (`bookings.service.ts:714`) exits immediately if `payment.status === 'FAILED' || payment.booking.status !== 'PENDING_PAYMENT'`, preventing a delayed `payment.failed` from downgrading a `CAPTURED`/`CONFIRMED` booking.
- **Late capture after expiry (`bookings.service.ts:587-618`):** `settleCapturedPaymentInTx` preserves `EXPIRED`/`CANCELLED`/`FAILED` booking status and creates a `Refund` (`REQUESTED`) + `BOOKING_LATE_CAPTURE_REFUND_QUEUED` audit entry.

---

## 6. Settlement & Financial Integrity Audit

- `finalizeConfirmedBookingArtifactsInTx` (`bookings.service.ts:635-702`) atomically sets `Booking.status = 'CONFIRMED'`, creates at most 1 `QrVisitPass` (`booking.qrPass ?? ...`), and transitions `GroupProgramRequest` from `ACCEPTED` (`convertedBookingId: null`) to `CONVERTED` (`convertedBookingId: bookingId`).
- Online `PartnerEarning` (`BOOKING_CREDIT`) follows D-051: created once at gate checkout (`bookings.service.ts:2376-2393`, `upsert` on `bookingId_entryType`) using `booking.farmerNetPaise`.
- `totalPayablePaise = quotedTotalPaise`, `subtotalPaise = quotedTotalPaise`, `platformFeePaise = 0`; commission and payout tax match `calculateBookingAmounts` (`packages/shared/src/phase2.ts:758-762`) with no negative `farmerNetPaise` or double deduction.

---

## 7. PostgreSQL Integration Test Coverage Matrix

| Scenario | Test exists? | PostgreSQL integration? | Result | Evidence |
|---|---|---|---|---|
| Group checkout success | Yes | Yes | Pass | `group-checkout.integration.spec.ts:206-316` |
| Concurrent checkout | Yes | Yes | Pass | `group-checkout.integration.spec.ts:273-289` |
| Duplicate checkout | Yes | Yes | Pass | `group-checkout.integration.spec.ts:318-339` |
| Day 1 release | Yes | Yes | Pass | `group-checkout.integration.spec.ts:348-356, 995-1002` |
| Day 2 release | Yes | Yes | Pass | `group-checkout.integration.spec.ts:348-356, 995-1002` |
| Final-day release | Yes | Yes | Pass | `group-checkout.integration.spec.ts:348-356, 690-706` |
| No-show expiry | Yes | Yes | Pass | `group-checkout.integration.spec.ts:1190-1210` |
| Failed payment release | Yes | Yes | Pass | `group-checkout.integration.spec.ts:975-1010` |
| Cancellation release | Yes | Yes | Pass | `group-checkout.integration.spec.ts:690-706` |
| Standard booking conflict Day 2 | Yes | Yes | Pass | `group-checkout.integration.spec.ts:668-687` |
| Standard booking conflict final day | Yes | Yes | Pass | `group-checkout.integration.spec.ts:668-687` |
| OFFLINE QR pass | Yes | Yes | Pass | `group-checkout.integration.spec.ts:1170-1180` |
| OFFLINE active arrival cap | Yes | Yes | Pass | `group-checkout.integration.spec.ts:1182-1188` |
| Razorpay order creation | Yes | Yes | Pass | `group-checkout.integration.spec.ts:750-810` |
| Invalid signature | Yes | Yes | Pass | `group-checkout.integration.spec.ts:832-841` |
| Wrong amount | Yes | Yes | Pass | `group-checkout.integration.spec.ts:850-865` |
| Wrong order ID | Yes | Yes | Pass | `group-checkout.integration.spec.ts:821-830` |
| Successful verification | Yes | Yes | Pass | `group-checkout.integration.spec.ts:868-892` |
| Duplicate webhook | Yes | Yes | Pass | `group-checkout.integration.spec.ts:895-922` |
| Out-of-order webhook | Partial (standard only) | Partial | Pass (standard) | Guarded at `bookings.service.ts:714`; not specifically asserted on `GROUP_QUOTED` |
| Late payment after expiry | Yes | Yes | Pass | `group-checkout.integration.spec.ts:1016-1062` |
| Duplicate settlement | Yes | Yes | Pass | `group-checkout.integration.spec.ts:884-922` |
| Duplicate QR pass prevention | Yes | Yes | Pass | `group-checkout.integration.spec.ts:922` |
| Duplicate earning prevention | Partial (standard only) | Partial | Pass (standard) | Guarded at `bookings.service.ts:2377` (`upsert`); exercised in `marketplace.integration.spec.ts` |

---

## 8. Actual Verification Commands & Exit Codes

1. `pnpm --filter @ttps/api test` (unit tests, non-mutating): **Exit code 0** — 10 test files, 31 tests passed.
2. `$env:DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:5432/ttps?schema=public'; pnpm --filter @ttps/api exec vitest run src/marketplace/group-checkout.integration.spec.ts` (local PostgreSQL test DB): **Exit code 0** — 1 test file, 5 tests passed.

*(Prior Phase 10B-2B full `test:db` run on the identical unchanged code: 16 files, 26 tests passed, exit code 0.)*

---

## 9. Findings

### Finding F-1 (LOW): Unused External Gateway Order Possible on Simultaneous Distinct-Key Checkouts
- **Location:** `apps/api/src/marketplace/group-checkout.service.ts:229-233` (`checkoutGroupProgramRequest`)
- **Behavior:** `gatewayRegistry.createOrder` is invoked before acquiring `cust:<customerUserId>` advisory lock (matching `BookingsService.createBooking`). Two concurrent requests with distinct `idempotencyKey`s can both create an external Razorpay order; inside `tx`, the second request returns `reusedPendingCheckout: true` using the first booking/order, leaving the second external order unused (unpaid).
- **Business Impact:** No DB corruption or double booking; minor unused Razorpay order metadata on gateway side.
- **Blocks Phase 10B-2C:** No.

### Finding F-2 (LOW): `GROUP_QUOTED`-Specific Out-of-Order `payment.failed` & `PartnerEarning` Assertions Missing in `group-checkout.integration.spec.ts`
- **Location:** `apps/api/src/marketplace/group-checkout.integration.spec.ts`
- **Behavior:** Out-of-order `payment.failed` after `payment.captured` (`bookings.service.ts:714`) and `PartnerEarning` creation at gate checkout (`bookings.service.ts:2377`) are verified in `BookingsService` and `marketplace.integration.spec.ts`, but not yet specifically asserted on a `GROUP_QUOTED` booking.
- **Blocks Phase 10B-2C:** No.

---

## 10. Phase 10B-2C Readiness Assessment

**GO for Phase 10B-2C.** All core safety, concurrency, financial, Razorpay verification, webhook, and multi-day release invariants are verified and passing.
