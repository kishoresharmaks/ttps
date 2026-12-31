# Phase 10B-2C Report — Owner Group Quotation UI/API Integration

## 1. Owner Quotation Workflow
- **`Phase3Service.respondGroupRequest` (`apps/api/src/marketplace/phase3.service.ts`):**
  - Acquires `FOR UPDATE` row lock on `group_program_requests`, verifies farm ownership (`farm.farmerUserId === actor.userId` or `ADMIN`), and requires `REQUESTED` status for `QUOTE` (or `REQUESTED | QUOTED` for `DECLINE`).
  - Validates `slotIds` via `GroupAvailabilityService.validateGroupSlotsForRange`, creates `GroupProgramSlot` records (`reservedSeats: 0`), computes `quoteExpiresAt` server-side via `computeGroupQuoteExpiry` (72 hours), sets `quotedTotalPaise`, and atomically transitions `REQUESTED -> QUOTED`.
  - On `DECLINE`, calls `releaseGroupSlotsTx(tx, requestId)` and transitions atomically to `DECLINED`.
- **`OwnerBookingManager.tsx` (`apps/portal/src/components/OwnerBookingManager.tsx`):**
  - Displays group requests with status badges, guest counts, requested date range, and requirements.
  - Filters eligible `OPEN` farm slots matching the requested date range and guest capacity, tracks date coverage (`enumerateDatesInRange`), requires an explicit confirmation step (`Review & Quote` -> `Confirm & Send 72h Quote`), and allows declining `REQUESTED` or withdrawing `QUOTED` requests.

## 2. Slot Selection, Validation & Reservation Behavior
- **Validation:** `GroupAvailabilityService.validateGroupSlotsForRange` (`group-availability.service.ts`) rejects duplicate `slotIds`, wrong-farm slots, inactive experiences, non-`OPEN` slots, out-of-range dates, missing date coverage, insufficient remaining capacity, and active booking conflicts.
- **Reservation Lifecycle:** Slots are validated and linked (`reservedSeats: 0`) at `QUOTED` issuance, and atomically reserved (`reservedSeats = estimatedGuests`) at `GroupCheckoutService.checkoutGroupProgramRequest` so capacity is never reserved twice and unaccepted/expired/declined quotes do not lock seats.

## 3. Customer Quotation Experience, Acceptance, Decline & Checkout
- **Backend (`Phase3Service` & `CustomerPhase3Controller`):**
  - `listCustomerGroupRequests` and `listOwnerGroupRequests` include `farm`, `slots` (with experience & slot times), `convertedBooking`, and latest `checkoutBookings`.
  - `acceptGroupQuote` enforces customer ownership, `QUOTED` status, and `quoteExpiresAt > now` (`409 GROUP_QUOTE_EXPIRED`).
  - Added `POST /customer/group-program-requests/:id/decline` (`declineGroupQuote`) allowing customers to decline unexpired `QUOTED` requests (or `ACCEPTED` requests with no active booking), releasing any slots and recording `GROUP_PROGRAM_QUOTE_DECLINED` in `AuditLog`.
- **Customer Web (`apps/web/src/components/CustomerPhase3Workspace.tsx`):**
  - Shows farm name, program type, guest count, date range, reserved schedule breakdown, all-inclusive quote amount, 72h validity/expired badge, **Accept quote** / **Decline quote**, and **Proceed to Group Checkout** (`POST /customer/group-program-requests/:id/checkout`) with My Bookings link.
- **Customer Android Mobile (`apps/mobile/src/mobile-api.ts`, `apps/mobile/src/screens/GroupsAndRewardsScreen.tsx`):**
  - Shows farm name, all-inclusive quote, 72h expiry / expired state, slot breakdown, **Accept Quote** / **Decline Quote**, and **Proceed to Payment** / **Resume Payment** calling `checkoutCustomerGroupRequest` (`RAZORPAY`) and navigating directly to `BookingHoldScreen` for native Android Razorpay checkout.
  - Preserves Group Programs and Visit Points (Loyalty) tabs without restoring the removed Trips tab.

## 4. DTOs & Validation (`packages/shared/src/phase2.ts`)
- Updated `respondGroupProgramRequestSchema` (`.strict()`, requires `slotIds` and `quotedTotalPaise` on `QUOTE`, rejects client-supplied `quoteExpiresAt`).
- Made `checkoutGroupProgramSchema` `.strict()` (rejects client-supplied booking prices).
- Added `declineGroupProgramRequestSchema`.

## 5. Files Changed
- `packages/shared/src/phase2.ts`
- `packages/shared/src/phase2.test.ts`
- `apps/api/src/marketplace/group-availability.service.ts`
- `apps/api/src/marketplace/phase3.service.ts`
- `apps/api/src/marketplace/phase3.controller.ts`
- `apps/api/src/marketplace/phase3.spec.ts`
- `apps/api/src/marketplace/marketplace.integration.spec.ts`
- `apps/api/src/marketplace/group-checkout.integration.spec.ts`
- `apps/portal/src/components/OwnerBookingManager.tsx`
- `apps/web/src/components/CustomerPhase3Workspace.tsx`
- `apps/mobile/src/mobile-api.ts`
- `apps/mobile/src/screens/GroupsAndRewardsScreen.tsx`

## 6. Database Migrations
- None required in Phase 10B-2C.

## 7. Verification Results
- `pnpm --filter @ttps/shared build` & `pnpm --filter @ttps/shared test`: **Exit code 0** (2 files, 18 tests passed)
- `pnpm --filter @ttps/api lint`: **Exit code 0**
- `pnpm --filter @ttps/api typecheck`: **Exit code 0**
- `pnpm --filter @ttps/api test`: **Exit code 0** (11 files, 35 unit tests passed, including `phase3.spec.ts`)
- `pnpm --filter @ttps/api run test:db`: **Exit code 0** (16 files, 27 PostgreSQL integration tests passed, including `group-checkout.integration.spec.ts` and `marketplace.integration.spec.ts`)
- `pnpm --filter @ttps/portal lint` & `typecheck`: **Exit code 0**
- `pnpm --filter @ttps/web lint` & `typecheck`: **Exit code 0** (0 errors, 4 pre-existing `<img>` warnings in `LandingShowcase.tsx`)
- `pnpm --filter @ttps/mobile lint`, `typecheck` & `test`: **Exit code 0** (9 files, 34 tests passed)

## 8. Known Limitations & Phase 10B-2D Remaining Work
- Phase 10B-2D: Final end-to-end Android/web QA, production build/export verification, and any remaining mobile/web UI polish.
