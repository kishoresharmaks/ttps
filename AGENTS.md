# AGENTS.md — TTPS AI Coding Agent Instructions

## Mission
Help build TTPS, a farm-first rural experience and farmer-development platform. Make small, reviewable, tested changes that follow the approved product scope and existing repository architecture.

## Mandatory reading
Before making changes, read:
- `README.md`
- `docs/01-business/PROJECT_OVERVIEW.md`
- `docs/01-business/BUSINESS_RULES.md`
- `docs/01-business/PRODUCT_REQUIREMENTS.md`
- `docs/02-product/USER_ROLES_AND_PERMISSIONS.md`
- The specification for the target portal/app
- Relevant architecture, API, database and security documents

Inspect the actual repository before proposing or changing implementation. Existing code is evidence; these documents describe intended product behavior. If they conflict, stop and record the conflict in `DECISION_LOG.md` rather than guessing.

## Non-negotiable product rules
1. Customers/Visitors use a website and an Android/iOS mobile app. All other user types use website portals.
2. Use one central backend and shared source of truth for users, farms, partner assignments, verification and analytics.
3. Independent Network Partners retain their own business name and identity; never force TTPS branding on them.
4. A DDDP is not a Franchise Partner or Independent Network Partner.
5. A farmer may request DDDP support; authorized Staff/Admin users perform assignment/reassignment.
6. A farm can have at most one active DDDP; a DDDP may support multiple farms; farm and DDDP must be in the same district. Preserve assignment history.
7. Admin approval is required before a farm is publicly listed as verified/approved.
8. Farmer-suggested visitor capacity is not the same as Admin-approved capacity.
9. Phase 1 capacity is informational only; it is not live availability and does not reserve a place.
10. A call/WhatsApp click is a contact-intent event, not proof that a call/message/visit/booking occurred.
11. Do not expose private farmer email or other non-public personal data in public farm listings.
12. Never represent a planned, blocked, unmerged, or unverified capability as live.

## Phase discipline
- Phase 1: discovery, farmer promotion, direct contact, farmer/farm onboarding and verification foundations, DDDP support foundation, analytics/BI foundations.
- Phase 2: booking, scheduling, live availability, payments, QR passes/check-in/out, cancellations/refunds, reviews, earnings/payouts and transaction operations.
- Phase 3: advanced rural experiences, AI recommendations/trip planning, loyalty, predictive analytics and multi-farm tourism.
Do not pull future features into Phase 1 without an explicit decision.

## Engineering behavior
- Inspect package manifests, repository structure, existing conventions and tests first.
- Reuse established libraries and patterns; do not introduce dependencies without a reason.
- Keep business logic out of presentation components.
- Validate all untrusted input server-side.
- Enforce authorization on the server/API/data layer; hiding UI controls is not security.
- Apply least privilege and deny by default.
- Use transactions for multi-record invariants. Preserve audit history for sensitive decisions.
- Never commit secrets, credentials, personal data or production dumps.
- Do not run destructive migrations, delete production data, deploy, rotate credentials or make paid-service changes without explicit authorization.
- Never invent API endpoints, schema fields, commercial terms, fee percentages or legal wording.
- Add/update tests for changed behavior. Run relevant lint, type-check, unit/integration tests and builds where available.
- Report exactly what was changed, tests run, failures, assumptions and unresolved questions.

## Documentation behavior
For every meaningful change:
- Update the affected specification/API/schema/architecture document.
- Update `docs/05-ai-agent/TASK_TRACKER.md`.
- Add significant choices to `DECISION_LOG.md`.
- Record known defects or incomplete work in `KNOWN_ISSUES.md`.
- Update `CHANGELOG.md` when a user-visible or operational change is delivered.

## Definition of done
A task is not complete merely because code was generated. It is complete only when:
1. Requirements and acceptance criteria are met.
2. Authorization and validation are implemented.
3. Relevant tests pass (or failures are explicitly reported).
4. No unrelated behavior is broken.
5. Documentation and task status are updated.
6. Deployment status is not claimed unless deployment was actually verified.

## Project baseline
- Fresh build; no existing code yet.
- Also read: `docs/03-architecture/TECH_STACK.md`, `FARM_LIFECYCLE.md`, `DISTRICTS_AND_LANGUAGES.md`, and `docs/05-ai-agent/IMPLEMENTATION_PLAN.md`.
- Work on one feature ID at a time. Do not implement items marked Proposed without owner confirmation.

## Commands (to be created in F-101, then keep accurate)
`pnpm install`, `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`

## Token & Context Efficiency
Follow `.agent/rules/token-efficiency.md` (canonical source) alongside `.agent/skills/` (workflows), `.agent/scripts/` (`project-summary.sh`, `search-code.sh`, `file-stats.sh`), and `docs/ai/` (`PROJECT-MAP.md`, `ARCHITECTURE-SUMMARY.md`, `MODULE-INDEX.md`).
