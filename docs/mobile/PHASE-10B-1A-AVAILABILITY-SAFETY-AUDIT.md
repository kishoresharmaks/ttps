# Phase 10B-1A — Final Availability Safety Audit

**Mode:** Read-Only Audit  
**Scope:** Phase 10B-1 Schema, Migration, Shared Helpers, and `GroupAvailabilityService` vs. Existing Booking/Slot Concurrency & Lifecycle

---

## Executive Summary

The Phase 10B-1 foundation is structurally sound on advisory lock key alignment, multi-day transactional rollback, and additive forward-only migration safety. However, **5 concrete safety gaps** (2 High, 2 Medium, 1 Low) were identified that must be addressed before or during Phase 10B-2 wiring:

1. **HIGH:** `GroupAvailabilityService` omits `'ARRIVAL_RESERVED'` when checking active conflicting bookings.
2. **HIGH (Phase 10B-2 Integration Hazard):** Existing expiry, failed-payment release, and cancellation paths only release a single `booking.slotId` and do not yet branch on `bookingType === 'GROUP_QUOTED'`, creating single-day leak or double-release risks once `GROUP_QUOTED` bookings are created.
3. **MEDIUM:** `releaseGroupSlotsInTx` queries `reservedSeats > 0` before acquiring advisory locks, allowing two concurrent release calls to double-decrement `availability_slots.booked_seats`.
4. **MEDIUM:** `BookingsService.createBooking` only checks `Booking.slotDate = slot.slotDate` and `availability_slots.status = 'OPEN'`; if a `GROUP_QUOTED` booking reserves fewer seats than `total_capacity` on Day 2..N, standard bookings on Day 2..N are not blocked by `Booking.slotDate` alone.
5. **LOW:** `releaseGroupSlotsInTx` omits `updated_at = NOW()` on `availability_slots` and reopens any `FULL` slot with `booked_seats < total_capacity` (assuming `FULL` always means seat-exhausted); `validateGroupSlotsForRange` also permits multiple distinct slots on the same date.

---

## 1. Standard vs. Group Booking Lock Compatibility

### Evidence
- **Standard booking lock:** `apps/api/src/marketplace/bookings.service.ts:246-247`
  ```ts
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cust:${customerUserId}`}))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${dto.farmId}:${slotDateIso}`}))`;
  ```
- **Group reservation lock:** `apps/api/src/marketplace/group-availability.service.ts:52-61, 200-201`
  ```ts
  const uniqueSorted = [...new Set(dateIsos)].sort();
  for (const dateIso of uniqueSorted) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${farmId}:${dateIso}`}))`;
  }
  ```

### Analysis
- **Lock Key Compatibility:** Both services hash the exact same key format (`farmdate:${farmId}:${dateIso}`). Group reservations sort `dateIso` ascending, preventing lock-order deadlocks between overlapping multi-day group reservations and single-day standard bookings.
- **Customer Lock Ordering (Note for Phase 10B-2):** `BookingsService.createBooking` acquires `cust:${customerUserId}` *before* `farmdate:...`. When Phase 10B-2 adds the customer group checkout endpoint, it must acquire `cust:${customerUserId}` *before* calling `reserveGroupSlotsInTx` (which acquires `farmdate:...`) to preserve strict lock hierarchy.

### Findings
- **[HIGH] Missing `'ARRIVAL_RESERVED'` in Group Active-Booking Conflict Check**
  - **Location:** `apps/api/src/marketplace/group-availability.service.ts:162-165, 210-213` vs. `apps/api/src/marketplace/bookings.service.ts:280-283` and `apps/api/src/marketplace/experience-slots.service.ts:210, 676`.
  - **Detail:** `BookingsService` and `ExperienceSlotsService` treat `'ARRIVAL_RESERVED'` (Pay on Arrival) as an active date-holding booking status. `GroupAvailabilityService` only checks `['CONFIRMED', 'CHECKED_IN', 'COMPLETED']` and non-expired `'PENDING_PAYMENT'`. If an `ARRIVAL_RESERVED` booking exists on a farm-date with remaining seat capacity, `validateGroupSlotsForRange` and `reserveGroupSlotsInTx` would not reject it.
- **[MEDIUM] Stale Unpaid Holds Not Swept Before Group Reservation**
  - **Location:** `apps/api/src/marketplace/bookings.service.ts:265-271` vs. `apps/api/src/marketplace/group-availability.service.ts:179-222`.
  - **Detail:** `BookingsService` calls `expireStalePendingBookingsInTx` and `expireNoShowArrivalReservationsInTx` under lock before checking slot capacity, whereas `reserveGroupSlotsInTx` relies on the 1-minute cron sweep. An expired-but-unswept hold can temporarily block a group reservation with `ConflictException` until the cron runs.

---

## 2. Capacity Accounting Analysis

### Evidence
- Standard booking increment: `apps/api/src/marketplace/bookings.service.ts:379-395`
- Standard failed-payment release: `apps/api/src/marketplace/bookings.service.ts:742-749`
- Standard cancellation release: `apps/api/src/marketplace/bookings.service.ts:1825-1832`
- Expiry cron / inline sweep release: `apps/api/src/marketplace/booking-expiry.service.ts:97-110, 156`
- Group reservation & release: `apps/api/src/marketplace/group-availability.service.ts:240-264, 305-323`

### Analysis
- Within `GroupAvailabilityService` itself, `reserveGroupSlotsInTx` checks `if (gs.reservedSeats > 0) throw new ConflictException(...)` (`group-availability.service.ts:231-233`), atomically increments `availability_slots.booked_seats` by `input.estimatedGuests`, and records `group_program_slots.reserved_seats = input.estimatedGuests`.
- `releaseGroupSlotsInTx` uses `GREATEST(0, booked_seats - ${gs.reservedSeats})` (`group-availability.service.ts:309`), preventing negative `booked_seats`.

### Findings
- **[HIGH] Existing Single-Slot Release Paths Do Not Handle `GROUP_QUOTED` Multi-Day Bookings (Phase 10B-2 Blocker)**
  - **Locations:**
    - `apps/api/src/marketplace/booking-expiry.service.ts:97-110, 156`
    - `apps/api/src/marketplace/bookings.service.ts:742-749` (`releaseFailedPaymentInTx`)
    - `apps/api/src/marketplace/bookings.service.ts:1825-1832` (`cancelBooking`)
  - **Detail:** All three paths decrement `booking.guestCount` solely from `booking.slotId`. Once `GROUP_QUOTED` bookings exist in Phase 10B-2:
    - Running the existing single-slot release on a multi-day `GROUP_QUOTED` booking would leave Day 2..N `availability_slots.booked_seats` and `group_program_slots.reserved_seats` unreleased.
    - Calling `releaseGroupSlotsInTx` *in addition* to the single-slot release would double-decrement `booking.slotId`.
- **[MEDIUM] Multi-Day Whole-Farm Exclusivity Gap for Standard Bookings on Day 2..N**
  - **Location:** `apps/api/src/marketplace/bookings.service.ts:276-284`
  - **Detail:** Standard booking exclusivity queries `Booking.slotDate = slot.slotDate`. Because `Booking` has a single `slotDate` (Day 1), a standard booking on Day 2 of an active `GROUP_QUOTED` booking would not match `Booking.slotDate`. If the group's `estimatedGuests < totalCapacity`, Day 2's `AvailabilitySlot` would still be `'OPEN'`, allowing a standard booking on Day 2 unless `BookingsService` also checks active `GroupProgramSlot` reservations for `(farmId, slotDate)`.

---

## 3. Slot Status Restoration Risks

### Evidence
- `apps/api/src/marketplace/group-availability.service.ts:306-317`:
  ```sql
  UPDATE availability_slots
  SET
    booked_seats = GREATEST(0, booked_seats - ${gs.reservedSeats}),
    status = CASE
      WHEN status = 'FULL'::"SlotStatus"
        AND GREATEST(0, booked_seats - ${gs.reservedSeats}) < total_capacity
      THEN 'OPEN'::"SlotStatus"
      ELSE status
    END
  WHERE id = ${gs.slotId}::uuid
  ```
- `apps/api/src/marketplace/experience-slots.service.ts:347-415, 564-567`: Slots can be `OPEN`, `FULL`, `PAUSED`, or `CANCELLED`.

### Analysis
- `PAUSED` and `CANCELLED` slots are safely preserved by `ELSE status` because `status = 'FULL'` is false.
- **Finding [LOW]:** `releaseGroupSlotsInTx` matches `bookings.service.ts` in reopening `FULL -> OPEN` whenever `booked_seats < total_capacity` (and `experience-slots.service.ts:566` only auto-sets `FULL` when `bookedSeats > 0 && nextTotalCapacity <= bookedSeats`). However, `group-availability.service.ts:307-317` omits `updated_at = NOW()` (unlike `bookings.service.ts:747, 1830` and `booking-expiry.service.ts:107`).

---

## 4. Release Idempotency & Concurrency Analysis

### Evidence
- `apps/api/src/marketplace/group-availability.service.ts:282-326`

### Findings
- **[MEDIUM] Non-Atomic Pre-Lock Read in `releaseGroupSlotsInTx` Enables Concurrent Double-Release**
  - **Location:** `apps/api/src/marketplace/group-availability.service.ts:286-323`
  - **Detail:** `releaseGroupSlotsInTx` reads `groupProgramSlot` rows (`where: { groupProgramRequestId, reservedSeats: { gt: 0 } }`) **before** calling `lockFarmDatesInOrder` (lines 299–303). Two concurrent transactions calling `releaseGroupSlotsInTx` for the same `groupProgramRequestId` can both read `reservedSeats = 20`, serialize on the advisory lock, and both execute `booked_seats - 20`, double-decrementing `availability_slots.booked_seats`.
  - **Partial Failure Safety:** Because all updates run inside `tx: Prisma.TransactionClient`, any failure mid-loop rolls back the entire transaction cleanly.

---

## 5. Multi-Day Coverage Analysis

### Evidence
- `packages/shared/src/phase2.ts:29-40` (`enumerateDatesInRange`)
- `apps/api/src/marketplace/group-availability.service.ts:63-177, 179-280`

### Analysis
- **Inclusive date-range & timezone:** `enumerateDatesInRange` steps in UTC milliseconds (`86_400_000`) between `YYYY-MM-DDT00:00:00.000Z` bounds, matching PostgreSQL `@db.Date` without local-timezone or DST drift.
- **Duplicate `slotIds`:** Deduplicated via `new Set(input.slotIds)` (`group-availability.service.ts:79`).
- **Missing / out-of-range dates:** Rejected with `BadRequestException` (`group-availability.service.ts:123-127, 148-153, 236-238, 269-274`).
- **Capacity & atomic rollback:** Verified by PostgreSQL integration test (`group-availability.integration.spec.ts`) that a failure on Day 2 rolls back Day 1 (`bookedSeats` remains `0`).
- **Finding [LOW] — Multiple Slots on the Same Date:** `validateGroupSlotsForRange` allows multiple distinct `slotIds` on the same `slotDateIso` (`coveredDates.add(slotDateIso)`). If business rules require at most 1 slot per date for a group quotation, add an explicit duplicate-date check.

---

## 6. Migration & Compatibility Analysis

### Evidence
- `apps/api/prisma/migrations/20261218113500_group_quoted_booking_and_slots/migration.sql` (lines 1–39)
- `apps/api/prisma/schema.prisma` (`Booking`, `GroupProgramRequest`, `GroupProgramSlot`, `BookingType`)

### Verification
- **Forward-only & additive:** Contains only `CREATE TYPE "BookingType"`, `ALTER TABLE "bookings" ADD COLUMN "booking_type" "BookingType" NOT NULL DEFAULT 'STANDARD'`, `ALTER TABLE "group_program_requests" ADD COLUMN "quote_expires_at" TIMESTAMP(3)`, `CREATE TABLE "group_program_slots"`, indexes, and foreign keys. Zero destructive statements.
- **Existing bookings:** Retain `booking_type = 'STANDARD'` via column default; `experience_id` and `slot_id` remain `NOT NULL`.
- **Constraints:** `@@unique([groupProgramRequestId, slotId])` prevents duplicate slot links per request; `ON DELETE CASCADE` from `group_program_requests` and `ON DELETE RESTRICT` from `availability_slots` and `farms` are properly defined.
- **Environment:** Applied only to the local test PostgreSQL database; no production database was modified.

---

## 7. Recommended Corrections (Before / During Phase 10B-2)

1. **`group-availability.service.ts:163, 211` (High):** Add `'ARRIVAL_RESERVED'` to the active booking status filter:
   ```ts
   { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } }
   ```
2. **`group-availability.service.ts:286-323` (Medium):** Make `releaseGroupSlotsInTx` conditionally claim each `group_program_slots` row atomically **under lock** before decrementing `availability_slots`:
   ```sql
   UPDATE group_program_slots
   SET reserved_seats = 0
   WHERE id = $1::uuid AND reserved_seats > 0
   RETURNING slot_id, reserved_seats
   ```
   Only decrement `availability_slots` when `RETURNING` yields a row (and include `updated_at = NOW()`).
3. **`bookings.service.ts` & `booking-expiry.service.ts` (High — Phase 10B-2):**
   - Branch on `booking.bookingType === 'GROUP_QUOTED'` in `BookingExpiryService`, `releaseFailedPaymentInTx`, and `cancelBooking` so they delegate exclusively to `GroupAvailabilityService.releaseGroupSlotsInTx(tx, groupProgramRequestId)` instead of single-slot `booking.slotId` release.
   - In `BookingsService.createBooking`, also reject if an active `GroupProgramSlot` (linked to a `QUOTED`/`ACCEPTED`/`BOOKED` request or active `GROUP_QUOTED` booking) holds `(dto.farmId, slot.slotDate)`.
   - Call `BookingExpiryService.expireStalePendingBookingsInTx` inside `reserveGroupSlotsInTx` under the `farmdate` locks.
