# Coding Standards

## General
- Follow the conventions already established in the repository.
- Prefer readable, small, cohesive modules and explicit names.
- Avoid duplicate business logic across portals.
- Keep UI, domain logic, persistence and integration boundaries clear.
- Handle errors explicitly; never swallow exceptions silently.
- Avoid unnecessary dependencies and speculative abstractions.

## Type safety and validation
- Use the repository's type system consistently.
- Validate all external input at trust boundaries.
- Treat database values and third-party responses as untrusted.
- Avoid unsafe casts and broad `any` types where practical.

## Security
- Never commit secrets or personal data.
- Never trust client-supplied role, owner or approval state.
- Enforce authorization server-side.
- Sanitize/validate file uploads and external URLs.
- Avoid logging OTPs, tokens, credentials or sensitive personal information.

## Change quality
- Add tests for business rules and edge cases.
- Keep migrations backward-compatible where possible.
- Use feature flags or explicit phase gating for future capabilities.
- Update docs and changelog for meaningful changes.
