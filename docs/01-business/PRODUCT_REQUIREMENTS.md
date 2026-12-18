# Product Requirements — TTPS

## Product objective
Deliver a trustworthy farm discovery and farmer-promotion platform first, then expand into a transaction-enabled experience marketplace only after separate operational, security and commercial approval.

## Phase 1 — approved near-term scope
**Farm Discovery + Farmer Promotion + Direct Customer-to-Farmer Contact + Analytics-led BI**

### Customer outcomes
- Discover farms through featured and explore experiences.
- Search by location, town and city; manually select location and optionally grant device location.
- Browse public listings without mandatory login.
- View farm name, location, description/story, photos, activities, facilities, dining/food information and basic farm-stay information.
- View visitor capacity only where approved.
- View address and map directions.
- Identify verified farm information and distinguish franchise/independent partner branding.
- Contact the farmer through phone or WhatsApp.
- Share a farm link or copy its URL.
- Receive useful loading, empty and error states.
- Access Tamil-ready and English UI, privacy, terms, help and support information.

### Farmer outcomes
- Register and manage a farmer account.
- Add one or more farms under the account.
- Enter farm profile, location, land, access, facilities, activities, food and photos.
- Preview and submit a farm for verification.
- See application and verification status.
- Make permitted updates and request DDDP support.
- Understand that public listing requires TTPS approval.

### Admin / operations outcomes
- Review farmer and farm applications.
- Verify applicant/farm information and evidence.
- Request corrections; approve or reject with recorded decisions.
- Activate, deactivate or suspend listings.
- Approve visitor capacity and review capacity-increase requests.
- Moderate farm media.
- Manage DDDP records and farm-level assignments with audit history.
- Handle support, listing quality and safety workflows according to role permissions.

### Analytics outcomes
Track customer discovery and contact-intent events, farmer participation and admin verification actions. Report only metrics supported by reliable event sources. A WhatsApp/call click does not prove a completed conversation or visit.

## Phase 2 — future transaction marketplace
Not part of approved public Phase 1 scope. Planned capabilities include:
- Experience scheduling, prices, date/time slots and live availability.
- Booking requests and confirmed bookings.
- Online payments.
- QR visit passes and check-in/check-out.
- Guest/capacity management.
- Cancellation and refunds.
- Booking-linked verified reviews and complaints.
- Farmer/partner earnings, commissions and payouts.
- Booking operations and finance administration.

These capabilities require fresh end-to-end security, accounting, operational and commercial approval before activation.

### Approved booking/payment clarifications (D-042)
- Online payment holds remain `PENDING_PAYMENT` with the existing 15-minute expiry.
- Pay on Arrival uses a separate `ARRIVAL_RESERVED` state and does not use the 15-minute online payment expiry. Admin controls whether it is enabled.
- Limit each customer to 2 active Pay-on-Arrival reservations. Expire an uncollected/no-show reservation 2 hours after the slot end.
- The customer pays the farm at arrival. Record the collection method, exact amount, receipt/reference, operator and audit reason before confirming/checking in. Accrue the approved platform commission for future payout/manual invoice reconciliation; do not claim automatic commission collection.
- SMS OTP is disabled by default and can be enabled only when the configured real gateway is ready. Scheduled email reports remain disabled until separately approved.

## Phase 3 — approved deterministic rural experience network (D-042)
Approved deterministic capabilities include longer farm stays, Work at Farm, Natural Living, school/corporate/group programs, seasonal experiences, manual customer trip planning, configurable visit loyalty, advanced partner tools, non-AI analytics, and multi-farm trips. AI recommendations, LLM assistants and predictive analytics remain explicitly excluded. Scheduled email reports remain disabled until separately approved.

## Non-functional requirements
- Secure role-based access and server-side authorization.
- Accurate, approved public farm data.
- Privacy-aware handling of farmer/customer information.
- Traceable decisions for verification, assignment and moderation.
- Reliable error, loading and empty states.
- Accessible, responsive web portals and mobile UX.
- Observability and operational monitoring.
- Testable, maintainable architecture.

## Acceptance criteria principle
Each feature must have explicit preconditions, permissions, state transitions, validation rules, failure states and tests. Do not infer missing acceptance criteria; record them as decisions needed.
