# Admin Website Dashboard Specification

**Platform:** Website dashboard.

## Purpose
Govern which farms, partners, experiences and operations are trusted and active on TTPS.

## Farm and farmer administration
- Farmer application queue.
- Applicant identity and farm information review.
- Duplicate/risk review.
- Farm location, facilities, photos and readiness review.
- Supporting evidence review.
- Request corrections or missing information.
- Approve/reject with recorded decisions.
- Activate, deactivate, pause or suspend listings.
- Approve visitor capacity.
- Review capacity-increase requests with reasons/history.
- Moderate farm media.
- Manage DDDP directory and farm assignments.
- Search audit history.

## Partner administration
Manage authorized partner records and verification states, including DDDP and franchise/independent partner governance as supported by approved workflows.

## Platform governance
- User and organization management.
- Staff access, roles and permissions.
- Reference-data catalogues, categories and locations.
- Moderation decisions and appeals.
- Audit-log search.
- System-health monitoring.

## Analytics, reports, audit and health (D-044)
- Keep analysis, generated reports, immutable audit history, and current system health on separate Admin routes: `/admin/analytics`, `/admin/reports`, `/admin/audit`, and `/admin/health`.
- Reports are generated on demand as category-specific CSV exports. Scheduled email delivery stays disabled.
- Analytics labels must not imply that call/WhatsApp clicks are completed contact, or that current farm lifecycle counts are historical period counts.

## Phase 2 finance area
Future functions include payment records/reconciliation, failed/disputed payment handling, refund eligibility and approvals, partner earnings, payout eligibility/holds/batches/approvals, settlement reconciliation, commissions/fees/taxes and finance reports. These are not Phase 1 active capabilities.

## Security requirements
- Enforce permissions server-side.
- Stronger authentication for privileged actions.
- Enforce strict boundaries between Staff and Admin powers.
- Audit sensitive actions and preserve decision history.
- UI hiding alone is never authorization.

## Acceptance checks
- Every decision records actor, timestamp, reason and outcome.
- Only authorized roles can approve, reject, suspend, assign or configure.
- Admin can distinguish suggested capacity from approved capacity.
- Public listing state follows verification/approval state.
- Phase 2 finance controls are not accidentally exposed in Phase 1.
