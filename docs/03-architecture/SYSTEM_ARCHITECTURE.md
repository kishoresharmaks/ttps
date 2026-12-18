# TTPS System Architecture

## Architectural shape
Use one central backend and authoritative data store for all TTPS interfaces. The customer mobile app and each role-specific website portal are separate clients of shared backend services.

```text
Customer Website ──────────────────┐
Customer Mobile App (Android/iOS) ─┤
Farmer Website Portal ─────────────┤
DDDP Website Portal ───────────────┤
Franchise Partner Website ─────────┤
Independent Partner Website ───────┼──> Central API / Backend
Admin Website Dashboard ───────────┤          │
Staff / Operations Website ────────┘          ├── Authentication & RBAC
                                               ├── Business/domain services
                                               ├── Verification/workflows
                                               ├── Media/file handling
                                               ├── Analytics/event pipeline
                                               └── AI/BI service (governed)
                                                          │
                                                  Central Database
```

## Design principles
- One source of truth for shared entities and state.
- Clear separation between frontend presentation and backend business rules.
- Server-side authorization for every protected operation.
- Domain boundaries for identity, farms, partners, verification, assignments, media, analytics and (later) bookings/finance.
- Explicit state transitions and audit records.
- API contracts shared across clients.
- Future capabilities must be isolated behind phase/scope controls and feature flags where appropriate.

## Suggested domain modules
These are logical boundaries, not claims about the existing repository:
1. Identity and access.
2. Farmer profiles.
3. Farms and farm attributes.
4. Media.
5. Farm application and verification.
6. DDDP directory and farm assignments.
7. Franchise partner management.
8. Independent partner management.
9. Customer discovery/search.
10. Contact-intent analytics.
11. Admin/staff operations.
12. Reporting and governed AI BI.
13. Future booking/experience transactions.
14. Future payments, refunds and payouts.

## Deployment and topology
Inspect the actual repository, hosting and infrastructure before selecting services, deployment topology or database technology. Do not assume a framework, cloud provider, database engine or microservice strategy from this conceptual document.

## Suggested portal URL layout
These are suggestions only, not confirmed deployed routes:
- Main public website: domain root.
- `/farmer`
- `/dddp`
- `/franchise`
- `/partner`
- `/admin`
- `/admin/analytics`

## Security boundaries
- Public read APIs return only approved public farm fields.
- Each partner sees only its authorized scope.
- Staff has scoped queues and permissions.
- Admin actions require server-side checks and audit.
- Secrets and service credentials remain server-side.
