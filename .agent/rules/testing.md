---
trigger: model_decision
description: Testing, linting, typechecking, and concise validation commands for TTPS packages.
---

# Testing & Validation Rules (TTPS)

- **Targeted checks first (token-saving):** Run package-scoped commands during iteration:
  - `pnpm --filter @ttps/shared test` (or `typecheck`, `lint`)
  - `pnpm --filter @ttps/api test` (unit specs; excludes `*.integration.spec.ts`)
  - `pnpm --filter @ttps/api test:db` (DB integration specs; requires PostgreSQL)
  - `pnpm --filter @ttps/web test` / `pnpm --filter @ttps/portal test` / `pnpm --filter @ttps/mobile test`
- **Full verification before completion:** Use `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` (via Turborepo) when cross-package contracts or shared types change.
- **Test runner:** Vitest (`vitest run`) across all workspaces; Supertest + `@nestjs/testing` in `apps/api`.
- **Security & domain invariants:** Verify RBAC deny-by-default, IDOR/ownership checks, district matching for DDDP, and public PII redaction when modifying auth, farms, DDDP, or public APIs.
- **Evidence rule:** Only report tests as passing after running them on the final edit, noting exact scope (unit vs `test:db`).
