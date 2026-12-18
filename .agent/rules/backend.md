---
trigger: model_decision
description: Backend rules for apps/api (NestJS 12, Prisma 7, Argon2id, JWT/RBAC/MFA, transactions, and storage).
---

# Backend Rules (TTPS)

- **Modular NestJS structure:** Domain modules live under `apps/api/src/<domain>/` and are wired in `apps/api/src/app.module.ts`.
- **Deny-by-default auth & RBAC:** Global `ThrottlerGuard`, `JwtAuthGuard`, and `RbacGuard` (`APP_GUARD`) enforce access. Every route must declare `@Public()`, `@Authenticated()`, `@RequireRoles(...)`, or `@RequirePermissions(...)`, and privileged Staff/Admin routes enforce `@RequireMfa()`.
- **Database & Prisma 7:** Schema is `apps/api/prisma/schema.prisma` (outputs to `apps/api/generated/prisma`, uses `@prisma/adapter-pg`). Use `prisma.$transaction(...)` for multi-record invariants (e.g., DDDP assignment/reassignment, farm lifecycle transitions, bookings/ledger).
- **Privacy & auditability:** Public endpoints (`PublicModule`) must strip private farmer emails and non-consented numbers. Record sensitive state transitions in `AuditLog`.
- **Storage & notifications:** Use `MediaModule` (`MEDIA_STORAGE_DRIVER`: `local` | `s3`) and `NotificationsModule` adapters rather than direct FS/HTTP calls in domain services.
