# Environment Variables

Maintain an inventory of environment variables in the repository, but never commit actual secret values.

For each variable document:
- Name.
- Purpose.
- Required/optional.
- Which application/service uses it.
- Environment(s) where needed.
- Secret or non-secret classification.
- How it is provisioned/rotated.
- Safe example using placeholders only.

Rules:
- API Swagger documentation is disabled unless `ENABLE_API_DOCS=true` is set in a non-production environment. Keep this unset on public servers.
- Production API startup requires `DATABASE_URL`, a dedicated `MFA_ENCRYPTION_KEY` of at least 32 characters, public HTTPS web/portal URLs, and exact HTTPS `CORS_ORIGINS` entries.
- Commit `.env.example` with placeholders, not real values.
- Keep production secrets in an approved secret manager/environment.
- Never print secrets in logs or agent responses.
- Validate required configuration at startup.
- Do not invent provider credentials or assume integrations are configured.

## F-101 inventory (current baseline)

| Name | Purpose | Required | Service(s) | Environment(s) | Classification | Provisioning / Rotation | Safe Example |
|---|---|---|---|---|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `test`, `production`) | Optional (defaults to `development`) | `apps/api`, `apps/web`, `apps/portal` | All | Non-secret | Env config | `development` |
| `API_PORT` | HTTP port for NestJS API | Optional (defaults to `4000`) | `apps/api` | All | Non-secret | Env config | `4000` |
| `CORS_ORIGINS` | Comma-separated allowed web origins | Optional (defaults to `http://localhost:3000,http://localhost:3001`) | `apps/api` | All | Non-secret | Env config | `http://localhost:3000,http://localhost:3001` |
| `NEXT_PUBLIC_API_URL` | Base URL for central API used by Next.js clients | Optional in F-101 | `apps/web`, `apps/portal` | All | Non-secret | Env config | `http://localhost:4000` |
| `EXPO_PUBLIC_API_URL` | Base URL for central API used by Expo mobile app | Optional in F-101 | `apps/mobile` | All | Non-secret | Env config | `http://localhost:4000` |
| `POSTGRES_USER` | PostgreSQL container username | Required for Docker Compose | `postgres` (Docker Compose) | Local / Server | Secret / Credential | `.env` / secret manager; rotate with DB user update | `ttps` |
| `POSTGRES_PASSWORD` | PostgreSQL container password | Required for Docker Compose | `postgres` (Docker Compose) | Local / Server | Secret | `.env` / secret manager; rotate via `ALTER USER` | `change_me_local_dev_only` |
| `POSTGRES_DB` | PostgreSQL database name | Required for Docker Compose | `postgres` (Docker Compose) | Local / Server | Non-secret | Env config | `ttps` |
| `POSTGRES_PORT` | Host port mapped to PostgreSQL (`127.0.0.1` bound) | Optional (defaults to `5432`) | `postgres` (Docker Compose) | Local / Server | Non-secret | Env config | `5432` |
| `DATABASE_URL` | PostgreSQL connection string for API/ORM | Optional in F-101; required in F-102+ | `apps/api` | All | Secret | `.env` / secret manager | `postgresql://ttps:change_me_local_dev_only@127.0.0.1:5432/ttps?schema=public` |
| `REDIS_PORT` | Host port mapped to Redis (`127.0.0.1` bound) | Optional (defaults to `6379`) | `redis` (Docker Compose) | Local / Server | Non-secret | Env config | `6379` |
| `REDIS_URL` | Redis connection string for cache/BullMQ | Optional in F-101 | `apps/api` | All | Secret (if auth enabled) | `.env` / secret manager | `redis://127.0.0.1:6379` |
| `JWT_ACCESS_SECRET` | HMAC secret (>= 32 chars) for signing access JWTs | Required for auth (`F-103+`) | `apps/api` | All | Secret | `.env` / secret manager | `replace_with_at_least_32_character_random_secret` |
| `JWT_ACCESS_TTL_SECONDS` | Access token lifetime in seconds | Optional (defaults to `900`) | `apps/api` | All | Non-secret | Env config | `900` |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh session lifetime in days | Optional (defaults to `30`) | `apps/api` | All | Non-secret | Env config | `30` |
| `MFA_ISSUER` | Issuer label in TOTP `otpauth://` URIs | Optional (defaults to `TTPS`) | `apps/api` | All | Non-secret | Env config | `TTPS` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID for ID-token verification | Optional (required for `/auth/google`) | `apps/api` | All | Non-secret | Env config | `your-google-client-id.apps.googleusercontent.com` |
| `MEDIA_STORAGE_DRIVER` | Media storage backend (`local` or `s3`) | Optional (defaults to `local`) | `apps/api` | All | Non-secret | Env config | `local` |
| `MEDIA_LOCAL_DIR` | Local directory for uploaded farm photos when driver is `local` | Optional (defaults to `uploads`) | `apps/api` | Local | Non-secret | Env config | `uploads` |
| `S3_ENDPOINT` | Custom S3-compatible endpoint (e.g. R2/MinIO) | Optional | `apps/api` | Staging / Prod | Non-secret | Env config | `https://<account>.r2.cloudflarestorage.com` |
| `S3_REGION` | S3 bucket region | Optional (defaults to `auto`) | `apps/api` | Staging / Prod | Non-secret | Env config | `auto` |
| `S3_BUCKET` | Target S3 bucket name | Required if `MEDIA_STORAGE_DRIVER=s3` | `apps/api` | Staging / Prod | Non-secret | Env config | `ttps-media` |
| `S3_ACCESS_KEY_ID` | S3 access key ID | Required if `MEDIA_STORAGE_DRIVER=s3` | `apps/api` | Staging / Prod | Secret | Secret manager | `replace_with_s3_access_key` |
| `S3_SECRET_ACCESS_KEY` | S3 secret access key | Required if `MEDIA_STORAGE_DRIVER=s3` | `apps/api` | Staging / Prod | Secret | Secret manager | `replace_with_s3_secret_key` |
| `S3_PUBLIC_BASE_URL` | Public CDN/bucket base URL for stored media URLs | Optional | `apps/api` | Staging / Prod | Non-secret | Env config | `https://media.thathathotam.com` |
| `APP_WEB_BASE_URL` | Base URL for customer verification & reset links | Required in prod | `apps/api` | All | Non-secret | Env config | `http://localhost:3000` |
| `APP_PORTAL_BASE_URL` | Base URL for portal verification & reset links | Required in prod | `apps/api` | All | Non-secret | Env config | `http://localhost:3001` |
| `EMAIL_PROVIDER` | Email adapter (`brevo`, `fake`, `disabled`) | Required in prod (`brevo`) | `apps/api` | All | Non-secret | Env config | `fake` |
| `BREVO_API_KEY` | Brevo Transactional Email v3 API key (`api-key` header) | Required when `EMAIL_PROVIDER=brevo` | `apps/api` | Staging / Prod | Secret | Secret manager | `replace_with_brevo_api_key` |
| `BREVO_API_BASE_URL` | Brevo API base URL | Optional (defaults to `https://api.brevo.com/v3`) | `apps/api` | All | Non-secret | Env config | `https://api.brevo.com/v3` |
| `EMAIL_SENDER_EMAIL` | Verified sender address for outbound mail | Required in prod | `apps/api` | All | Non-secret | Env config | `noreply@example.com` |
| `EMAIL_SENDER_NAME` | Display sender name for transactional emails | Optional | `apps/api` | All | Non-secret | Env config | `TTPS` |
| `SMS_PROVIDER` | Generic SMS OTP adapter (`disabled`, `webhook`, `fake`) | Optional (defaults `disabled` in prod/dev, `fake` in test) | `apps/api` | All | Non-secret | Env config | `disabled` |
| `SMS_GATEWAY_URL` | Outbound SMS gateway endpoint | Required when `SMS_PROVIDER=webhook` | `apps/api` | Staging / Prod | Non-secret | Env config | `https://sms-gateway.example.com/v1/send` |
| `SMS_GATEWAY_API_KEY` | Bearer API key for generic SMS adapter | Required when `SMS_PROVIDER=webhook` | `apps/api` | Staging / Prod | Secret | Secret manager | `replace_with_sms_api_key` |
| `SMS_GATEWAY_SENDER_ID` | Sender ID passed to SMS provider | Optional | `apps/api` | Staging / Prod | Non-secret | Env config | `TTPS` |
| `RAZORPAY_KEY_ID` | Razorpay checkout key ID (returned cleanly to client) | Required for Razorpay | `apps/api` | Dev / Staging / Prod | Non-secret | Env config | `rzp_test_replace_with_key_id` |
| `RAZORPAY_KEY_SECRET` | Razorpay API secret & HMAC checkout verification secret | Required for Razorpay | `apps/api` | Dev / Staging / Prod | Secret | Secret manager | `replace_with_razorpay_key_secret` |
| `RAZORPAY_WEBHOOK_SECRET` | Razorpay webhook HMAC-SHA256 signing secret | Required for Razorpay webhooks | `apps/api` | Dev / Staging / Prod | Secret | Secret manager | `replace_with_razorpay_webhook_secret` |
| `PAYMENTS_SANDBOX_ENABLED` | Enables dev/test sandbox checkout (`false` required in prod) | Optional (forbidden in prod) | `apps/api` | Local / Test | Non-secret | Env config | `true` |
| `SANDBOX_PAYMENT_WEBHOOK_SECRET` | Webhook HMAC secret for dev sandbox webhook tests | Optional in dev/test | `apps/api` | Local / Test | Secret | Env config | `ttps_sandbox_webhook_secret_dev` |
| `OFFLINE_PAYMENTS_ENABLED` | Enables `OFFLINE` pending payment selection (`false` by default until `D-037` approved) | Optional (defaults `false`) | `apps/api` | All | Non-secret | Env config | `false` |
| `EXPO_PUBLIC_WEB_URL` | Customer web portal URL used for mobile Razorpay checkout handoff | Optional | `apps/mobile` | All | Non-secret | Env config | `http://localhost:3000` |
