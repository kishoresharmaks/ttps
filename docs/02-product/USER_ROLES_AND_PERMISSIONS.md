# TTPS User Roles and Permissions

## Platform allocation
| User type | Interface | Main purpose |
|---|---|---|
| Customer / Visitor | Website and Android/iOS mobile app | Discover farms, view information, directions and contact farmers |
| Farmer | Website portal | Manage farmer account and farm applications/profiles |
| DDDP | Website portal | Support farmers and district network development |
| Franchise Partner | Website portal | Operate under TTPS franchise brand and standards |
| Independent Network Partner | Website portal | Participate in TTPS network while retaining own brand |
| Admin | Website dashboard | Govern platform, users, approvals, partners and configuration |
| Staff / Operations | Website portal | Perform assigned verification, support and operational workflows |

## Role responsibility summary
### Customer / Visitor
Browse public farms, search by location, view approved farm details, get directions, call/WhatsApp farmer, share/copy farm link. Login is not mandatory for public browsing. Registration/profile features should be enabled only where approved.

### Farmer
Register, manage profile, create/manage multiple farm records, upload photos, enter activities/facilities/food/location details, preview and submit applications, track status, respond to correction requests and request DDDP assistance.

### DDDP
Support farmers, identify potential farms, guide applications, help assess readiness, conduct/support follow-ups as authorized, coordinate district network development and report feedback. DDDP does not make final TTPS approval decisions.

### Franchise Partner
Complete franchise onboarding, agreements and training; follow operating standards; participate in compliance, inspections, corrective actions, fee records and approved marketing resources.

### Independent Network Partner
Manage/promote its existing farm business through the network while retaining its own identity. Future tools may include booking, calendars, payments, reviews and analytics after approval.

### Admin
Govern users and organizations, farm verification and publication, DDDP directory/assignments, capacity approvals, media moderation, role configuration, reference data and audit controls.

### Staff / Operations
Handle assigned application reviews, verification, correction requests, support, listing quality, safety, complaints/incidents and operational monitoring. Access must be scoped to assigned permissions.

## Permission design principles
- Deny by default; grant minimum required permissions.
- Enforce permissions on the server and data layer, not only in UI.
- Separate view, create, update, submit, approve, reject, suspend, assign, reassign, export and configure actions.
- Staff permissions are not automatically Admin permissions.
- Finance privileges are separate and primarily relevant to Phase 2.
- **Admin & Staff governance actions require stronger authentication and audit.**
- Record actor, target, action, timestamp, reason and before/after state for sensitive decisions where appropriate.

## Initial permission matrix (design baseline)
| Capability | Customer | Farmer | DDDP | Franchise | Independent | Staff | Admin |
|---|---:|---:|---:|---:|---:|---:|---:|
| Browse public farms | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Manage own farmer profile | No | Yes | No | No | No | No | Controlled |
| Manage own farm | No | Own farms | Assigned support only | Franchise scope* | Own business | Assigned workflow* | Yes |
| Submit farm for verification | No | Yes | No | As approved* | As approved* | No | Yes |
| Final farm approval | No | No | No | No | No | Only if explicitly delegated | Yes |
| Request DDDP support | No | Yes | — | No | No | Assist | Yes |
| Assign/reassign DDDP | No | No | No | No | No | Authorized staff only | Yes |
| Manage franchise compliance | No | No | No | Own franchise scope* | No | Assigned role* | Yes |
| Platform-wide user/role config | No | No | No | No | No | No | Admin |
| Finance operations | No | No | No | Future scope | Future scope | Finance role only, Phase 2 | Authorized Finance/Admin |

`*` Exact scope and permissions require product-owner confirmation and must be implemented as explicit scoped permissions, not assumed global access.

This matrix is a starting point. Convert it into granular permission keys and test every protected API.
