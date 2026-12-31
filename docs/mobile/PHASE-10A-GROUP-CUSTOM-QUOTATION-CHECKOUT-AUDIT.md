# PHASE 10A — Group Custom Quotation Checkout Backend Audit (READ-ONLY)

**Date:** 2026-12-18  
**Workspace Root:** `d:\cllient\ttps\project` (`ttps-monorepo`)  
**Mode:** Strictly Read-Only Audit (zero code, schema, migration, or dependency changes).

---

## 1. Executive Summary

- **Current Gap:** `GroupProgramRequest` supports enquiry (`REQUESTED`), host quote/decline (`QUOTED` / `DECLINED`), customer acceptance (`ACCEPTED`), and manual linking (`CONVERTED` via `POST /customer/group-program-requests/:id/bookings/:bookingId`). Because `linkGroupBooking` requires `booking.totalPayablePaise === request.quotedTotalPaise` while `POST /customer/bookings` strictly prices `experience.pricePerPersonPaise * guestCount + platformFeePaise`, **customers cannot pay a custom or discounted host quotation**.
- **Recommendation:** **Option A — Dedicated Group Booking Checkout** (`POST /customer/group-program-requests/:id/checkout`) that reads `request.quotedTotalPaise` strictly server-side, creates a `Booking` + `Payment` (and Razorpay order) inside an idempotent locked transaction, and reuses 100% of existing Razorpay checkout, verification, webhook, QR pass, cancellation, refund, and expiry infrastructure.

---

## 2. Current Group Program Workflow

Inspected `GroupProgramRequest` (`schema.prisma:1217-1240`), `Phase3Service` (`phase3.service.ts:16-69`), `CustomerPhase3Controller` (`phase3.controller.ts:21-28`), `OwnerGroupProgramsController` (`phase3.controller.ts:42-52`), `OwnerBookingManager.tsx` (`173, 310`), `GroupsAndRewardsScreen.tsx`, and `marketplace.integration.spec.ts` (`1162-1190`):

1. **Enquiry (`POST /customer/group-program-requests`):** Customer submits `farmId`, `programType` (`SCHOOL|CORPORATE|COMMUNITY`), `preferredStartDate`, `preferredEndDate`, `estimatedGuests`, `requirements?`. Validates farm is `PUBLISHED`, district `LIVE`, and `groupVisitSuitable === true`.
2. **Host Quote / Decline (`POST /owner/farms/group-program-requests/:id/respond`):** Validates `farm.farmerUserId === actor.userId` (or `ADMIN`). Atomic conditional `updateMany` where `status = 'REQUESTED'` prevents double-quoting; sets `QUOTED` (`quotedTotalPaise`, `hostNotes`) or `DECLINED`.
3. **Customer Accept (`POST /customer/group-program-requests/:id/accept`):** Atomic conditional `updateMany` where `customerUserId = userId AND status = 'QUOTED'` → `ACCEPTED`. Prevents repeated acceptance or cross-customer accept (`409`).
4. **Manual Booking Link (`POST /customer/group-program-requests/:id/bookings/:bookingId`):** Requires `ACCEPTED`, `convertedBookingId: null`, `booking.customerUserId === userId`, `booking.farmId === request.farmId`, `booking.guestCount >= request.estimatedGuests`, `booking.totalPayablePaise === request.quotedTotalPaise`, `booking.status IN ('CONFIRMED','CHECKED_IN','COMPLETED')`, and at least 1 `CAPTURED` payment.
5. **Missing Safeguards Identified:**
   - No `quoteExpiresAt` on `GroupProgramRequest`.
   - `quotedTotalPaise` is not snapshotted onto a dedicated checkout/booking until manual link.
   - No direct custom-quote checkout endpoint.

---

## 3. Existing Booking Architecture (`BookingsService`)

Inspected `createBooking` (`bookings.service.ts:141-508`), `BookingExpiryService`, and `packages/shared/src/phase2.ts`:

- `POST /customer/bookings` validates `createBookingSchema` (`farmId`, `experienceId`, `slotId`, `guestCount`, `idempotencyKey`, `provider`, `guestNotes?`).
- Enforces: idempotency replay, `todayInIndia()` past-date check, advisory locks on `customer` and `farm:slotDate`, whole-farm date exclusivity (`bookings_active_farm_date_uidx`), `MAX_ACTIVE_HOLDS = 3`, `REHOLD_COOLDOWN_MINUTES = 30`, `BOOKING_HOLD_MINUTES = 15`, atomic `availability_slots` seat deduction, and `computeBookingAmounts` (commission bps, payout tax bps, platform fee, farmer net).
- **Reusable:** Expiry sweeper (`BookingExpiryService`), `getRazorpayCheckoutSession`, `verifyRazorpayPayment`, `handlePaymentWebhook`, `QrVisitPass` issuance, `cancelBooking`, `Refund`, and `PartnerEarning`.
- **Incompatible as-is:** `createBooking` hardcodes `unitPricePaise = experience.pricePerPersonPaise` and `subtotalPaise = unitPricePaise * guestCount`, and requires a pre-existing `AvailabilitySlot` + `Experience`.

---

## 4. Razorpay Payment Lifecycle (`BookingsService` & `PaymentGatewayRegistry`)

- **Order Creation:** `PaymentGatewayRegistry.createOrder` creates a Razorpay order for `amountPaise` (`INR`) before DB transaction commit (`Payment` row stores `providerOrderId`, `idempotencyKey: ${key}:pay`, `amountPaise`, `status: 'CREATED'`).
- **Client Checkout Session:** `POST /customer/bookings/:id/razorpay/checkout` returns `{ mode: 'RAZORPAY', keyId, orderId, amountPaise, currency, bookingCode, expiresAt }` (no secrets).
- **Signature Verification:** `POST /customer/bookings/:id/razorpay/verify` verifies `x-razorpay`/HMAC signature server-side (`RAZORPAY_KEY_SECRET`), checks `orderId` match and ownership, and calls `settleCapturedPaymentInTx` (sets `Payment.status = 'CAPTURED'`, `Booking.status = 'CONFIRMED'`, issues `QrVisitPass`).
- **Webhooks:** `POST /public/webhooks/payments/razorpay` verifies `x-razorpay-signature` against `rawBody` (`RAZORPAY_WEBHOOK_SECRET`), deduplicates via `PaymentWebhookEvent` unique `(provider, eventId)`, and protects captured payments from late failure events.
- **Distinguishing Group vs. Individual:** Currently `Payment` has no `paymentContext` field, but `Booking.groupProgramRequest` (`GroupProgramRequest.convertedBookingId`) links them; adding an optional `bookingType` (`STANDARD | GROUP_QUOTED`) on `Booking` (or checking `groupProgramRequest`) distinguishes them cleanly without inventing new `PaymentStatus` enums.

---

## 5. Database Relationship Analysis (`schema.prisma`)

- `Booking` (lines 956–1014) currently requires **non-nullable** `experienceId` (`@db.Uuid`) and **non-nullable** `slotId` (`@db.Uuid`), plus `unitPricePaise`, `subtotalPaise`, `farmerNetPaise`, `totalPayablePaise`.
- `GroupProgramRequest` (lines 1217–1240) has `convertedBookingId String? @unique` pointing to `Booking`.
- **Key Constraint:** Because `Booking.experienceId` and `Booking.slotId` are `NOT NULL`, a custom group booking must **either** (a) make `experienceId`/`slotId` nullable for `GROUP_QUOTED` bookings (keeping `slotDate = preferredStartDate` and `guestCount = estimatedGuests`), **or** (b) require the host/system to attach an `experienceId`/`slotId` when quoting.

---

## 6. Architecture Option Comparison

| Dimension | Option A: Dedicated Group Checkout (`POST /customer/group-program-requests/:id/checkout`) | Option B: Extend `POST /customer/bookings` | Option C: Pricing Override Flag on `POST /customer/bookings` |
| :--- | :--- | :--- | :--- |
| **Security** | High: strictly reads `request.quotedTotalPaise` server-side; isolated auth & state checks | Medium: branches inside individual booking transaction | Low/Risky: override paths risk price bypass |
| **Regression Risk** | Low: individual `POST /customer/bookings` untouched | Medium: touches core slot/seat/date exclusivity code | High: alters core pricing path |
| **Data Integrity** | High: 1:1 lock on `group:${requestId}` + `idempotencyKey` | Medium: complex dual validation | Low: `unitPricePaise` semantics break |
| **Recommendation** | **RECOMMENDED** | Not recommended | Not recommended |

---

## 7. Recommended Implementation Architecture (Option A)

1. Customer accepts host quote (`status = 'ACCEPTED'`).
2. Customer calls `POST /customer/group-program-requests/:id/checkout` with `{ idempotencyKey, provider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE' }`.
3. Server acquires advisory lock on `group:${requestId}` + `customer:${userId}`, verifies `customerUserId === userId`, `status === 'ACCEPTED'`, `quotedTotalPaise > 0`, and quote not expired (`quoteExpiresAt`).
4. If an active `PENDING_PAYMENT` booking already exists for this request (`activeBookingId` or `convertedBookingId` pending), return it idempotently instead of creating a second order.
5. Otherwise, create Razorpay order for `request.quotedTotalPaise` (outside DB tx), then inside `prisma.$transaction` create `Booking` (`totalPayablePaise = request.quotedTotalPaise`, commission/tax calculated from `PlatformCommercialConfig` / partner override) and `Payment` (`amountPaise = request.quotedTotalPaise`, `status: 'CREATED'`), and link to `GroupProgramRequest` (setting `CONVERTED` only upon `CAPTURED` settlement or `ARRIVAL_RESERVED`, or linking `convertedBookingId` at checkout and marking `CONVERTED` on settlement).
6. Mobile/Web then runs the **exact existing** `POST /customer/bookings/:id/razorpay/checkout` → native SDK → `POST /customer/bookings/:id/razorpay/verify` + webhook reconciliation!

---

## 8. Required Schema / API Changes (For Phase 10B)

- **Schema (`schema.prisma` + forward migration):**
  - On `Booking`: add `bookingType BookingType @default(STANDARD)` (`STANDARD | GROUP_QUOTED`), and either make `experienceId`/`slotId` nullable OR define host slot selection during quote.
  - On `GroupProgramRequest`: add `quoteExpiresAt DateTime?` and `quotedCommissionBps Int?` (or compute at checkout).
- **Shared (`packages/shared/src/phase2.ts`):** Add `groupCheckoutSchema` (`idempotencyKey`, `provider`).
- **API (`Phase3Service` & `CustomerPhase3Controller`):** Add `POST /customer/group-program-requests/:id/checkout`, and update `settleCapturedPaymentInTx` / `BookingExpiryService` to transition linked `GroupProgramRequest` to `CONVERTED` on payment capture (and reopen/keep `ACCEPTED` if unpaid hold expires!).

---

## 9. Security and Transaction Requirements

- Server-authoritative `request.quotedTotalPaise` only (ignore any client amount).
- Ownership check (`request.customerUserId === actor.userId`).
- Advisory lock `group:${requestId}` + unique `idempotencyKey` preventing concurrent duplicate orders.
- Immutable quote once `ACCEPTED` (owner cannot re-quote after `REQUESTED`).
- Razorpay order creation outside DB transaction; atomic `Booking` + `Payment` + `AuditLog` inside DB transaction.
- Existing `verifyRazorpayPayment` and raw-body `handlePaymentWebhook` handle signature verification, duplicate webhooks, and out-of-order events.
- Existing `cancelBooking` / `Refund` handles group booking cancellation and refund proportionally.

---

## 10. Test Plan (For Phase 10B)

PostgreSQL integration + unit tests covering:
1. Valid `ACCEPTED` quotation checkout (`RAZORPAY` / `SANDBOX` / `OFFLINE`) creating `Booking` + `Payment` with exact `quotedTotalPaise`.
2. Rejecting `REQUESTED`, `QUOTED`, `DECLINED`, `CONVERTED`, expired quote, and wrong customer (`403`/`409`).
3. Rejecting unauthorized owner quote/modify after `REQUESTED`.
4. Client price tampering ignored (server uses `quotedTotalPaise`).
5. Idempotent replay & concurrent `Promise.all` checkout on same `GroupProgramRequest` producing at most 1 active `Booking`/`Payment`.
6. Razorpay verify success, invalid signature (`400`), duplicate webhook, out-of-order failure webhook, payment failure, and hold expiry reopening the quote for retry.
7. Cancellation & refund on a confirmed group booking.
8. Full regression on existing individual `POST /customer/bookings` tests.

---

## 11. Risks and Unresolved Business Decisions

1. **Slot / Date Exclusivity for Group Bookings:** Should a `GROUP_QUOTED` booking reserve a real `AvailabilitySlot` (requiring `slotId` when quoting) or block the whole farm on `preferredStartDate` with `slotId = null`?
2. **Fee & Commission Treatment:** Confirm whether `quotedTotalPaise` entered by the host is **all-inclusive** for the customer (`totalPayablePaise = quotedTotalPaise`, commission deducted from host net) or whether `platformFeePaise` is added on top.
3. **Quote Expiration Window:** Confirm how long a `QUOTED` group request remains valid (e.g., 48 hours / 72 hours / until `preferredStartDate`).
4. **Multi-Day Group Requests (`preferredStartDate` .. `preferredEndDate`):** Clarify whether a multi-day group booking blocks all dates in the range or only `preferredStartDate`.

---

## 12. Relevant Files & Symbols Inspected

- `apps/api/prisma/schema.prisma` (`Booking` 956–1014, `Payment` 1036–1062, `GroupProgramRequest` 1217–1240)
- `apps/api/src/marketplace/phase3.service.ts` (`Phase3Service` 16–69)
- `apps/api/src/marketplace/phase3.controller.ts` (`CustomerPhase3Controller` 18–28, `OwnerGroupProgramsController` 42–52)
- `apps/api/src/marketplace/bookings.service.ts` (`createBooking` 141–508, `getRazorpayCheckoutSession` 888–950, `verifyRazorpayPayment` 952+, `handlePaymentWebhook` 1287+, `cancelBooking` 1722+)
- `packages/shared/src/phase2.ts` (`createGroupProgramRequestSchema` 207, `respondGroupProgramRequestSchema` 218, `createBookingSchema` 185, `verifyRazorpayPaymentSchema` 249)
- `apps/api/src/marketplace/marketplace.integration.spec.ts` (`1162–1190`)
