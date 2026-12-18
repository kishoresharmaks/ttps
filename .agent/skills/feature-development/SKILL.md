---
name: feature-development
description: >-
  Implement a TTPS feature with minimal context waste: verify scope against docs,
  inspect only affected modules, reuse @ttps/shared and existing services, and run
  package-scoped validation. Use when building or extending a feature.
---

# Feature Development

## Steps

1. **Confirm requirements & scope:** Read only the relevant spec in `docs/02-product/` and `AGENTS.md` phase/product rules (e.g., Phase 1 vs Phase 2/3, RBAC, DDDP/partner invariants).
2. **Locate affected modules:** Use [MODULE-INDEX.md](../../../docs/ai/MODULE-INDEX.md) and `.agent/scripts/search-code.sh` to find the controller/service, shared types, and UI client files.
3. **Draft a concise plan:** List exact files to change, schema/API contract impact, and authorization checks before editing.
4. **Reuse existing primitives:** Reuse `@ttps/shared` schemas/roles/i18n, `PrismaService`, `JwtAuthGuard`/`RbacGuard` decorators, `ZodValidationPipe`, and existing API clients (`public-api.ts`, `portal-api.ts`, `mobile-api.ts`).
5. **Implement minimal changes:** Edit only required files; avoid unrelated refactoring.
6. **Validate affected packages:** Run package-scoped checks first (`pnpm --filter <pkg> lint`, `typecheck`, `test`), then `pnpm build` / full suite if shared contracts changed. Update affected `docs/` and `TASK_TRACKER.md` only as required by `AGENTS.md`.

## Validation

- Verify lint, typecheck, and targeted tests pass after the final edit, and confirm authorization + server-side Zod validation are present on new endpoints.
