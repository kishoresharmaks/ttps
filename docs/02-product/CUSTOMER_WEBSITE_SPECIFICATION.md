# Customer Website Specification
**Platform:** Public website (Next.js). Same Phase 1 scope and rules as the customer mobile app.

## Additions for web
- Every published farm has a stable public URL. Shared links open this page.
- Server-rendered farm pages with title, description and preview image for search and WhatsApp sharing.
- Tamil and English routes: `/ta/...` and `/en/...`.
- Browsing needs no login.

## Acceptance checks
- A shared link works without the app installed.
- Unpublished, paused or suspended farms, and farms in non-Live districts, are not shown.
- The payload contains no private email, login phone or verification data.

## Phase 3 account workspace (D-042)
- `/{locale}/my-experiences` requires customer authentication and exposes account-owned manual trips, farm stops with reorder controls, group-program request/quote acceptance and matching-booking conversion, plus visit-point balance/history.
- Loyalty points are displayed as configurable and accrue only after a verified completed visit; the approved initial rate is zero.
- Group requests, quotes, trip stops and loyalty data are loaded from the authenticated central API; the browser does not treat local state as authoritative.
