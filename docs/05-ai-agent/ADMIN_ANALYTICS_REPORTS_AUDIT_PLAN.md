# D-044 Admin Analytics, Reports, Audit & Health Separation Plan

**Status:** Approved for implementation by the project owner on 2026-12-17.

## Goal

Make Admin analytics easy to scan, make on-demand reports clear and exportable by category, and keep immutable audit history on its own page. Preserve operational health visibility without mixing audit records into analytics. Use persisted data only and label contact clicks as intent, not completed calls, chats, visits, or bookings.

## Repository findings

- `/admin/analytics` currently combines KPI cards, charts, marketplace operations, system health, CSV export, and the audit-log table.
- `GET /public/analytics/summary` already returns persisted event, farm lifecycle, marketplace, and daily-series metrics behind Admin + MFA + `audit.read`.
- The existing CSV export emits a single combined report. Existing analytics charts are accessible SVG/table visualizations; no new chart dependency is needed.
- `GET /admin/audit-logs` already supports action/target filters and pagination, but not date filters.
- Scheduled report emails are intentionally disabled by the owner decision. Reports remain on-demand.

## Information architecture

| Workspace | Route | Contents |
|---|---|---|
| Analytics Overview | `/admin/analytics` | Date/district filters, clearly labeled headline metrics, trends, discovery/intent, farm network, and marketplace analyses. Links to Reports, Audit, and Health. No audit rows, health cards, or report-generation controls. |
| Reports | `/admin/reports` | On-demand report catalog, shared filters, category-specific preview, generation timestamp, download CSV. No scheduled delivery. |
| Audit Log | `/admin/audit` | Immutable audit records, actor/action/target/reason/time, date/action/target filters, and server pagination. No analytics charts or report content. |
| System Health | `/admin/health` | PostgreSQL/Redis readiness and current governance-queue counts. Not mixed into analytics, reports, or audit. |

### Report categories

1. **Discovery & Contact Intent:** event totals, event types, daily series, district counts, top farms. Call/WhatsApp values carry an intent-only explanation.
2. **Farm Network & Verification:** current lifecycle snapshot and published farms by district. Show that lifecycle values are a current snapshot, not historical counts for the selected period.
3. **Bookings & Payments:** booking status counts, captured payments, processed refunds, and settled payouts. Clearly state that payout totals are platform-wide because payouts are not district-scoped.

Every CSV includes report name, selected date window, timezone, district filter, and generation time. It contains no customer or farmer private contact data and neutralizes spreadsheet formulas.

## Implementation phases and acceptance criteria

### Phase 1 — Contracts and data semantics (2–4 hours)

- Add a validated report category to the existing secured CSV export contract.
- Generate category-scoped rows from the existing authoritative analytics summary; keep filter semantics and permissions unchanged.
- Add date-range filters to audit queries using Asia/Kolkata calendar-day boundaries and stable newest-first ordering.
- Add tests for each report category, intent labeling, filter metadata, CSV formula safety, audit date boundaries, and pagination.

**Done when:** invalid filters fail validation; category exports contain only that category; no private PII is exported; audit date filters include the full selected local days.

### Phase 2 — Analytics overview (2–4 hours)

- Remove the audit explorer and CSV download controls from `/admin/analytics`.
- Keep persisted analytics charts, filter behavior, and intent-only labels; move health indicators to `/admin/health`.
- Add clear links to Reports and Audit and plain-language category headings, metric descriptions, loading/error/empty states.
- Explain that lifecycle counts are snapshots and payouts are platform-wide.

**Done when:** analytics page contains analysis only; its filters and charts reconcile to the summary API.

### Phase 3 — Reports workspace (3–5 hours)

- Add `/admin/reports` with the three report categories, shared date/district filters, category-specific preview, and an on-demand CSV action.
- Explain the report’s scope, timezone, snapshot/period semantics, and contact-intent meanings before download.
- Keep scheduled reports disabled and do not add an email scheduler.

**Done when:** each category can be previewed and exported with the same selected filters and correct metadata.

### Phase 4 — Audit workspace and navigation (2–4 hours)

- Add `/admin/audit` with date, action, target-type, and target-ID filters; clear filters; result count; empty/loading/error states; and Previous/Next pagination.
- Preserve actor, role fallback, action, target, reason, and local-time display. Never expose mutable audit actions.
- Add `/admin/health` for the existing service readiness and queue counts.
- Update Admin sidebar labels and navigation to Analytics, Reports, Audit, and Health; preserve Admin MFA and backend `audit.read` checks.

**Done when:** audit is independently reachable and filters/pagination are enforced server-side.

### Phase 5 — Verification and documentation (2–4 hours)

- Run API and Portal lint, typecheck, unit tests, PostgreSQL integration tests, and builds.
- Browser-check each route and exercise filters, pagination, report previews, and CSV downloads with an authenticated Admin MFA session where available.
- Update API documentation, Admin portal specification, task tracker, known issues, and changelog.

**Done when:** all checks pass or limitations are recorded precisely; production deployment is not claimed without deployment verification.

## Authorization and privacy

- All report, analytics, health, and audit APIs remain Admin-only, MFA-protected, and permission-gated by `audit.read`.
- UI navigation is a convenience; API guards remain authoritative.
- CSV export excludes private contact/profile fields and retains formula neutralization.
- No scheduled emails, AI-generated insights, or predictive claims are introduced.

## Dependencies and risks

- Reuse current summary API and `AnalyticsCharts`; no new visualization dependency is planned.
- Report semantics must stay explicit: lifecycle is a snapshot; payout aggregation is platform-wide; calls and WhatsApp are click intent only.
- Browser download verification requires an Admin MFA test session. If unavailable, API integration coverage must still prove category, authorization, metadata, and privacy behavior.
