# Phase 10B-1 Report — Schema and Availability Foundation

## Summary
Implemented the schema, forward-only Prisma migration, shared constants/helpers, and transactional multi-day availability reservation/release foundation for Group Custom Quotation Checkout.

## Changes Implemented

### 1. Shared (`@ttps/shared`)
- `packages/shared/src/phase2.ts`:
  - Added `GROUP_QUOTE_VALIDITY_HOURS = 72` and `BOOKING_TYPES = ['STANDARD', 'GROUP_QUOTED'] as const` (`BookingType`).
  - Added `computeGroupQuoteExpiry(issuedAt = new Date())` (returns `issuedAt + 72 hours` UTC).
  - Added `enumerateDatesInRange(startIso, endIso)` (enumerates inclusive `YYYY-MM-DD` dates in `[startIso, endIso]`, returning `[]` for invalid/reversed ranges).
- `packages/shared/src/phase2.test.ts`:
  - Added unit tests for `GROUP_QUOTE_VALIDITY_HOURS`, `BOOKING_TYPES`, `computeGroupQuoteExpiry`, and `enumerateDatesInRange`.

### 2. Prisma Schema & Forward Migration (`@ttps/api`)
- `apps/api/prisma/schema.prisma`:
  - Added `enum BookingType { STANDARD, GROUP_QUOTED }`.
  - Added `bookingType BookingType @default(STANDARD) @map("booking_type")` on `Booking` (keeping `experienceId` and `slotId` non-nullable).
  - Added `quoteExpiresAt DateTime? @map("quote_expires_at")` and `slots GroupProgramSlot[]` on `GroupProgramRequest`.
  - Added `model GroupProgramSlot` (`@@map("group_program_slots")`) with `groupProgramRequestId`, `slotId`, `farmId`, `slotDate @db.Date`, `reservedSeats @default(0)`, `@@unique([groupProgramRequestId, slotId])`, `@@index([slotId])`, and `@@index([farmId, slotDate])`.
  - Added `groupProgramSlots GroupProgramSlot[]` on `AvailabilitySlot` and `Farm`.
- `apps/api/prisma/migrations/20261218113500_group_quoted_booking_and_slots/migration.sql`:
  - Forward-only additive migration (`CREATE TYPE "BookingType"`, `ALTER TABLE "bookings"`, `ALTER TABLE "group_program_requests"`, `CREATE TABLE "group_program_slots"` with indexes and foreign keys).

### 3. Transactional Availability Service (`@ttps/api`)
- `apps/api/src/marketplace/group-availability.service.ts` (`GroupAvailabilityService`, registered and exported in `MarketplaceModule`):
  - `computeQuoteExpiresAt(issuedAt?)`: server-side 72-hour quote expiry calculation.
  - `validateGroupSlotsForRange(tx, input)`: verifies farm ownership, active experience, `OPEN` slot status, `[preferredStartDate, preferredEndDate]` bounds, complete date coverage across all dates in range, remaining seat capacity, and no conflicting active bookings.
  - `reserveGroupSlotsInTx(tx, input)`: acquires deterministic sorted `pg_advisory_xact_lock(hashtext('farmdate:<farmId>:<YYYY-MM-DD>'))` locks, verifies no active booking conflicts, atomically increments `availability_slots.booked_seats` (transitioning `OPEN -> FULL` when full), and updates `group_program_slots.reserved_seats` (rolling back the entire transaction on any capacity or conflict failure).
  - `releaseGroupSlotsInTx(tx, groupProgramRequestId)`: acquires deterministic sorted advisory locks, atomically decrements `booked_seats` with `GREATEST(0, ...)`, reopens `FULL -> OPEN` slots when below capacity, and resets `reserved_seats = 0`.
- `apps/api/src/marketplace/group-availability.spec.ts` & `apps/api/src/marketplace/group-availability.integration.spec.ts`:
  - Unit tests and PostgreSQL integration tests covering 72-hour expiry, missing-date rejection, multi-day capacity rollback, concurrent reservation exclusion (`Promise.allSettled`), and atomic slot release.

## Strict Scope Exclusions Preserved
- No owner quotation UI, customer group checkout endpoint, Razorpay order/webhook changes, group booking confirmation workflow, QR pass issuance changes, or cancellation/refund changes were implemented in this phase.
