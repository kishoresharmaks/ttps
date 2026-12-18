# Independent Network Partner Website Portal Specification

**Platform:** Website portal.

## Purpose
Allow an existing farm business to participate in TTPS discovery and network services while retaining its own name and identity.

## Product-defined functions
- Partner onboarding.
- Own-business identity/profile.
- Farm management tools.
- Farm discovery/listing and promotion through TTPS.
- Participation in the independent partner network.

## Future capabilities
The product vision includes future booking, payments, calendars, reviews and analytics. These are not Phase 1 launch claims unless independently approved and verified.

## Locked brand rule
An Independent Network Partner must never be forced to adopt TTPS branding. Preserve the partner's existing business name and identity.

## Boundaries
- Independent Network Partner is distinct from a Franchise Partner.
- Do not apply franchise operating rules or TTPS franchise branding automatically.
- Do not grant platform-wide admin permissions.
- Exact detailed UI and permission scope must be confirmed before implementation.

## Acceptance checks
- Partner can manage only authorized business/farm records (`farmerUserId` + `partnerType = 'INDEPENDENT'`).
- Public display preserves the partner's identity/branding (`businessBrandName`, public `description`, and validated `http(s)` `websiteUrl`) while keeping `contactEmail` and `contactPhone` private.
- Listing publication follows TTPS verification rules; offerings edits (`activities`, `facilities`, `food-items`) are restricted to `DRAFT`/`CORRECTION_REQUESTED`, and cloned drafts require re-confirming `publicContactConsent`.
- Dedicated routes (`/partner`, `/partner/profile`, `/partner/bookings`, `/partner/slots`, `/partner/support`, `/partner/security`, `/partner/qr`, `/partner/farms/[id]`, `/partner/farms/[id]/offerings`, `/partner/farms/[id]/bookings`) enforce `INDEPENDENT_PARTNER` role and server-side `partnerType` scoping (`D-048`).
