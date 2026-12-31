# Phase 10B-2A Report — Dedicated Group Quotation Checkout Foundation

## 1. Architecture Implemented
Implemented a dedicated `GroupCheckoutService` (`apps/api/src/marketplace/group-checkout.service.ts`) exposed via `POST /customer/group-program-requests/:id/checkout` on `CustomerPhase3Controller`, reusing `GroupAvailabilityService` and `BookingExpiryService`.

## 2. Endpoint & Request / Response Behavior
- **Endpoint:** `POST /customer/group-program-requests/:id/checkout` (`@RequireRoles('CUSTOMER')`)
- **Request DTO (`checkoutGroupProgramSchema` in `@ttps/shared`):**
  - `idempotencyKey` (8–120 chars, required)
  - `provider` (`SANDBOX | RAZORPAY | OFFLINE`, default `SANDBOX`; `RAZORPAY` is explicitly rejected with `400 RAZORPAY_GROUP_CHECKOUT_NOT_ENABLED` in Phase 10B-2A)
  - `guestNotes` (optional, max 1000 chars)
  - **No client-supplied price is accepted.**
- **Validations enforced server-side:**
  1. Customer authentication & ownership (`request.customerUserId === customerUserId`, else `403`).
  2. Request status is `ACCEPTED` and `convertedBookingId === null` (else `409`).
  3. `quotedTotalPaise > 0` (else `400`).
  4. `quoteExpiresAt > now` (else `409 GROUP_QUOTE_EXPIRED`).
  5. Farm is `PUBLISHED` in a `LIVE` district, `preferredStartDate >= todayInIndia()`, and all linked `GroupProgramSlot` experiences are active.
  6. All dates in `[preferredStartDate, preferredEndDate]` are covered, slots are `OPEN` with sufficient capacity, and no active booking (`ARRIVAL_RESERVED`, `CONFIRMED`, `CHECKED_IN`, `COMPLETED`, or non-expired `PENDING_PAYMENT`) holds any date in the range.
- **Response:** `{ idempotentReplay, reusedPendingCheckout, booking, payment, checkout }`

## 3. Booking & Group-Request State Transitions
- **`SANDBOX` checkout:**
  - Creates `Booking` (`bookingType: 'GROUP_QUOTED'`, `groupProgramRequestId: request.id`, `status: 'PENDING_PAYMENT'`, `expiresAt: now + 15m`) and `Payment` (`status: 'CREATED'`).
  - `GroupProgramRequest` **remains `ACCEPTED`** with `convertedBookingId: null` until verified payment confirmation (Phase 10B-2B).
  - If the unpaid hold expires, `BookingExpiryService.expireStalePendingBookingsInTx` marks the `Booking` `EXPIRED` and calls `releaseGroupSlotsTx(tx, groupProgramRequestId)` to release all Day 1..N `GroupProgramSlot`s, allowing the customer to retry checkout while the quote is still valid.
- **`OFFLINE` (Pay on Arrival, when enabled and customer verified):**
  - Creates `Booking` (`status: 'ARRIVAL_RESERVED'`, `expiresAt: null`), `Payment` (`status: 'CREATED'`), and atomically transitions `GroupProgramRequest` to `CONVERTED` (`convertedBookingId: booking.id`).

## 4. Idempotency Implementation
- Pre-lock and in-transaction `idempotencyKey` lookup returns `{ idempotentReplay: true, booking, payment, checkout }` when matching `(customerUserId, bookingType === 'GROUP_QUOTED', groupProgramRequestId)`, or throws `409` on cross-account / cross-booking reuse.
- Calling checkout with a **new** `idempotencyKey` while an active `PENDING_PAYMENT` (`expiresAt > now`) booking exists for the same `groupProgramRequestId` reuses that active pending checkout (`reusedPendingCheckout: true`) without creating a second booking or reserving seats twice.
- Calling checkout when an `ARRIVAL_RESERVED` / `CONFIRMED` / `CHECKED_IN` / `COMPLETED` booking already exists for the request fails with `409 GROUP_REQUEST_ALREADY_BOOKED`.

## 5. Locking & Transaction Design
- Strict lock ordering inside `prisma.$transaction`:
  1. `pg_advisory_xact_lock(hashtext('cust:<customerUserId>'))`
  2. `pg_advisory_xact_lock(hashtext('farmdate:<farmId>:<YYYY-MM-DD>'))` in ascending date order inside `GroupAvailabilityService.reserveGroupSlotsInTx`
- Extracted `releaseGroupSlotsTx` to `apps/api/src/marketplace/group-slot-release.helper.ts` to avoid circular DI between `BookingExpiryService` and `GroupAvailabilityService`.

## 6. Multi-Day Reservation Behavior
- `Booking.experienceId` and `Booking.slotId` remain non-nullable and reference the Day 1 primary slot (`request.slots[0]`), while `GroupAvailabilityService.reserveGroupSlotsInTx` atomically reserves all `GroupProgramSlot`s across `[preferredStartDate, preferredEndDate]`. Any failure on a later day rolls back the entire transaction.

## 7. Financial Calculation Behavior
- `totalPayablePaise = request.quotedTotalPaise` (all-inclusive)
- `subtotalPaise = request.quotedTotalPaise`
- `platformFeePaise = 0` (no second platform fee added)
- `platformCommissionPaise = Math.round((totalPayablePaise * commissionBps) / 10_000)`
- `payoutTaxPaise = Math.round((totalPayablePaise * payoutTaxBps) / 10_000)`
- `farmerNetPaise = Math.max(0, totalPayablePaise - platformCommissionPaise - payoutTaxPaise)`

## 8. Schema & Migration Changes
- `apps/api/prisma/schema.prisma`: Added nullable `Booking.groupProgramRequestId` (`group_program_request_id` UUID, `@@index([groupProgramRequestId, status])`, FK to `group_program_requests` `ON DELETE SET NULL`).
- Forward-only migration: `apps/api/prisma/migrations/20261218132839_booking_group_request_link/migration.sql`.

## 9. Files Changed
- `packages/shared/src/phase2.ts`
- `apps/api/prisma/schema.prisma`
- `apps/api/prisma/migrations/20261218132839_booking_group_request_link/migration.sql`
- `apps/api/src/marketplace/group-slot-release.helper.ts`
- `apps/api/src/marketplace/group-availability.service.ts`
- `apps/api/src/marketplace/booking-expiry.service.ts`
- `apps/api/src/marketplace/group-checkout.service.ts`
- `apps/api/src/marketplace/marketplace.module.ts`
- `apps/api/src/marketplace/phase3.controller.ts`
- `apps/api/src/marketplace/group-checkout.spec.ts`
- `apps/api/src/marketplace/group-checkout.integration.spec.ts`

## 10. Exact Razorpay Integration Points for Phase 10B-2B
1. **`GroupCheckoutService.checkoutGroupProgramRequest`:** Replace the `RAZORPAY` guard with `this.gatewayRegistry.createOrder('RAZORPAY', { bookingCode, amountPaise: totalPayablePaise, currency: 'INR' })` (called before transaction or with idempotent order key) and persist `order.providerOrderId` / `order.checkoutPayload` on `Payment`.
2. **`BookingsService.settleCapturedPaymentInTx` (`apps/api/src/marketplace/bookings.service.ts`):** When `booking.bookingType === 'GROUP_QUOTED'` and `booking.groupProgramRequestId` is set, atomically transition `GroupProgramRequest` from `ACCEPTED` (`convertedBookingId: null`) to `CONVERTED` (`convertedBookingId: booking.id`) alongside `Booking -> CONFIRMED` and `PartnerEarning` / `QrVisitPass` creation.
3. **`BookingsService.releaseFailedPaymentInTx` & `cancelBooking`:** Branch on `booking.bookingType === 'GROUP_QUOTED'` to delegate to `releaseGroupSlotsTx(tx, booking.groupProgramRequestId)` instead of single-slot `booking.slotId` release.

## 11. Known Limitations & Unresolved Decisions
- **Known limitation (excluded from 10B-2A):** Standard booking multi-day exclusivity (`BookingsService.createBooking` checking Day 2..N `GroupProgramSlot`s), Razorpay order/verify/webhook settlement, QR pass issuance, and `GROUP_QUOTED` cancellation/refunds remain Phase 10B-2B / subsequent checkpoints.
- **Unresolved business decision:** None blocking Phase 10B-2A; commission deduction from `quotedTotalPaise` follows the approved all-inclusive settlement rule (`farmerNetPaise = totalPayablePaise - platformCommissionPaise - payoutTaxPaise`).
