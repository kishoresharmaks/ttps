# Architecture Summary (Verified Repository State)

## Monorepo & Tooling
- **Orchestration:** Turborepo (`turbo.json`) + `pnpm@11.9.0` (`pnpm-workspace.yaml`), TypeScript `5.9.x` (`strict: true`, `noUncheckedIndexedAccess: true` in `tsconfig.base.json`), Vitest `5.1.x`, ESLint `9.x`.
- **Shared Package:** `packages/shared` (`@ttps/shared`) exports domain contracts, roles, locales (`en`, `ta`), pagination, and Zod schemas consumed by all apps.

## Frontend Architecture
- **Customer Web (`apps/web`, port `3000`):** Next.js 16 App Router + React 19 + Tailwind CSS v4 + Three.js (`@react-three/fiber`, `@react-three/drei`, `gsap`, `motion`). Locale-scoped routes live under `apps/web/src/app/[locale]/` (`/farms`, `/farms/[slug]`, `/bookings`, `/my-experiences`, `/account`, `/login`, `/register`, `/forgot-password`, `/verify-email`, `/help`, `/privacy`, `/terms`). API integration via `apps/web/src/lib/public-api.ts`.
- **Portals Web (`apps/portal`, port `3001`):** Next.js 16 App Router + React 19 + Tailwind CSS v4 + `@cloudflare/kumo` + `lucide-react` + `@phosphor-icons/react` + `jsqr`. Role workspaces live under `apps/portal/src/app/` (`/farmer`, `/dddp`, `/franchise`, `/partner`, `/staff`, `/admin`, `/accept-invite`, `/verify-email`). API integration via `apps/portal/src/lib/portal-api.ts` and `apps/portal/src/lib/use-portal-session.ts`.
- **Customer Mobile (`apps/mobile`):** Expo 58 + React Native 0.89 (`apps/mobile/src/App.tsx`), using `apps/mobile/src/mobile-api.ts` and `@ttps/shared` translations.

## Backend Architecture (`apps/api`, default `API_PORT=4000`)
- **Framework:** NestJS 12 modular monolith (`apps/api/src/app.module.ts`) with Swagger docs mounted at `/docs` when `NODE_ENV !== 'production'` (`apps/api/src/main.ts`).
- **Global Guards (`APP_GUARD`):** `ThrottlerGuard` (60s window, 120 req default), `JwtAuthGuard`, and `RbacGuard`.
- **Domain Modules:** `AuthModule`, `AdminOpsModule`, `DddpModule`, `DistrictsModule`, `FarmerModule`, `MediaModule`, `NotificationsModule`, `PartnersModule`, `MarketplaceModule`, `HealthModule`, `PortalsModule`, `PublicModule`, `PrismaModule`.
- **Storage & Notifications:** Media storage abstracts `local` (`apps/api/uploads`) vs `s3` (`MEDIA_STORAGE_DRIVER`); email (`disabled` | `brevo` | `fake`) and SMS (`disabled` | `webhook` | `fake`) adapters live in `apps/api/src/notifications/`.

## Database Architecture
- **Engine:** PostgreSQL with PostGIS (`postgis/postgis:16-3.4-alpine` in `docker-compose.yml`) and Redis (`redis:7-alpine`).
- **ORM:** Prisma 7 (`apps/api/prisma/schema.prisma`) generating client to `apps/api/generated/prisma` and connecting via `@prisma/adapter-pg` (`apps/api/src/prisma/prisma.service.ts`).
- **Schema Domains (`schema.prisma`):** Users/Roles/Permissions/Sessions/Invites/Tokens, Districts & Staff scopes, FarmerProfiles & Farms (media, activities, facilities, food, revisions, verification, capacity reviews), DDDP profiles/requests/assignments/field notes, Partners & commercial overrides, Marketplace/Phase 2-3 models (experiences, slots, bookings, QR passes, payments/webhooks/refunds, reviews, earnings/payouts, trips, loyalty, governance tickets, compliance).

## Authentication & Authorization Flow
- **Password & Token Model (`docs/03-architecture/AUTHENTICATION_AND_AUTHORIZATION.md`, `apps/api/src/auth/`):** Argon2id password hashing; short-lived HS256 JWT access tokens (`JWT_ACCESS_TTL_SECONDS`, default `900s`) paired with SHA-256-hashed opaque refresh tokens in PostgreSQL `Session`.
- **Session Validation (`JwtAuthGuard`):** Protected requests verify JWT `sub` and `sid` against PostgreSQL `Session` (`revokedAt`, `expiresAt`, `user.status`) so logout/suspension takes effect immediately.
- **Deny-by-default RBAC (`RbacGuard`):** Routes without `@Public()`, `@Authenticated()`, `@RequireRoles(...)`, or `@RequirePermissions(...)` are denied (`FORBIDDEN_UNCONFIGURED_ROUTE`). Staff/Admin routes enforce TOTP MFA (`@RequireMfa()`).
- **Additional Flows:** Google ID token verification (`google-auth-library`), email verification/password reset via SHA-256 `EmailActionToken` (`apps/api/src/auth/auth.controller.ts`).

## Local Dev & CI Architecture
- **Local Stack:** `scripts/dev-stack.mjs` runs `docker compose up -d` (if Docker Compose is available) then `pnpm dev`.
- **CI (`.github/workflows/ci.yml`):** GitHub Actions `verify` job (Node 24, pnpm) validates `docker compose config --quiet`, installs with `--frozen-lockfile`, runs `prisma validate`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`.
