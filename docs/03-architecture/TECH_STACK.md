# Tech Stack and Hosting
**Status:** Approved (owner asked for the best option).

| Layer | Choice |
|---|---|
| Repository | Turborepo + pnpm, TypeScript |
| Web | Next.js, Tailwind CSS |
| Mobile | React Native (Expo) |
| API | NestJS modular monolith, REST + OpenAPI |
| Database | PostgreSQL + PostGIS, Prisma (raw SQL for geo queries) |
| Cache and jobs | Redis + BullMQ |
| Photos | S3-compatible object storage outside the VPS, behind a storage interface |
| Hosting | VPS with Docker Compose, Caddy or Nginx for HTTPS |
| CI and errors | GitHub Actions, Sentry |

## Layout
    apps/web      public site (customer)
    apps/portal   farmer, admin/staff and later partner portals, role-based
    apps/mobile   customer app
    apps/api      NestJS
    packages/shared   types, validation, translations

## VPS
- Suggested start: 4 vCPU, 8 GB RAM, India region. Load test before launch.
- Database and Redis are not exposed to the internet.
- SSH keys only, firewall on, regular updates.
- Daily database backups stored off the VPS; test a restore before launch.
- Separate staging from production data.

## Scaling order
1. Bigger VPS. 2. Database on its own server. 3. Multiple API instances behind a load balancer.
4. Split out media or notification workers. No microservices until measurements call for it.
