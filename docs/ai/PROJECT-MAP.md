# Project Map (`ttps-monorepo`)

## Workspace Structure
- `apps/api` (`@ttps/api`) — Central NestJS 12 backend API, Prisma 7 ORM, PostgreSQL/PostGIS, Redis.
- `apps/web` (`@ttps/web`) — Public customer website (Next.js 16, Tailwind CSS v4, port `3000`).
- `apps/portal` (`@ttps/portal`) — Role-based portals for Farmer, DDDP, Franchise, Independent Partner, Staff, and Admin (Next.js 16, `@cloudflare/kumo`, port `3001`).
- `apps/mobile` (`@ttps/mobile`) — Customer mobile app (Expo 58 / React Native 0.89).
- `packages/shared` (`@ttps/shared`) — Shared TypeScript types, Zod schemas, roles, locales (`en`, `ta`), and domain constants.
- `scripts/` — Dev orchestration (`scripts/dev-stack.mjs`).
- `docs/` — Product, architecture, development, operations, and AI docs (`docs/01-business`..`docs/06-operations`, `docs/ai`).
- `.agent/` & `.agents/` — AI rules, scripts, and skills (`AGENTS.md`, `GEMINI.md`).

## Entry Points
- **API:** `apps/api/src/main.ts` -> `apps/api/src/app.module.ts`
- **Web:** `apps/web/src/app/layout.tsx`, `apps/web/src/app/page.tsx`, `apps/web/src/app/[locale]/layout.tsx`, `apps/web/src/app/[locale]/page.tsx`
- **Portal:** `apps/portal/src/app/layout.tsx`, `apps/portal/src/app/page.tsx`
- **Mobile:** `apps/mobile/index.ts` -> `apps/mobile/src/App.tsx`
- **Shared:** `packages/shared/src/index.ts`

## Key Configuration Files
- Root: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `docker-compose.yml`, `.env.example`, `.github/workflows/ci.yml`
- API: `apps/api/package.json`, `apps/api/nest-cli.json`, `apps/api/prisma/schema.prisma`, `apps/api/prisma7.config.ts`, `apps/api/src/config/env.ts`
- Web / Portal: `apps/web/next.config.ts`, `apps/portal/next.config.ts` (both transpile `@ttps/shared`), `apps/*/eslint.config.mjs`, `apps/*/tsconfig.json`
- Mobile: `apps/mobile/app.json`, `apps/mobile/babel.config.js`, `apps/mobile/metro.config.js`

## Paths Excluded from AI Scans
`node_modules/`, `.next/`, `dist/`, `build/`, `coverage/`, `.git/`, `.turbo/`, `.expo/`, `apps/api/generated/`, `apps/api/uploads/`.

## Skill Selection (`.agent/skills` vs `.agents/skills`)
Both skill directories coexist intentionally without duplicating each other; load only the skills needed for the active task:

- **`.agent/skills/` (6 workflow runbooks — token-efficient execution):** Governs *how* to explore, plan, edit, review, optimize, and document in this monorepo (`codebase-exploration`, `feature-development`, `bug-fixing`, `code-review`, `performance-optimization`, `documentation`).
- **`.agents/skills/` (31 specialized domain/stack checklists — load on demand only):**
  - *Backend / Auth / DB:* `auth-specialist`, `authentication-oauth`, `prisma`, `postgresql-code-review`, `postgresql-optimization`, `sql-optimization`, `rate-limiting`
  - *Frontend / Mobile / UI:* `nextjs-app-router`, `forms-validation`, `i18n`, `react-container-presentation-component`, `react19-concurrent-patterns`, `react-audit-grep-patterns`, `react-native-specialist`, `web-design-reviewer`, `landing-page-conversion-audit`
  - *Security / Review / Testing / Perf:* `security-review`, `security-hardening`, `security-owasp`, `secret-scanning`, `review-and-refactor`, `test-gap-audit`, `typescript-strict`, `webapp-testing`, `playwright-explore-website`, `playwright-generate-test`, `web-performance-investigation`
  - *Meta / Repo:* `create-architectural-decision-record`, `suggest-awesome-github-copilot-agents`, `suggest-awesome-github-copilot-instructions`, `suggest-awesome-github-copilot-skills`

| Task / Workflow | Load Primary (`.agent/skills`) | Load On-Demand (`.agents/skills`) |
|---|---|---|
| Exploring / tracing a flow | `codebase-exploration` | None unless inspecting auth/DB patterns |
| Backend endpoint / Prisma change | `feature-development` | `prisma`, `typescript-strict`, `auth-specialist` or `rate-limiting` |
| Web / Portal / Mobile UI work | `feature-development` | `nextjs-app-router`, `forms-validation`, `i18n`, or `react-native-specialist` |
| Bug investigation & fix | `bug-fixing` | `webapp-testing` (UI bugs) or `test-gap-audit` |
| Security or PR code review | `code-review` | `security-review`, `postgresql-code-review`, `secret-scanning` |
| Slow query or UI trace audit | `performance-optimization` | `postgresql-optimization`, `sql-optimization`, `web-performance-investigation` |
| Updating docs / ADRs | `documentation` | `create-architectural-decision-record` (ADRs only) |
