# Phase 10B-2B Report — Group Booking Safety Corrections + Razorpay Payment Integration

## 1. H-1 to H-4 Resolution Status

| Finding | Status | Implementation |
|---|---|---|
| **H-1** | **Resolved** | `BookingExpiryService.expireNoShowArrivalReservationsInTx` (`booking-expiry.service.ts`) branches on `booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId` and delegates exclusively to `releaseGroupSlotsTx`, releasing all Day 1..N slots, revoking `QrVisitPass`, marking `Booking` `EXPIRED`, and leaving `GroupProgramRequest` `CONVERTED` so invalid retries are blocked. |
| **H-2** | **Resolved** | `BookingsService.releaseFailedPaymentInTx` and `BookingsService.cancelBooking` (`bookings.service.ts`) branch on `booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId` and delegate exclusively to `releaseGroupSlotsTx`, releasing all Day 1..N slots without double-decrementing `booking.slotId`. |
| **H-3** | **Resolved** | `BookingsService.createBooking` (`bookings.service.ts`) checks `GroupProgramSlot` (`reservedSeats > 0` linked to active `GROUP_QUOTED` bookings) under the `farmdate:<farmId>:<YYYY-MM-DD>` advisory lock, blocking conflicting standard bookings across Day 1..N while leaving outside dates and released reservations bookable. |
| **H-4** | **Resolved** | `GroupCheckoutService` (`group-checkout.service.ts`) supports `OFFLINE` (Pay on Arrival) with email/phone verification, `payOnArrivalMaxActivePerCustomer` enforcement, `ARRIVAL_RESERVED` booking creation, `QrVisitPass` (`ISSUED`) creation via `BookingsService.computeQrSignature`, atomic `GroupProgramRequest -> CONVERTED` transition, and multi-day no-show expiry release. |

## 2. Razorpay Order Creation, Verification & Webhooks
- **Order Creation (`GroupCheckoutService.checkoutGroupProgramRequest`):**
  - Removed the `RAZORPAY_GROUP_CHECKOUT_NOT_ENABLED` guard and wired `PaymentGatewayRegistry.createOrder(dto.provider, { bookingCode, amountPaise: requestPre.quotedTotalPaise, currency: 'INR' })`.
  - Pre-validates `ACCEPTED`, `quoteExpiresAt > now`, `quotedTotalPaise > 0`, and active pending hold reuse before calling Razorpay so invalid/repeat requests do not create unnecessary gateway orders.
  - Persists `providerOrderId` and `checkoutPayload` on `Payment` (`status: 'CREATED'`, `amountPaise: totalPayablePaise`, `currency: 'INR'`).
- **Verification & Webhook (`BookingsService.verifyRazorpayPayment`, `processPaymentWebhook`):**
  - Reuses the existing Razorpay HMAC checkout signature verification, `fetchRazorpayPayment` amount/currency/order validation, raw-body webhook HMAC verification, and `PaymentWebhookEvent` deduplication.
  - Failed payment webhooks (`payment.failed`) trigger `releaseFailedPaymentInTx`, releasing all Day 1..N slots via `releaseGroupSlotsTx`.
  - Late `payment.captured` webhooks on `EXPIRED` bookings keep `Booking` in `EXPIRED` and queue an automatic `Refund` (`REQUESTED`).

## 3. Settlement, State Transitions, QR Pass & PartnerEarning
- **`BookingsService.finalizeConfirmedBookingArtifactsInTx`:**
  - Atomically transitions `Booking` to `CONFIRMED`, issues `QrVisitPass` (`ISSUED`), and when `booking.bookingType === 'GROUP_QUOTED' && booking.groupProgramRequestId`, atomically transitions `GroupProgramRequest` from `ACCEPTED` (`convertedBookingId: null`) to `CONVERTED` (`convertedBookingId: bookingId`).
  - Online payments remain in Pending Visit Hold until gate check-in/out completes (D-051), at which point `PartnerEarning` (`BOOKING_CREDIT`) is upserted once per booking using `booking.farmerNetPaise`.

## 4. Financial Correctness
- `totalPayablePaise = quotedTotalPaise` (all-inclusive)
- `subtotalPaise = quotedTotalPaise`
- `platformFeePaise = 0` (verified even when `PartnerCommercialOverride.platformFeePaise > 0`)
- `platformCommissionPaise` and `payoutTaxPaise` follow `calculateBookingAmounts` rounding conventions, deducted from `farmerNetPaise`.

## 5. Files Changed
- `apps/api/src/marketplace/booking-expiry.service.ts`
- `apps/api/src/marketplace/bookings.service.ts`
- `apps/api/src/marketplace/group-checkout.service.ts`
- `apps/api/src/marketplace/group-checkout.spec.ts`
- `apps/api/src/marketplace/group-checkout.integration.spec.ts`

## 6. Database Migrations
- None required in Phase 10B-2B (schema already supports `BookingType.GROUP_QUOTED`, `Booking.groupProgramRequestId`, `GroupProgramSlot`, and `GroupProgramRequest.quoteExpiresAt`).

## 7. Known Limitations & Remaining Work (Phase 10B-2C / 10B-2D)
- **Known limitation:** `GroupProgramRequest` owner quotation UI/API (`OwnerGroupProgramsController` slot-selection wiring on quote issuance) and customer mobile/web UI integration for `POST /customer/group-program-requests/:id/checkout` + Razorpay native checkout remain for Phase 10B-2C / 10B-2D.
