# TTPS Business Rules

## Platform and role rules
- Customer / Visitor uses the website or the mobile app.
- Farmer, DDDP, Franchise Partner, Independent Network Partner, Admin and Staff/Operations use website portals.
- Portals and app share a central backend and authoritative data.
- DDDP, Franchise Partner and Independent Network Partner are distinct business roles.

## Farmer and farm rules
- One mobile number per farmer account is specified in the product rules.
- One farmer may manage multiple farms.
- Farmer email is private and must not be shown publicly.
- Farm ownership and permissions must be handled per farm.
- Admin verification/approval is required before public listing.
- Duplicate or unauthorized farm claims must be rejected or sent for review.
- A farmer-suggested visitor capacity is not an Admin-approved maximum.
- Phase 1 capacity is informational, not live availability or a reservation.

## DDDP rules
- DDDP means **Digital District Development Partner** in the later website-sprint engineering terminology. The master document notes earlier wording differed; standardize the public expansion before release if required.
- Assignment is per individual farm, not automatically every farm owned by a farmer.
- A farm can have only one active DDDP.
- One DDDP may support multiple farms.
- DDDP and farm must be in the same district.
- Farmer may request support after submitting a farm application.
- Farmer requests; authorized Staff/Admin performs assignment and reassignment.
- Preserve assignment history for audit.
- Suspended/inactive DDDP may be replaced without deleting history.
- A suspended farm cannot receive a new assignment until eligible.
- DDDP support does not replace final TTPS Admin approval.

## Partner-brand rules
- Franchise Partner operates under TTPS branding and approved franchise standards.
- Independent Network Partner retains its existing business name and identity.
- Never force an Independent Network Partner to adopt TTPS branding.

## Analytics truth rules
- Record events with precise semantics.
- `call_clicked` and `whatsapp_clicked` indicate button/action clicks only.
- Do not report click events as completed calls, messages, visits or bookings.
- Do not report planned event types as available until authoritative event sources exist.

## Scope rules
- Phase 1 does not include confirmed in-app bookings, online payments, live availability, QR check-in/out, refunds or payouts.
- Phase 2 and Phase 3 features remain future scope until explicitly approved.
- Roadmap allocation is not evidence of implementation completion.
