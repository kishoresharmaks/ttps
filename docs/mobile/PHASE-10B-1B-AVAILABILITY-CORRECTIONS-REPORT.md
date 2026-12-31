# Phase 10B-1B Report — Availability Safety Corrections

## Summary
Implemented all four Phase 10B-1A availability safety corrections in `GroupAvailabilityService` without altering standard individual booking behavior or touching any excluded systems.

## Corrections Implemented

| Audit Finding | Implemented Correction | Files Changed |
|---|---|---|
| **Correction A (High):** `GroupAvailabilityService` omitted `'ARRIVAL_RESERVED'` when checking active conflicting bookings. | Added `'ARRIVAL_RESERVED'` alongside `'CONFIRMED'`, `'CHECKED_IN'`, `'COMPLETED'` (and non-expired `'PENDING_PAYMENT'`) in both `validateGroupSlotsForRange` and `reserveGroupSlotsInTx`. | `apps/api/src/marketplace/group-availability.service.ts` |
| **Correction B (Medium):** `releaseGroupSlotsInTx` read `reservedSeats > 0` before acquiring advisory locks, allowing concurrent double-release. | Read lightweight slot metadata (`id`, `slotId`, `farmId`, `slotDate`), acquire deterministic `farmdate:${farmId}:${dateIso}` advisory locks first, then atomically claim each `group_program_slots` row via `WITH target AS (... FOR UPDATE) UPDATE ... SET reserved_seats = 0 ... RETURNING t.id, t.reserved_seats` before decrementing `availability_slots`. | `apps/api/src/marketplace/group-availability.service.ts` |
| **Correction C (Medium):** `reserveGroupSlotsInTx` did not sweep expired-but-unswept `PENDING_PAYMENT` holds before checking conflicts/capacity. | Injected `BookingExpiryService` into `GroupAvailabilityService` and called `expireStalePendingBookingsInTx` + `expireNoShowArrivalReservationsInTx` per date inside `reserveGroupSlotsInTx` under `farmdate` locks. | `apps/api/src/marketplace/group-availability.service.ts` |
| **Correction D (Low):** `releaseGroupSlotsInTx` omitted `updated_at = NOW()` on `availability_slots`. | Added `updated_at = NOW()` to the `availability_slots` update while preserving `PAUSED` and `CANCELLED` statuses (`CASE WHEN status = 'FULL'::"SlotStatus" ... ELSE status END`). | `apps/api/src/marketplace/group-availability.service.ts` |

## Transaction & Locking Design
1. **Lock ordering:** `reserveGroupSlotsInTx` and `releaseGroupSlotsInTx` acquire `pg_advisory_xact_lock(hashtext('farmdate:<farmId>:<YYYY-MM-DD>'))` in ascending date order, matching `BookingsService.createBooking`.
2. **Atomic claim on release:** Using a `WITH target AS (... WHERE id = $1::uuid AND reserved_seats > 0 FOR UPDATE)` CTE ensures the pre-update `reserved_seats` value is captured atomically and `reserved_seats` is reset to `0` at most once across concurrent or repeated release calls.
3. **Rollback safety:** All mutations occur inside `tx: Prisma.TransactionClient`, rolling back both `group_program_slots.reserved_seats` and `availability_slots.booked_seats` if any step fails.

## Before / After Capacity Behavior
- **Before:** An `ARRIVAL_RESERVED` booking or an expired-but-unswept `PENDING_PAYMENT` hold could allow an inconsistent check or block a valid group reservation; concurrent release calls could double-decrement `availability_slots.booked_seats`; `updated_at` was not refreshed on release.
- **After:** `ARRIVAL_RESERVED` reliably blocks conflicting group validation/reservation; expired `PENDING_PAYMENT` holds are swept atomically under lock; concurrent/repeated releases decrement `booked_seats` exactly once; `PAUSED`/`CANCELLED` statuses remain intact; `updated_at` is updated.

## Test Coverage
- `apps/api/src/marketplace/group-availability.spec.ts` (5 unit tests): 72h expiry, invalid range/empty slots, missing date coverage, insufficient capacity, and `ARRIVAL_RESERVED` conflict check.
- `apps/api/src/marketplace/group-availability.integration.spec.ts` (5 PostgreSQL integration tests):
  1. Multi-day validation, concurrent reservation exclusion (`Promise.allSettled`), and release.
  2. Multi-day capacity failure rollback.
  3. `ARRIVAL_RESERVED` conflict protection with remaining capacity.
  4. Concurrent release idempotency (`Promise.all`), repeated release (`releasedCount === 0`), `PAUSED`/`CANCELLED` status preservation, `updated_at` refresh, and partial-failure rollback.
  5. Expired `PENDING_PAYMENT` sweep under lock vs. active `PENDING_PAYMENT` hold blocking.

## Remaining Phase 10B-2 Risks
- `BookingExpiryService`, `BookingsService.releaseFailedPaymentInTx`, and `BookingsService.cancelBooking` still release only `booking.slotId`; Phase 10B-2 must branch on `bookingType === 'GROUP_QUOTED'` to delegate to `releaseGroupSlotsInTx`.
- `BookingsService.createBooking` must also check active `GroupProgramSlot` reservations on Day 2..N for multi-day whole-farm exclusivity.

## Exclusions Confirmed
No changes were made to owner quotation UI/APIs, customer group checkout, Razorpay integration, group booking confirmation, QR passes, cancellation/refunds, standard booking multi-day integration, mobile app, web/portal apps, Trip Planner, or iOS configuration.
