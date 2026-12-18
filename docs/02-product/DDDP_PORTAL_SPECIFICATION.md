# DDDP Website Portal Specification

**Platform:** Website portal.  
**DDDP expansion:** Digital District Development Partner (later engineering terminology; standardize public wording if needed).

## Purpose
DDDP is a district-level partner who helps develop and support the TTPS farmer network. DDDP support does not replace final TTPS Admin approval.

## Responsibilities
- Identify farmers who may benefit from TTPS.
- Explain participation and guide applications.
- Support farm-readiness assessment and physical verification activities where authorized.
- Conduct follow-up visits/inspections where assigned.
- Help farmers improve customer-facing preparation.
- Assist with operational questions and improvements.
- Build relationships among farms and local communities.
- Coordinate suitable district programs and collaborations.
- Report farmer/customer feedback and improvement needs.
- Support district network development.

## Planned portal capabilities
- DDDP registration/appointment and verification status.
- Permanent unique DDDP ID (example format recorded: `TTPS-DDDP-000001`).
- District directory and profile.
- Active/inactive/suspended lifecycle.
- Assigned farm list.
- Farm support requests and status.
- Assignment history/activity history.
- District-level support workflows.
- Farmer-to-DDDP query/messaging is a future/planned capability, not confirmed complete.

## Assignment invariants
- Assignment is per farm, not automatically all farms belonging to a farmer.
- One farm can have only one active DDDP.
- One DDDP may support multiple farms.
- Farm and DDDP must be in the same district.
- Farmer may request support only after submitting a farm application.
- Only authorized Staff/Admin assigns or reassigns.
- Preserve assignment history.
- Inactive/suspended DDDP can be replaced without deleting history.
- Suspended farm cannot receive a new assignment until eligible.

## Implementation status (`D-032`)
- Separate DDDP portal (`/dddp`, `/dddp/requests`, `/dddp/directory`, `/dddp/feedback`, `/dddp/farms/[id]`, `/dddp/login`, `/dddp/forgot-password`), profile & peer district directory (`/dddp/directory`), read-only farmer support request queue (`/dddp/requests`), preserved assignment/activity history (`/dddp/history`), and feedback reporting via `/governance/tickets` are implemented.
- Sequential `TTPS-DDDP-XXXXXX` permanent DDDP ID generation (`TTPS-DDDP-000001`, etc.) is auto-assigned on `POST /admin/dddps` when Admin leaves custom code blank.
- Direct **Farmer-to-DDDP live query/chat messaging** remains a future/planned capability.

## Acceptance checks
- District matching enforced server-side.
- Duplicate active assignments prevented.
- Assignment/reassignment permissions restricted to authorized staff/admin.
- Historical assignments remain auditable.
- DDDP cannot approve or publish farms unless a separate explicit permission is approved.
