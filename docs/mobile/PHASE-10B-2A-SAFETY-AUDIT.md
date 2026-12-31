# Phase 10B-2A Safety Audit — Group Quotation Checkout Foundation

**Mode:** Strict Read-Only Audit  
**Scope:** Independent code-level validation of Phase 10B-2A (`GroupCheckoutService`, `GroupAvailabilityService`, `BookingExpiryService`, `BookingsService`, schema/migration, and tests) prior to Phase 10B-2B Razorpay integration.

---

## 1. Executive Summary

The Phase 10B-2A foundation (`POST /customer/group-program-requests/:id/checkout`) is well-structured on customer ownership, server-side all-inclusive pricing (`totalPayablePaise = quotedTotalPaise`, `platformFeePaise = 0`), `cust -> farmdate` advisory lock ordering, idempotency, and `PENDING_PAYMENT` expiry release.

**Readiness Decision: CONDITIONAL GO for Phase 10B-2B.**  
No **Critical** defects were found in the `SANDBOX` pending-checkout path, but **4 High** findings (all at integration boundaries with `OFFLINE`, payment failure, cancellation, and standard Day 2..N bookings) must be resolved as part of Phase 10B-2B before any live payment or production release.

---

## 2. Architecture Reviewed

- `apps/api/src/marketplace/group-checkout.service.ts` (`GroupCheckoutService`)
- `apps/api/src/marketplace/group-availability.service.ts` (`GroupAvailabilityService`)
- `apps/api/src/marketplace/group-slot-release.helper.ts` (`releaseGroupSlotsTx`)
- `apps/api/src/marketplace/booking-expiry.service.ts` (`BookingExpiryService`)
- `apps/api/src/marketplace/bookings.service.ts` (`BookingsService`)
- `apps/api/src/marketplace/phase3.controller.ts` & `phase3.service.ts`
- `packages/shared/src/phase2.ts` (`checkoutGroupProgramSchema`, `calculateBookingAmounts`)
- `apps/api/prisma/schema.prisma` & `apps/api/prisma/migrations/20261218132839_booking_group_request_link/migration.sql`
- `apps/api/src/marketplace/group-checkout.spec.ts` & `group-checkout.integration.spec.ts`

---

## 3. Findings by Severity

### High Findings

#### H-1: `BookingExpiryService.expireNoShowArrivalReservationsInTx` does not release Day 2..N `GroupProgramSlot`s or revert `GroupProgramRequest`
- **Location:** `apps/api/src/marketplace/booking-expiry.service.ts:131-161`
- **Actual Behavior:** `expireNoShowArrivalReservationsInTx` decrements `booking.guestCount` only from `booking.slotId` (Day 1) and does not check `booking.bookingType === 'GROUP_QUOTED'` or call `releaseGroupSlotsTx`.
- **Sequence:** Customer initiates `OFFLINE` group checkout -> `Booking(GROUP_QUOTED, ARRIVAL_RESERVED)` created + `GroupProgramRequest` set to `CONVERTED` -> customer no-shows -> `expireNoShowArrivalReservationsInTx` expires booking and releases Day 1 only.
- **Impact:** Day 2..N `availability_slots.booked_seats` and `group_program_slots.reserved_seats` remain permanently leaked; `GroupProgramRequest` remains `CONVERTED`.
- **Correction:** Branch on `booking.bookingType === 'GROUP_QUOTED'` to call `releaseGroupSlotsTx(tx, booking.groupProgramRequestId)` (and define whether no-show reverts/expires `GroupProgramRequest`).
- **Blocks Phase 10B-2B:** Yes, if `OFFLINE` group checkout is enabled.

#### H-2: `BookingsService.releaseFailedPaymentInTx` and `cancelBooking` only release `booking.slotId` (Day 1)
- **Location:** `apps/api/src/marketplace/bookings.service.ts:742-749, 1825-1832`
- **Actual Behavior:** Both methods execute `UPDATE availability_slots SET booked_seats = GREATEST(0, booked_seats - guestCount) WHERE id = booking.slotId`.
- **Sequence:** A `GROUP_QUOTED` booking fails payment or is cancelled -> only Day 1 is decremented; Day 2..N remain reserved in `availability_slots` and `group_program_slots`.
- **Impact:** Multi-day capacity leak on payment failure or cancellation.
- **Correction:** Branch on `booking.bookingType === 'GROUP_QUOTED'` and `booking.groupProgramRequestId` to delegate exclusively to `releaseGroupSlotsTx(tx, booking.groupProgramRequestId)`.
- **Blocks Phase 10B-2B:** Yes (must ship with Razorpay integration).

#### H-3: Standard `BookingsService.createBooking` does not check Day 2..N `GroupProgramSlot` reservations
- **Location:** `apps/api/src/marketplace/bookings.service.ts:276-284`
- **Actual Behavior:** Standard booking whole-farm exclusivity queries `Booking.slotDate = slot.slotDate` (Day 1 only).
- **Sequence:** A `GROUP_QUOTED` booking reserves 15 of 30 seats on Day 1 and Day 2 (`OPEN` on Day 2) -> a standard customer books Day 2 -> `Booking.slotDate` only matches Day 1, so Day 2 is double-booked by two different parties.
- **Impact:** Violates whole-farm date exclusivity on Day 2..N of partial-capacity group bookings.
- **Correction:** In `BookingsService.createBooking` under `farmdate:${dto.farmId}:${slotDateIso}` lock, reject if any `GroupProgramSlot` with `(farmId, slotDate)` has `reservedSeats > 0` or belongs to an active `GROUP_QUOTED` booking.
- **Blocks Phase 10B-2B:** Yes.

#### H-4: `OFFLINE` group checkout converts `GroupProgramRequest` without QR pass issuance or `payOnArrivalMaxActivePerCustomer` cap
- **Location:** `apps/api/src/marketplace/group-checkout.service.ts:323-412` vs. `apps/api/src/marketplace/bookings.service.ts:343-355, 471-474`
- **Actual Behavior:** `OFFLINE` creates `ARRIVAL_RESERVED` and converts `GroupProgramRequest` to `CONVERTED`, but omits `QrVisitPass` creation and `payOnArrivalMaxActivePerCustomer` enforcement (QR pass changes were excluded from 10B-2A).
- **Impact:** An `OFFLINE` group booking cannot be checked in via QR gate pass until QR pass issuance is wired.
- **Correction:** Wire `QrVisitPass` issuance and `payOnArrivalMaxActivePerCustomer` check in Phase 10B-2B (or restrict `OFFLINE` until wired).
- **Blocks Phase 10B-2B:** Yes, if `OFFLINE` is exposed to customers.

### Medium Findings

#### M-1: `expireNoShowArrivalReservationsInTx` updates `Booking` and `availability_slots` without `farmdate` advisory locks
- **Location:** `apps/api/src/marketplace/booking-expiry.service.ts:131-161`
- **Actual Behavior:** Uses `booking.updateMany` + `availability_slots` update without acquiring `farmdate` locks or `FOR UPDATE SKIP LOCKED`.
- **Impact:** Potential row-lock contention with concurrent checkouts on the same date.
- **Correction:** Acquire `farmdate` lock or `SKIP LOCKED` pattern matching `expireStalePendingBookingsInTx`.
- **Blocks Phase 10B-2B:** No (mitigated by `graceHours` post-slot-end window).

### Low Findings

#### L-1: No DB-level partial unique index for active `GROUP_QUOTED` bookings per `groupProgramRequestId`
- **Location:** `apps/api/prisma/schema.prisma:987, 1022`
- **Actual Behavior:** Enforced in application code under `cust:<customerUserId>` advisory lock (`group-checkout.service.ts:170, 239`).
- **Correction:** Optional partial unique index on `bookings(group_program_request_id)` for active statuses as defense-in-depth.
- **Blocks Phase 10B-2B:** No.

#### L-2: `GroupCheckoutService` does not enforce `MAX_ACTIVE_HOLDS = 3`
- **Location:** `apps/api/src/marketplace/group-checkout.service.ts` vs. `apps/api/src/marketplace/bookings.service.ts:327-335`
- **Actual Behavior:** Standard bookings cap unpaid holds at 3; group checkout does not. (Mitigated because group requests require owner quotation + customer acceptance).
- **Blocks Phase 10B-2B:** No.

---

## 4. Lock Ordering Analysis

- **Group Checkout (`GroupCheckoutService.checkoutGroupProgramRequest`):**
  1. `pg_advisory_xact_lock(hashtext('cust:<customerUserId>'))` (`group-checkout.service.ts:170`)
  2. `BookingExpiryService.expireStalePendingBookingsInTx({ customerUserId })` (`group-checkout.service.ts:186`) -> if expiring a `GROUP_QUOTED` hold, `releaseGroupSlotsTx` acquires `farmdate:<farmId>:<dateIso>` in sorted ascending order.
  3. `GroupAvailabilityService.reserveGroupSlotsInTx` (`group-checkout.service.ts:295`) -> acquires `farmdate:<farmId>:<dateIso>` in sorted ascending order -> sweeps `expireStalePendingBookingsInTx` & `expireNoShowArrivalReservationsInTx` -> updates `availability_slots` & `group_program_slots`.
- **Standard Checkout (`BookingsService.createBooking`):**
  1. `pg_advisory_xact_lock(hashtext('cust:<customerUserId>'))` (`bookings.service.ts:246`)
  2. `pg_advisory_xact_lock(hashtext('farmdate:<farmId>:<slotDateIso>'))` (`bookings.service.ts:247`)
- **Result:** Standard checkout, group checkout, two concurrent group checkouts, and two concurrent releases all follow `cust -> farmdate (sorted ascending)`. No lock-order inversion exists between them. `expireStalePendingBookingsInTx` uses `FOR UPDATE SKIP LOCKED` (`booking-expiry.service.ts:61`), preventing cron vs. checkout deadlocks.

---

## 5. Idempotency Analysis

- `Booking.idempotencyKey` is `@unique` (`schema.prisma:966`).
- Checked pre-lock (`group-checkout.service.ts:77-90`), under `cust` lock (`172-183`), and on `P2002` catch (`434-456`).
- Cross-account or cross-booking reuse throws `409 ConflictException`.
- Distinct `idempotencyKey` while an active `PENDING_PAYMENT` hold exists for the same `groupProgramRequestId` reuses the existing hold (`reusedPendingCheckout: true`) without double-reserving seats (`239-268`).

---

## 6. Booking Lifecycle & Offline Analysis

- `ACCEPTED -> PENDING_PAYMENT -> EXPIRED -> ACCEPTED -> PENDING_PAYMENT`: Verified. `GroupProgramRequest` remains `ACCEPTED` while `PENDING_PAYMENT` is active; `expireStalePendingBookingsInTx` marks `Booking` `EXPIRED` and calls `releaseGroupSlotsTx`, allowing retry.
- `ACCEPTED -> ARRIVAL_RESERVED -> CONVERTED`: Converts immediately for `OFFLINE`, but lacks QR pass issuance and multi-day no-show release (Findings H-1, H-4).
- `ACCEPTED -> PENDING_PAYMENT -> CONFIRMED -> CONVERTED`: Ready for Phase 10B-2B integration in `BookingsService.settleCapturedPaymentInTx`.

---

## 7. Financial Correctness Analysis

- `totalPayablePaise = quotedTotalPaise`, `subtotalPaise = quotedTotalPaise`, `platformFeePaise = 0` (`group-checkout.service.ts:307-315`).
- Commission and payout tax use `Math.round((totalPayablePaise * bps) / 10_000)` and `farmerNetPaise = Math.max(0, totalPayablePaise - platformCommissionPaise - payoutTaxPaise)`, matching `calculateBookingAmounts` (`packages/shared/src/phase2.ts:758-762`) with zero double-deduction or negative net risk.

---

## 8. Multi-Day Reservation & Expiry/Release Coverage

| Path | Handles `GROUP_QUOTED` Multi-Day Slots? |
|---|---|
| `GroupAvailabilityService.reserveGroupSlotsInTx` | Yes (all dates in range, atomic rollback) |
| `BookingExpiryService.expireStalePendingBookingsInTx` | Yes (`releaseGroupSlotsTx`) |
| `BookingExpiryService.expireNoShowArrivalReservationsInTx` | **No** (Finding H-1) |
| `BookingsService.releaseFailedPaymentInTx` | **No** (Finding H-2) |
| `BookingsService.cancelBooking` | **No** (Finding H-2) |

---

## 9. Security & Schema Review

- `@RequireRoles('CUSTOMER')` enforced on `CustomerPhase3Controller` (`phase3.controller.ts:16`).
- Ownership verified (`request.customerUserId === customerUserId`, `403`).
- Zero client-supplied price fields in `checkoutGroupProgramSchema`.
- `Booking.groupProgramRequestId` uses `ON DELETE SET NULL`, so deleting a `GroupProgramRequest` cannot orphan/delete `Booking` or `Payment` financial history.

---

## 10. Test Quality & Missing Tests

- **Verified:** `group-checkout.integration.spec.ts` exercises real PostgreSQL concurrent checkouts, ownership `403`, `idempotentReplay`, `reusedPendingCheckout`, `BookingExpiryService` multi-day release + retry, `PAUSED` slot rejection, missing date rejection, Day 2 capacity failure rollback, and `platformFeePaise = 0`.
- **Missing Tests (to add in Phase 10B-2B):**
  1. `OFFLINE` (`ARRIVAL_RESERVED`) group checkout + no-show expiry multi-day release.
  2. Razorpay order creation, payment verification, webhook settlement -> `CONVERTED` + `QrVisitPass`.
  3. Payment failure (`releaseFailedPaymentInTx`) and cancellation (`cancelBooking`) multi-day release.
  4. Standard booking blocked on Day 2 of an active partial-capacity `GROUP_QUOTED` booking.

---

## 11. Recommended Correction Sequence (Phase 10B-2B)

1. Wire `releaseGroupSlotsTx` into `BookingsService.releaseFailedPaymentInTx`, `BookingsService.cancelBooking`, and `BookingExpiryService.expireNoShowArrivalReservationsInTx` for `bookingType === 'GROUP_QUOTED'`.
2. Add Day 2..N `GroupProgramSlot` conflict check to `BookingsService.createBooking`.
3. Wire `GroupCheckoutService` Razorpay order creation and `BookingsService.settleCapturedPaymentInTx` (`GroupProgramRequest -> CONVERTED` + `QrVisitPass` / `PartnerEarning`).
4. Add `QrVisitPass` + `payOnArrivalMaxActivePerCustomer` to `OFFLINE` group checkout (if `OFFLINE` is enabled for groups) and cover all new paths with PostgreSQL integration tests.
