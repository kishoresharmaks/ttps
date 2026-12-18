---
trigger: model_decision
description: Monorepo architecture, workspace boundaries, and TTPS phase/role constraints.
---

# Architecture Rules (TTPS)

- **Workspace layout (`pnpm-workspace.yaml`, `turbo.json`):**
  - `apps/api` (`@ttps/api`): Central NestJS 12 modular monolith, Prisma 7 + PostgreSQL/PostGIS, Redis.
  - `apps/web` (`@ttps/web`): Customer public website (Next.js 16, port 3000).
  - `apps/portal` (`@ttps/portal`): Farmer, DDDP, Franchise, Independent Partner, Staff, and Admin web portals (Next.js 16, port 3001).
  - `apps/mobile` (`@ttps/mobile`): Customer Android/iOS app (Expo / React Native 0.89).
  - `packages/shared` (`@ttps/shared`): Shared TypeScript contracts, Zod schemas, roles, locales, i18n.
- **Single source of truth:** All web portals and the mobile app connect to `apps/api`. Do not duplicate business state in client apps.
- **Role & brand boundaries:** Customer uses web + mobile; all other roles use `apps/portal`. Independent Network Partners keep their own branding; DDDPs are district-scoped farmer-support roles (one active DDDP per farm, same district).
- **Phase discipline:** Respect Phase 1 vs Phase 2/3 feature gating documented in `AGENTS.md` and `docs/01-business/PROJECT_ROADMAP.md`.
- **Canonical map:** Read `docs/ai/ARCHITECTURE-SUMMARY.md` instead of rescanning `apps/*`.
