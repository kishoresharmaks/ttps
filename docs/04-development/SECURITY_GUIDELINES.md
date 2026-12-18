# Security Guidelines

## Identity and access
- Server-side RBAC and object-level authorization.
- Deny-by-default permissions.
- Least privilege and scoped partner/staff access.
- Stronger authentication for privileged actions.
- Protect OTP, session and recovery flows from abuse.

## Data protection
- Classify public, internal, confidential and sensitive fields.
- Keep farmer email/private contact data out of public listing payloads.
- Minimize analytics personal data.
- Encrypt traffic and use approved at-rest protection.
- Define retention/deletion rules with the data owner.
- Never place secrets or personal data in source control or logs.

## Application security
- Validate and normalize all input.
- Prevent IDOR, mass assignment, injection, CSRF/XSS and unsafe file uploads.
- Rate-limit authentication, search and sensitive actions as appropriate.
- Verify third-party webhooks before processing.
- Keep dependencies patched and scan for vulnerabilities.
- Audit approvals, suspensions, assignments, role changes and other privileged actions.

## Release security
- Run automated security checks and regression tests.
- Review database privileges and service credentials.
- Verify production secrets and access policies.
- Record unresolved findings; do not claim release readiness while critical blockers remain.
