# Analytics & AI Business Intelligence Specification

**Platform:** Website area/dashboard, primarily for authorized Admin users.

## Purpose
Measure whether farm discovery and farmer promotion are creating meaningful engagement and provide governed business insights.

## Event groups
### Customer events
- Customer registration/login where enabled.
- Location/city/farm searches.
- Farm page/profile views.
- Call action clicks.
- WhatsApp action clicks.

### Farmer events
- Farmer registration.
- Farm profile creation/updates.
- Photo uploads.
- Activity/facility updates.
- Offer creation/updates where enabled.
- Capacity-increase requests.

### Admin events
- Farm verification.
- Farm activation/deactivation.
- Capacity approval/rejection.
- Other authorized operational decisions where event sources exist.

Not all event types necessarily have authoritative event sources implemented. Verify instrumentation before reporting them.

## Core reports
- Registered farmers.
- Farm applications submitted.
- Approved/verified farms.
- Public farm listings.
- Searches by area/location.
- Farm profile views.
- Call and WhatsApp clicks.
- View-to-contact ratio.
- Farmer profile activity and inactive farmers.
- District performance.
- Capacity requests and decisions.
- Offer activity where available.
- Daily, weekly and monthly trends.

## Admin workspace structure (D-044)
- `/admin/analytics` is the analysis overview: persisted KPIs, time trends, discovery/contact intent, farm network and marketplace categories. It does not contain report-generation controls or audit records.
- `/admin/reports` provides on-demand Discovery & Contact Intent, Farm Network & Verification, and Bookings & Payments reports with date/district scope and category-specific CSV download. Scheduled report emails remain disabled.
- `/admin/audit` is a separate immutable audit-history browser with date/action/target filters and server pagination.
- `/admin/health` shows current database/Redis readiness and operational queue counts. It is a current snapshot, not historical analytics.
- Reports carry their period, Asia/Kolkata timezone, district scope, and data meaning. Farm lifecycle counts are snapshots; payout totals are platform-wide; call/WhatsApp clicks are intent signals only.
- Analytics, reports, audit, and health require an Admin session with MFA and `audit.read` authorization. The API remains the security boundary.

## Metric definitions
- A `call_clicked` event means the user clicked the call action.
- A `whatsapp_clicked` event means the user clicked the WhatsApp action.
- Neither event proves that a call connected, a message was sent/read, a visit occurred or a booking completed.
- Define unique users, sessions, time windows, bot filtering and deduplication before publishing KPIs.

## AI Admin Assistant
The intended AI capability is a governed business-intelligence assistant, not an uncontrolled agent making operational decisions. It may explain trends and suggest marketing opportunities or low-engagement/inactive-farmer follow-up using authorized aggregate data.

AI output must:
- Be advisory only.
- Use approved data sources and role-scoped access.
- Show data freshness/provenance where possible.
- Avoid exposing personal/private data unnecessarily.
- Never approve farms, assign partners, change capacity, issue refunds or perform other operational actions autonomously.
- Be logged and auditable.

The master document reports a test/fake AI provider at its checkpoint; production AI provider and scheduled reporting readiness must be verified.
