# Staff / Operations Website Portal Specification

**Platform:** Website portal.

## Purpose
Give authorized staff a focused workspace for assigned operational work without automatically granting full Admin privileges.

## Operational responsibilities
- Review partner applications.
- Support farm verification and listing quality.
- Review submitted information and evidence.
- Request missing/corrected information when authorized.
- Handle support requests.
- Monitor listing quality and safety.
- Track complaints and incident reports as those workflows are activated.
- Escalate urgent safety concerns and recommend/perform listing suspension only with explicit permission.
- Support DDDP assignment workflows where authorized.
- Maintain operational notes and traceable history.

## Longer-term operational functions (implemented in Phase 2 / `D-031`)
- District-scoped read-only booking search (`GET /ops/bookings` and `/staff/bookings`), plus `/staff/qr` check-in/out scanning.
- Complaint tracking, moderation appeals, and incident reporting via `/ops/tickets` and `/staff/tickets`.
- Escalation of urgent safety concerns (`POST /governance/tickets`) and delegated district-scoped listing suspension (`farm.suspend`).
- District DDDP assignment/reassignment operations (`/staff/dddp`) when delegated (`dddp.assign`, `dddp.reassign`) by Admin.
- Corrective actions via `CORRECTION_REQUESTED`, while `PUBLISHED` / `PAUSED` listing decisions remain Admin-only (`ADMIN`).

## Permission boundaries
The product describes separate Operations, Support, Finance, and Admin permission boundaries. Staff access must be scoped to assigned responsibilities. Finance access is a separate permission set and relates to Phase 2.

## Acceptance checks
- Staff sees only permitted queues and records.
- Sensitive decisions require appropriate permissions.
- Staff cannot elevate their own access.
- All status changes and escalations are auditable.
- Staff cannot bypass final Admin approval unless explicitly delegated by an approved policy.
