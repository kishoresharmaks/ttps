# Deployment Guide

This is a deployment checklist, not a provider-specific runbook. Confirm actual hosting, environments and CI/CD from the repository and infrastructure.

## Environments
Define development, test/staging and production boundaries. Keep credentials and data isolated. Do not use production personal data in local tests unless explicitly approved and protected.

## Release checklist
- Confirm approved scope and release commit.
- Review changes and database migrations.
- Run lint, type checks, unit/integration/E2E tests.
- Run security/dependency scans.
- Verify environment variables and secret references.
- Verify database backup and restore plan.
- Confirm health checks, logs, metrics and alerting.
- Confirm rollback procedure.
- Verify public farm data and contact links.
- Verify role permissions and privileged actions.
- Smoke-test mobile app and all affected web portals.
- Record deployment result and release notes.

## Safety
Never deploy, alter DNS, rotate production credentials or run destructive migrations without explicit authorization. A successful build alone does not prove a successful production deployment.
