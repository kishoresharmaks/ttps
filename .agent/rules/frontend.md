---
trigger: model_decision
description: Frontend rules for apps/web, apps/portal (Next.js 16 / React 19 / Tailwind v4), and apps/mobile (Expo).
---

# Frontend Rules (TTPS)

- **Apps & ports:** `apps/web` runs on port `3000` (locale-prefixed routes under `src/app/[locale]/`); `apps/portal` runs on port `3001` (role routes under `/farmer`, `/dddp`, `/franchise`, `/partner`, `/staff`, `/admin`); `apps/mobile` is Expo React Native (`src/App.tsx`, `src/mobile-api.ts`).
- **Next.js agent rule:** Respect `apps/web/AGENTS.md` and `apps/portal/AGENTS.md` — check `node_modules/next/dist/docs/` inside the app only when working on Next.js-specific APIs that may have breaking changes in Next 16.
- **Keep logic out of UI:** Use `apps/web/src/lib/public-api.ts`, `apps/portal/src/lib/portal-api.ts`, and `apps/mobile/src/mobile-api.ts` for API calls; keep authorization and domain rules on the backend.
- **UI & state standards:** Handle loading, empty, error, success, and permission-denied states. Use `@ttps/shared` i18n/translations (`en`, `ta`).
- **Privacy & security:** Never render private farmer emails, internal review notes, or unconsented contact numbers on public customer routes; never rely on client route guards as security.
