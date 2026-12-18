# Customer / Visitor Mobile App Specification

**Platform:** Android and iOS mobile app. Customers are the only user type with a mobile app. The same Phase 1 scope also applies to the customer website (see CUSTOMER_WEBSITE_SPECIFICATION.md).

## Phase 1 scope
### Discovery
- Splash screen and brand introduction.
- Home dashboard with featured farms.
- Explore Farms.
- Search by location, town and city.
- Manual location selection.
- Optional device-location permission.
- Public farm browsing without mandatory login.

### Farm discovery and detail
- Farm cards with farm name and location.
- Farm profile, story and description.
- Farm photo gallery.
- Activities and facilities.
- Dining availability and food information.
- Basic farm-stay information.
- Approved visitor capacity where available.
- Address and map directions.
- Verified farm information.
- Distinguish franchise and independent partner branding.
- Farm-specific activity/experience information pages.

### Contact and sharing
- Direct Call Farmer action.
- Direct WhatsApp Farmer action.
- Share farm link.
- Copy farm URL.

### App quality and information
- Loading, empty and error states.
- Tamil-ready and English UI.
- Privacy, terms, help and support.
- Visitor registration/profile/consent foundation only where activated.

## Explicitly out of Phase 1
No confirmed in-app booking, online payment, live availability, QR check-in, cancellation/refund or booking-linked review. These are future Phase 2 capabilities.

## Analytics semantics
Track search, farm profile views, call action clicks and WhatsApp action clicks. Clicks represent intent only, not a completed conversation or visit.

## Acceptance checks
- Public browsing works without forced login.
- Only approved/public farms are exposed.
- Private farmer email and internal verification evidence are never exposed.
- Contact actions use only approved contact details.
- Location permission is optional and handled transparently.
- Empty, loading, offline/error and no-results states are usable.
- App does not imply that informational capacity is live availability.

## Phase 3 account workspace (D-042)
- Authenticated customers can create and reorder manual multi-farm trips, send group-program requests, accept a host quote and link the matching confirmed booking, and view visit-point balances/history.
- Points accrue only after verified visit completion. The initial configurable rate is zero.
- Use the shared authenticated API for persisted ownership and booking state; provide native controls and clear loading/error feedback.
