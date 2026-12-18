# TTPS Authentication & Authorization

## Authentication
The master product material describes mobile-number/OTP and TTPS-issued session design for farmer access, but notes SMS infrastructure was not provisioned at its checkpoint. Verify current implementation and provider readiness before treating OTP login as production-ready.

Document for each user type:
- Login identifier and authentication method.
- Registration/invitation/approval flow.
- Session/token lifecycle and expiry.
- Refresh, logout and revocation behavior.
- Account recovery.
- MFA/step-up authentication for privileged users.
- Rate limiting, brute-force and OTP abuse protection.

Do not invent or hardcode OTPs, secrets, provider credentials or bypasses.

## Authorization
Implement RBAC plus resource/tenant scoping:
- Role identifies a broad user class.
- Permission identifies an action.
- Scope identifies the resources on which the action is allowed.
- Backend enforces every check.

Example action categories: `farm.read`, `farm.update`, `farm.submit`, `farm.verify`, `farm.publish`, `dddp.assign`, `dddp.reassign`, `media.moderate`, `user.manage`, `role.manage`, `audit.read`.

These are illustrative permission-key names; reconcile with existing code before adopting them.

## Required controls
- Deny by default.
- Validate ownership and relationship on every request.
- Prevent privilege escalation and IDOR.
- Separate staff and admin privileges.
- Stronger authentication for Admin and sensitive operations.
- Revoke sessions on account suspension/credential compromise as appropriate.
- Audit sensitive access and mutations.
- Never rely on frontend route guards alone.

## Login methods (approved)
- Customer: browsing needs no login. Optional account with phone + password, email + password, or Google.
- Farmer: phone + password or email + password. Google sign-in may be linked.
- Admin/Staff: invite only, email + password + second factor. No self-registration.
- iOS app: if Google login is offered, plan Sign in with Apple or an equivalent option and check current App Store rules.

## Verification and recovery
- Phone verification and phone password reset need SMS OTP. SMS setup is pending.
- Until then: email verification/reset, or an audited Admin-assisted reset. Treat phone numbers as unverified.
- Do not auto-link a Google account to an existing account unless the email is verified on both.
- Hash passwords with Argon2id and rate-limit login and reset.

## Farmer contact number
- Public contact number is stored separately from the login number.
- Requires recorded consent; shown only on published farms.

## Implemented F-103 architecture (`apps/api`)
- **Password hashing:** Argon2id (`argon2`).
- **Tokens & sessions:** Short-lived JWT access tokens (`JWT_ACCESS_TTL_SECONDS`, default `900s`) paired with SHA-256-hashed opaque refresh tokens stored in `sessions`. Every protected request checks live session validity (`revokedAt IS NULL`, `expiresAt > now`, `user.status = 'ACTIVE'`) in PostgreSQL so logout and account suspension take effect immediately.
- **MFA (TOTP):** RFC 6238 6-digit TOTP (`users.mfa_enabled`, `users.mfa_secret`). `STAFF` and `ADMIN` role endpoints require `session.mfaVerified === true` (`@RequireMfa()`).
- **Deny-by-default RBAC:** Global `JwtAuthGuard` + `RbacGuard` (`APP_GUARD`) deny any route lacking explicit `@Public()`, `@Authenticated()`, `@RequireRoles(...)`, or `@RequirePermissions(...)` metadata.
- **Rate limiting:** Global `ThrottlerGuard` with tighter limits on `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/google`, `/auth/invite/accept`, and `/auth/password-reset/*`.
- **Google Sign-In:** Verifies ID tokens via `google-auth-library` (`GOOGLE_CLIENT_ID`) and blocks auto-linking to an existing account unless email is verified on both Google and TTPS (`emailVerifiedAt`). Enforces TOTP MFA when a matching account has `mfaEnabled = true`.
- **Email Verification, Password Reset & Admin Reset:** Tokens use SHA-256 opaque hashes in `email_action_tokens` (`VERIFY_EMAIL` 24h, `RESET_PASSWORD` 1h) consumed atomically with UTC parameter comparison (`expires_at > txNow`), revoking active sessions on password reset and admin-initiated reset. Admin password reset delivers via `EmailService` without returning plaintext tokens in API responses or portal UI. Inviting an `ADMIN` requires `role.manage`; `Ops`, `GovernanceTickets`, `DDDP`, and `Districts` routes enforce Staff district scoping, non-Admin PII redaction, and MFA.
