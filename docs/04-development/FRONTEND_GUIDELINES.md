# Frontend Guidelines

## Interface allocation
- Customer: website and Android/iOS mobile app.
- Farmer, DDDP, Franchise Partner, Independent Network Partner, Admin and Staff/Operations: web portals.

## UX principles
- Use consistent TTPS design tokens, typography, spacing and components.
- Provide responsive layouts for website portals.
- Use clear navigation and role-appropriate dashboards.
- Provide loading, empty, error, success and permission-denied states.
- Make form validation understandable and preserve safe draft progress where supported.
- Clearly label application status and distinguish submitted, under review, correction requested, approved, rejected, suspended and published states according to actual backend states.

## Security
- Frontend route guards improve UX but are not security controls.
- Never expose private farmer data or internal review evidence in public pages.
- Do not trust hidden fields or client-side state for permissions or approval.

## Product scope
Do not show booking/payment/availability features as operational in Phase 1. If future UI is scaffolded, label it clearly as unavailable/planned and keep backend operations disabled.
