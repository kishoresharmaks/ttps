# Known Issues and Verification Register

This file starts with items the master product document marked as unresolved or requiring verification at its December 2026 checkpoint. Re-check the current repository and environment before relying on these as current facts.

- [x] Complete Phase 1 integration and verify customer-facing release readiness. Checked: 2026-12-16 (all Phase 1/2 code & DB integration tests pass; release to real customers remains gated on live provider credentials/infrastructure below).
- [ ] Verify current status of unmerged development work and integration dependencies (local remediation verified 2026-12-16; awaiting production credential provisioning & VPS deployment verification).
- [ ] Verify production authentication/OTP and SMS infrastructure readiness (generic `SmsProviderAdapter` + customer OTP verification implemented & fake-tested 2026-12-16; live SMS vendor selection/credentials/consent wording still pending owner decision `D-041`).
- [x] Verify separate DDDP login/panel, directory UI and farmer-DDDP messaging status. Checked: 2026-12-16 (`dddp.integration.spec.ts` & `/dddp/*` portals verified; private login phone redacted in `dddp.service.ts`).
- [x] Verify franchise and independent partner portal implementation against approved detailed requirements. Checked: 2026-12-16 (`partners.integration.spec.ts` + full `updateFarmDetails` persistence & branding checks verified).
- [x] Verify all planned analytics event sources exist and are authoritative. Checked: 2026-12-16 (`public.integration.spec.ts` + `AnalyticsCharts.test.ts`; intent-only call/WhatsApp metrics reconciled directly against persisted PostgreSQL records).
- [ ] Verify production AI provider; prior checkpoint described a fake/test provider foundation (marked `UNAVAILABLE_PLANNED` in `GET /public/analytics/summary` & `/admin/analytics` per `D-038`; severity: Low until AI BI scope is approved).
- [ ] Verify scheduled reports and operational monitoring (scheduled reports marked `UNAVAILABLE_PLANNED` in `/admin/analytics` per `D-038`; automated booking expiry `@Cron` active in `@ttps/api`).
- [ ] Verify database privilege review, migrations, role policies and production audit (12 migrations validated on empty disposable DB + current `ttps` DB 2026-12-16; production DB role least-privilege audit pending prod provisioning).
- [x] Verify complete regression tests against the same reviewed release source. Checked: 2026-12-16 (`pnpm lint`, `pnpm typecheck`, `pnpm test` 40/40, `pnpm build`, and `test:db` 14 files / 15 tests all pass cleanly).
- [ ] Verify security CI enforcement and independent review arrangements (CI workflow updated, independent pen-test / production secret audit pending deployment).
- [ ] Verify deployment and rollback evidence (blocked until VPS deployment).
- [ ] Native Android (`.apk`/`.aab`) and iOS (`.ipa`) builds + native Razorpay Checkout SDK integration not executed locally (Windows workstation only ran Expo web bundle export `pnpm --filter @ttps/mobile build`; mobile Razorpay bookings open web checkout URL until custom native dev client builds are configured). Owner: Mobile / Project owner. Checked: 2026-12-16. Severity: Medium.
- [ ] Owner policy conflict (`D-040`): `BUSINESS_RULES.md` states DDDP assignment occurs after verification submission, while `F-304` `dddp-ops.integration.spec.ts` covers `DRAFT`-stage farmer DDDP requests and onboarding help. Owner decision needed before changing runtime eligibility. Checked: 2026-12-16. Severity: Low.

For every item, add owner, evidence, date checked, severity and next action. Do not assume an old checkpoint remains current.

## Open items (14 Dec 2026)
- [ ] SMS OTP provider and registration not set up.
- [ ] Launch districts not chosen.
- [ ] Farmer subscription: amount, timing and collection method not confirmed. Do not build billing.
- [ ] Partners are being advertised to, while their portals are Step 7. Decide how to record enquiries until then.
- [ ] Check that advertisements do not present unbuilt features as live.
- [ ] Confirm domain spelling `thathathotam.com`.
- [ ] F-101 Docker Compose live startup (`docker-compose.yml` for `postgis/postgis:16-3.4-alpine` and `redis:7-alpine`) not executed locally because Docker is not installed on the local development workstation (to be verified on server/Docker host). Owner: Project owner / infra. Checked: 2026-12-14. Severity: Medium. Next action: Run `docker compose config --quiet` and `docker compose up -d` on the target server/Docker host.
- [ ] Local PostGIS extension missing on local PostgreSQL 18 (`127.0.0.1:5432`): `ttps` database created and connected, but `pg_available_extensions` has no `postgis` packages installed locally yet. Owner: Project owner / infra. Checked: 2026-12-14. Severity: Medium (blocks geo queries in F-102+). Next action: Install PostGIS for PostgreSQL 18 locally (via Stack Builder) or run on the target server with PostGIS.
- [ ] Local Redis not installed/running on Windows workstation (`127.0.0.1:6379`): `apps/api` `GET /health` reports `services.redis: "down"` locally (`services.database: "up"`). Owner: Project owner / infra. Checked: 2026-12-14. Severity: Medium. Next action: Install/start Redis locally or verify against the target server Redis instance.

## D-042 follow-up gaps (checked 2026-12-17)
- [x] Owner bulk slot UI and customer web/mobile group, trip and loyalty screens implemented; customer and owner workflows browser-checked using API mocks. Owner: Engineering. Severity: Resolved.
- [x] Dedicated PostgreSQL integration coverage added and passed for Pay on Arrival cap/concurrency, exact no-show expiry boundary, and group/trip/loyalty ownership/concurrency. Owner: Engineering. Severity: Resolved.
- [x] Analytics CSV API now has integration checks for Admin/MFA authorization, response type, click-intent labeling and private-data exclusion. Owner: Engineering. Severity: Resolved.
- [x] Analytics category CSV browser download interaction and authenticated Admin filters/pagination verified in a live Admin MFA session (`2026-12-18`: `/admin/analytics` district filter, `/admin/reports` `ttps-discovery-report.csv` download, and `/admin/audit` action filter + pagination all passed with 0 errors). Owner: Engineering. Severity: Resolved.
- [ ] Native Android/iOS builds and live Brevo/SMS/Razorpay providers were not verified. Android SDK path configured on this Windows workstation does not exist; Xcode is unavailable on Windows; no provider credential environment variables are configured. Owner: Project/Infra. Severity: Medium. Next action: configure Android SDK and build Android; use a macOS runner for iOS; configure provider secrets securely and verify sandbox/live flows.

## Admin portal audit (checked 2026-12-17)
- [ ] `/staff/qr` is labeled “QR Check-In Scanner” and its specification says scanning, but `GatePassCheckInCard` only supports manual pass-code and verification-code entry; there is no camera/QR decoder. The verify/check-in/check-out API calls are wired. Owner: Product/Engineering. Severity: Low. Next action: either implement camera scanning with supported-browser fallback or rename the UI/spec to manual pass verification.
- [x] Authenticated Admin MFA browser workflows verified (`2026-12-18`: signed in as `admin@ttps.local` with TOTP MFA and verified `/admin`, `/admin/analytics`, `/admin/reports`, `/admin/audit`, `/admin/revenue`, `/admin/finance`, `/admin/settings`, `/admin/qr`, `/admin/users`, `/admin/bookings`, `/admin/reviews`, `/admin/districts`, and `POST /auth/logout` with 0 console/HTTP errors). Owner: Engineering. Severity: Resolved.
