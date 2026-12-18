# Franchise Partner Website Portal Specification

**Platform:** Website portal.

## Purpose
Enable a TTPS Franchise Partner to operate under TTPS branding and participate in approved franchise standards and support systems.

## Product-defined functions
- Franchise onboarding.
- Agreements and documentation.
- Training.
- Operating standards and guidance.
- Compliance.
- Inspections.
- Corrective actions.
- Fee records.
- Approved marketing resources.

## Future scope
Booking administration, commissions, partner earnings and transactional operations may be added in later phases following commercial, security and operational approval.

## Boundaries
- Franchise Partner is not a DDDP.
- Franchise Partner is not an Independent Network Partner.
- Franchise operations are governed by franchise terms and TTPS standards.
- Do not assume the franchise user can approve farms, manage all users or change platform-wide configuration.

## Open product questions
The master document does not provide a complete confirmed page-by-page franchise UI or detailed permission model. Confirm onboarding stages, franchise hierarchy, territory rules, fee schedules, inspection workflow and exact data access with the product owner before implementation.

## Acceptance checks
- Franchise users access only their authorized franchise scope (`farmerUserId` + `partnerType = 'FRANCHISE'`).
- Agreements, training, inspection, and compliance records remain distinct on `/franchise/profile` and are never exposed to Independent Partners.
- Any fee information reflects approved commercial policy.
- Dedicated routes (`/franchise`, `/franchise/profile`, `/franchise/bookings`, `/franchise/slots`, `/franchise/support`, `/franchise/security`, `/franchise/qr`, `/franchise/farms/[id]`, `/franchise/farms/[id]/offerings`, `/franchise/farms/[id]/bookings`) enforce `FRANCHISE_PARTNER` role and server-side `partnerType` scoping (`D-048`).
