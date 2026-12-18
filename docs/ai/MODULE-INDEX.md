# Module Index

## Backend (`apps/api/src/`)
| Module | Purpose | Key Files |
|---|---|---|
| `auth` | Registration, login, Google auth, refresh, logout, TOTP MFA, JWT/RBAC guards | `auth.module.ts`, `auth.controller.ts`, `auth.service.ts`, `guards/jwt-auth.guard.ts`, `guards/rbac.guard.ts`, `decorators.ts`, `totp.ts`, `crypto.ts`, `google-token.verifier.ts` |
| `farmer` | Farmer profile, farm CRUD, lifecycle transitions, revisions, farm media | `farmer.module.ts`, `farmer.controller.ts`, `farmer-farms.controller.ts`, `farmer-media.controller.ts`, `farmer-lifecycle.service.ts`, `farm-revision.util.ts` |
| `admin-ops` | Admin/Staff operational queues, farm governance, DDDP assignment ops, tickets | `admin-ops.module.ts`, `admin-ops.controller.ts`, `admin-ops.service.ts`, `admin-governance.service.ts`, `dddp-ops.service.ts` |
| `dddp` | DDDP portal directory, farm support requests, field notes | `dddp.module.ts`, `dddp.controller.ts`, `dddp.service.ts` |
| `partners` | Franchise (`/franchise`) and Independent Partner (`/partner`) workflows | `partners.module.ts`, `partners.controller.ts`, `partners.service.ts` |
| `districts` | District catalog, state/visibility endpoints | `districts.module.ts`, `districts.controller.ts`, `districts.service.ts` |
| `public` | Unauthenticated farm discovery, contact-intent analytics, CSV/report export | `public.module.ts`, `public.controller.ts`, `public.service.ts`, `analytics-csv.ts`, `analytics-report.ts` |
| `marketplace` | Phase 2/3 experiences, slots, bookings, QR passes, finance/payouts, trips, loyalty | `marketplace.module.ts`, `marketplace.controller.ts`, `phase3.controller.ts`, `bookings.service.ts`, `experience-slots.service.ts`, `finance.service.ts`, `booking-expiry.service.ts`, `payment-gateway.ts` |
| `media` | Media file serving, image validation, local & S3 storage drivers | `media.module.ts`, `media-files.controller.ts`, `image-validator.ts`, `local-media.storage.ts`, `s3-media.storage.ts` |
| `notifications` | Email (Brevo/fake/disabled) and SMS (webhook/fake/disabled) adapters | `notifications.module.ts`, `email.adapter.ts`, `sms.adapter.ts` |
| `portals` | Role-boundary endpoints across portals | `portals.module.ts`, `role-boundaries.controller.ts` |
| `health` | Liveness and PostgreSQL readiness checks | `health.module.ts`, `health.controller.ts`, `readiness.service.ts` |
| `prisma` | PostgreSQL pool & Prisma 7 client wrapper | `prisma.module.ts`, `prisma.service.ts` |
| `common` & `config` | Cursor pagination, Zod validation pipe, typed env loader | `common/cursor-pagination.ts`, `common/zod-validation.pipe.ts`, `config/env.ts` |

## Frontend & Shared Packages
| App / Package | Purpose | Key Files |
|---|---|---|
| `apps/web` | Customer discovery, farm detail, contact tracking, customer auth/bookings/trips | `src/app/[locale]/`, `src/components/`, `src/lib/public-api.ts`, `src/lib/razorpay-checkout.ts`, `src/app/api/health/route.ts` |
| `apps/portal` | Role portals (`/farmer`, `/dddp`, `/franchise`, `/partner`, `/staff`, `/admin`) | `src/app/`, `src/components/`, `src/lib/portal-api.ts`, `src/lib/use-portal-session.ts`, `src/lib/analytics-reports.ts`, `src/lib/finance-permissions.ts` |
| `apps/mobile` | Customer Android/iOS Expo application | `index.ts`, `src/App.tsx`, `src/mobile-api.ts`, `src/app-info.ts` |
| `packages/shared` | Shared DTOs, Zod schemas, roles, farm lifecycle, locales (`en`, `ta`), pagination | `src/index.ts`, `src/auth.ts`, `src/roles.ts`, `src/farms.ts`, `src/farm-lifecycle.ts`, `src/dddp.ts`, `src/partner.ts`, `src/public.ts`, `src/phase2.ts`, `src/i18n/` |

## Large Source File Symbol Index (>50 KB)
Non-generated source files `>= 50,000` bytes (excluding tests like `apps/api/src/marketplace/marketplace.integration.spec.ts` at 106,755 bytes) with verified symbol line ranges so agents read only the target slice:

### `apps/api/src/marketplace/bookings.service.ts` (109,461 bytes, 3,050 lines)
| Symbol / Section | Line Range | Purpose |
|---|---|---|
| `BookingsService` + helpers (`requireDb`, QR HMAC, `assertOpsMfaIfPrivileged`, `checkIdempotentReplay`) | `L48–L140` | Service setup, QR signing/verification, MFA/idempotency helpers |
| `createBooking` | `L141–L508` | Customer booking creation & slot reservation |
| `settleCapturedPaymentInTx` / `finalizeConfirmedBookingArtifactsInTx` / `releaseFailedPaymentInTx` | `L509–L733` | Payment settlement, QR pass issuance, failed payment release |
| `confirmSandboxPayment` / `getRazorpayCheckoutSession` / `verifyRazorpayPayment` | `L734–L1048` | Sandbox & Razorpay payment confirmation |
| `applyRefundGatewayOutcome` / `handlePaymentWebhook` | `L1049–L1407` | Refund outcome sync & payment webhook processing |
| `listCustomerBookings` / `getCustomerBooking` / `getOwnerBookingsSummary` / `listOwnerAllBookings` / `listOwnerFarmBookings` | `L1408–L1671` | Customer & host booking queries |
| `cancelBooking` / `listAdminBookings` / `listAdminReviews` / `moderateBookingReview` | `L1672–L1992` | Cancellation & admin booking/review moderation |
| Gate / QR check-in & check-out (`verifyQrPass`, `checkIn*`, `checkOut*`, `listGateEligibleBookings`, `getGateBookingDetails`, `collectArrivalPayment`) | `L1993–L2614` | QR/gate pass verification, check-in/out, arrival collection |
| `createBookingReview` / customer phone & profile (`getCustomerProfile`, `requestPhoneChangeOtp`, `verifyPhoneChangeOtp`, `updateCustomerProfile`) / `listPublicFarmReviews` | `L2615–L3050` | Customer reviews, phone OTP profile updates, public farm reviews |

### `apps/api/src/marketplace/finance.service.ts` (108,884 bytes, 2,992 lines)
| Symbol / Section | Line Range | Purpose |
|---|---|---|
| `FinanceService` / `getFeatureSettings` / `listCommissionReceivables` / `settleCommissionReceivable` / `updateFeatureSettings` | `L55–L155` | Feature flags & commission receivable management |
| `getCommercialConfig` / `updateCommercialConfig` / `upsertPartnerOverride` / `deletePartnerOverride` / `listCommercialTargets` / `listCommercialOverrides` | `L156–L544` | Platform commission config & partner overrides |
| `listFinanceAdmins` / `delegateAdminFinancePermission` / `getFinanceSummary` | `L545–L772` | Admin finance permission delegation & summary KPIs |
| `listPaymentsPaginated` / `listRefundsPaginated` / `listPayoutsPaginated` / `listPayoutReadyPartners` / `getLedgerOverview` | `L773–L1051` | Paginated finance tables & ledger overview |
| `reconcileOfflinePayment` / `createManualRefund` / `processRefund` / `syncRefundStatus` | `L1052–L1455` | Offline reconciliation & refund processing/sync |
| `createPayout` / `updatePayoutStatus` / `getOwnerPayoutProfile` / `upsertOwnerPayoutProfile` / `requestOwnerPayout` | `L1456–L1965` | Payout batches & host payout profile/requests |
| `buildUserFinanceSnapshot` / `getOwnerRevenueDashboard` / `getAdminPartnerFinanceDetails` | `L1966–L2374` | Host revenue dashboards & partner finance details |
| `getAdminPlatformRevenue` / `exportAdminPlatformRevenueCsv` | `L2375–L2992` | Admin platform revenue analytics & CSV export |

### `apps/portal/src/app/admin/finance/page.tsx` (65,827 bytes, 1,650 lines)
| Symbol / Section | Line Range | Purpose |
|---|---|---|
| Finance TypeScript interfaces & `formatInr` | `L43–L183` | Row types (`RefundRow`, `PayoutRow`, `PaymentRow`, etc.) & currency helper |
| `AdminFinanceInner` state & action handlers (`handleCreateManualRefund`..`handleReconcileOfflinePayment`) | `L184–L625` | Finance queue state, refunds, commissions, payout batches |
| JSX tabs & modals + `AdminFinancePage` wrapper | `L626–L1650` | Refunds/commissions/payouts/payments UI (`AdminFinancePage` at `L1637–L1650`) |

### `apps/portal/src/app/admin/dddp/page.tsx` (62,469 bytes, 1,564 lines)
| Symbol / Section | Line Range | Purpose |
|---|---|---|
| DDDP portal interfaces (`DistrictItem`, `DddpProfileItem`, `DddpRequestItem`, `ActiveDddpAssignmentItem`) | `L40–L155` | Typed shapes for DDDP invites, queues, and assignments |
| `AdminDddpInner` state & mutation handlers (`issueDddpInvite`..`handleUnassign`) | `L156–L520` | Invites, profile approval, district moves, farm assignment/unassignment |
| JSX queues, directory & history + `AdminDddpPage` wrapper | `L521–L1564` | Queue/directory/assignment UI (`AdminDddpPage` at `L1551–L1564`) |

### `apps/api/prisma/schema.prisma` (56,831 bytes, 1,374 lines)
| Section | Line Range | Models / Enums |
|---|---|---|
| Generator, Datasource & Enums | `L1–L245` | `AccountStatus` through `PayoutStatus` |
| Identity, RBAC & Districts | `L246–L434` | `User`, `Role`, `Permission`, `UserPermission`, `RolePermission`, `UserRole`, `District`, `StaffProfile`, `StaffDistrictScope` |
| Farmers, Farms, Media & Reviews | `L435–L663` | `FarmerProfile`, `Farm`, `FarmMedia` (`L540–L560`), `FarmActivity`, `FarmFacility`, `FarmFoodItem`, `FarmRevision`, `VerificationReview`, `CapacityReview` |
| DDDP, Audit, Sessions & Analytics | `L664–L848` | `DDDPProfile`, `DDDPSupportRequest`, `FarmDDDPAssignment`, `AuditLog`, `Session`, `UserInvite`, `EmailActionToken`, `PhoneOtpChallenge`, `AnalyticsEvent`, `DDDPFieldNote` |
| Partners & Commercial Config | `L849–L901` | `PartnerProfile`, `PlatformCommercialConfig`, `PartnerCommercialOverride` |
| Marketplace, Bookings, Finance & Phase 3 | `L902–L1374` | `Experience`, `AvailabilitySlot`, `Booking`, `QrVisitPass`, `Payment`, `PaymentWebhookEvent`, `Refund`, `BookingReview`, `PartnerEarning`, `Payout`, `UserPayoutProfile`, `CommissionReceivable`, `GroupProgramRequest`, `CustomerTrip`, `CustomerTripStop`, `LoyaltyAccount`, `LoyaltyLedger`, `ReferenceCatalogueItem`, `GovernanceTicket`, `FranchiseComplianceRecord` |

### `apps/portal/src/components/PartnerStandaloneViews.tsx` (51,602 bytes, 1,460 lines)
| Symbol | Line Range | Purpose |
|---|---|---|
| `PartnerProfileView` | `L66–L303` | Franchise/Independent Partner profile editor |
| `PartnerAllBookingsView` | `L304–L606` | Cross-farm bookings list & actions |
| `PartnerAllSlotsView` | `L607–L737` | Cross-farm slot management view |
| `PartnerOfferingsEditor` | `L738–L1072` | Farm activities, facilities, and food editor |
| `PartnerSupportView` | `L1073–L1266` | Partner support & governance tickets view |
| `PartnerSecurityView` | `L1267–L1460` | Partner password & MFA security settings |

### `apps/portal/src/components/OwnerBookingManager.tsx` (50,437 bytes, 1,194 lines)
| Symbol / Section | Line Range | Purpose |
|---|---|---|
| Interfaces (`ExperienceItem`, `SlotItem`, `FarmBookingItem`, `GroupRequestItem`) | `L36–L87` | Component data contracts |
| `OwnerBookingManager` handlers (`handleCreateExperience`..`handleOwnerCancel`) | `L88–L460` | Experience/slot CRUD, group request quoting, owner cancellation |
| Component JSX render & modals | `L461–L1194` | Experiences, slots, bookings, and edit modals |
