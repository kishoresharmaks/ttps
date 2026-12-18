# Farm Lifecycle
**Status:** Approved (2026-12-14, D-012).

| State | Who acts | Can move to |
|---|---|---|
| DRAFT | Farmer | SUBMITTED |
| SUBMITTED | Admin/Staff | UNDER_REVIEW |
| UNDER_REVIEW | Admin/Staff | CORRECTION_REQUESTED, APPROVED, REJECTED |
| CORRECTION_REQUESTED | Farmer | SUBMITTED |
| APPROVED | Admin | PUBLISHED |
| PUBLISHED | Farmer or Admin | PAUSED; SUSPENDED (Admin only) |
| PAUSED | Whoever paused it (Admin can override) | PUBLISHED; SUSPENDED (Admin only) |
| SUSPENDED | Admin | PUBLISHED, REJECTED |
| REJECTED | Farmer | New DRAFT copy |

## Rules
- Any transition not listed is refused by the server.
- Staff approve only with `farm.approve`, granted by an Admin.
- Correction, rejection and suspension require a reason.
- Each transition records actor, time, old state, new state and reason.
- Changes to name, location, photos or capacity on a published farm create a pending revision. The approved version stays public until the revision is approved.

## Implemented enforcement (`F-204`)
- Authoritative transition validator: `packages/shared/src/farm-lifecycle.ts` (`FARM_ALLOWED_TRANSITIONS`, `validateFarmTransition`).
- Farmer actions implemented in `apps/api/src/farmer/farmer-lifecycle.service.ts` (`submitFarm`, `pauseFarm`, `resumeFarm`, `cloneRejectedToDraft`). Admin/Staff review transitions arrive in Step 3 (`F-301`).
