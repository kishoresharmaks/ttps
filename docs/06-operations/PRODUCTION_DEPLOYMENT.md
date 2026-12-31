# TTPS Production Deployment (`indihub-vps`)

Non-Docker, no-Redis production deployment on Ubuntu 24.04 (`vmi3490799`, `62.72.43.30`) using Node.js 22, pnpm 11, PostgreSQL 16, PM2, Nginx, and Certbot SSL.

## 1. Domains & Port Allocation

All application ports are bound strictly to `127.0.0.1` in the unused `5000` series (existing unrelated services on `3000-4030` and `5432`/`6379` are untouched).

| Service | PM2 Name | Internal Address | Production Domain |
| :--- | :--- | :--- | :--- |
| Customer Web (`apps/web`) | `ttps-web` | `127.0.0.1:5001` | `https://thathathotam.com` |
| Identity & Role Portals (`apps/portal`) | `ttps-portal` | `127.0.0.1:5002` | `https://identity.thathathotam.com` |
| Backend API (`apps/api`) | `ttps-api` | `127.0.0.1:5003` | `https://thatha-prod.thathathotam.com` |

## 2. Redis Disabled

TTPS runs without Redis (`REDIS_URL` is omitted from `/var/www/ttps/apps/api/.env`):
- `RedisThrottlerStorage` automatically falls back to NestJS in-memory throttling when `REDIS_URL` is unset.
- `ReadinessService` skips Redis connections and reports `not_configured`.

## 3. PostgreSQL Database

The Prisma CLI loads `apps/api/.env` first, then the workspace root `.env`. Keep the server database URL in `apps/api/.env`; run `pnpm db:migrate` from `apps/api` only after a verified backup and migration rehearsal.

- Database: `ttps_prod`
- Application role: `ttps_app` (least privilege on `ttps_prod` only)
- Connection: local loopback `127.0.0.1:5432` (credentials stored only in `/var/www/ttps/apps/api/.env`, mode `600`)

## 4. Environment Files (mode `600`)

- `/var/www/ttps/apps/api/.env`: `NODE_ENV=production`, `API_HOST=127.0.0.1`, `API_PORT=5003`, `TRUST_PROXY=1`, `APP_WEB_BASE_URL`, `APP_PORTAL_BASE_URL`, `CORS_ORIGINS`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `MFA_ENCRYPTION_KEY`, `QR_PASS_SIGNING_SECRET`, `MEDIA_STORAGE_DRIVER=local`, `MEDIA_LOCAL_DIR=/var/www/ttps/apps/api/uploads`, `PAYMENTS_SANDBOX_ENABLED=false`, `OFFLINE_PAYMENTS_ENABLED=false`, `RAZORPAY_*`, `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_SENDER_EMAIL`, `SMS_PROVIDER=disabled`.
- `/var/www/ttps/apps/web/.env.production`: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PORTAL_URL`.
- `/var/www/ttps/apps/portal/.env.production`: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WEB_URL`, `NEXT_PUBLIC_SITE_URL`.

## 5. Remaining Manual / Privileged Steps

1. **Run privileged DB & Nginx setup** (staged at `/tmp/setup-root.sh` and `/tmp/nginx-*.conf`):
   ```bash
   sudo bash /tmp/setup-root.sh && rm -f /tmp/setup-root.sh
   ```
2. **Add live Razorpay & Brevo keys** to `/var/www/ttps/apps/api/.env` (replace `REPLACE_WITH_LIVE_*` values).
3. **Run Prisma migrations and start `ttps-api`**:
   ```bash
   cd /var/www/ttps/apps/api && pnpm db:migrate && cd /var/www/ttps && pm2 start ecosystem.config.cjs --only ttps-api && pm2 save
   ```
4. **Update DNS A records** to `62.72.43.30` for:
   - `thathathotam.com` (and `www.thathathotam.com`)
   - `identity.thathathotam.com`
   - `thatha-prod.thathathotam.com`
5. **Issue Let's Encrypt SSL certificates** once DNS resolves to `62.72.43.30`:
   ```bash
   sudo certbot --nginx -d thathathotam.com -d www.thathathotam.com -d identity.thathathotam.com -d thatha-prod.thathathotam.com
   sudo certbot renew --dry-run
   ```

## 6. Operations Commands

```bash
# PM2 status / restart / logs
pm2 list
pm2 restart ttps-api ttps-web ttps-portal
pm2 logs ttps-api --lines 100

# Nginx validation & reload
sudo nginx -t && sudo systemctl reload nginx

# Database backup (run as postgres or with DATABASE_URL)
pg_dump -Fc -U ttps_app -h 127.0.0.1 ttps_prod > /var/backups/ttps_prod_$(date +%F).dump
```
