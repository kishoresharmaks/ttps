# API Error Handling

Follow the response and error conventions already used by the backend. Do not create a competing format without approval.

Document and test:
- Validation failure.
- Unauthenticated request.
- Authenticated but forbidden request.
- Resource not found.
- Resource conflict/state transition conflict.
- Rate limit/abuse protection.
- Dependency/provider failure.
- Unexpected server failure.

Rules:
- Never leak stack traces, SQL, tokens, secrets or private data.
- Provide stable machine-readable error codes where the project supports them.
- Provide safe user-facing messages.
- Include correlation/request identifiers where supported.
- Log diagnostic context securely.
- Make retryability explicit; do not imply a failed mutation is safe to retry unless idempotency is guaranteed.
