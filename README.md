# TTPS — AI Agent Project Documentation

**Project:** Thatha Thottam Patti Samayal (TTPS)  
**Product:** Farm & Village Experience Marketplace and Network  
**Documentation baseline:** December 2026

## Start here
1. Read the root `AGENTS.md`.
2. Read `docs/01-business/PROJECT_OVERVIEW.md`, `PRODUCT_REQUIREMENTS.md`, and `BUSINESS_RULES.md`.
3. Read `docs/02-product/USER_ROLES_AND_PERMISSIONS.md` and the specification for the module being changed.
4. Read the architecture and technical standards before implementation.
5. Update `TASK_TRACKER.md`, `DECISION_LOG.md`, and the relevant specifications as work progresses.

## Platform rule
**Customers/Visitors use a website and an Android/iOS mobile app. All other user types use website portals.**
- Customer / Visitor — website and Android/iOS mobile app
- Farmer — website portal
- DDDP — website portal
- Franchise Partner — website portal
- Independent Network Partner — website portal
- Admin — website dashboard
- Staff / Operations — website portal

All portals and the mobile app use a shared central backend and governed data model. Do not build disconnected copies of the same business data.

## Important scope rule
The approved near-term Phase 1 scope is **Farm Discovery + Farmer Promotion + Direct Customer-to-Farmer Contact + Analytics-led Business Intelligence**. Booking, online payments, live availability, QR check-in/out, refunds, payouts and booking-linked reviews belong to later phases unless a new approved scope decision says otherwise.

This pack is a project documentation starter based on the TTPS master product document. It is not proof that every described capability is implemented or deployed. Distinguish:
- **Phase 1 / approved scope** — approved near-term product scope.
- **Future / Phase 2 or 3** — roadmap capability, not a Phase 1 commitment.
- **Implementation status unknown** — verify in the repository and deployment before claiming it is built.
- **Decision required** — business, commercial, legal, security or technical owner must confirm.

## Documentation maintenance
Treat these documents as version-controlled project artifacts. Update them when requirements, code, APIs, schema, security controls or delivery scope change. Do not silently overwrite business rules with assumptions.
