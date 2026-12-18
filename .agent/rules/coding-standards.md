---
trigger: model_decision
description: Coding standards for TypeScript, Zod validation, shared contracts, and safe error handling across TTPS.
---

# Coding Standards (TTPS)

- **TypeScript strictness:** `tsconfig.base.json` enables `strict: true` and `noUncheckedIndexedAccess: true`. Avoid `any` and unsafe type assertions; handle `undefined` indexed values explicitly.
- **Shared contracts:** Reuse types, roles, locales, and schemas from `packages/shared` (`@ttps/shared`) rather than duplicating DTOs or enums across `apps/*`.
- **Boundary validation:** Validate all untrusted HTTP/client inputs with Zod (e.g., `apps/api/src/common/zod-validation.pipe.ts`) and treat database/third-party payloads as untrusted.
- **Small cohesive modules:** Keep business rules out of React/Expo presentation components; place domain logic in `apps/api` services or pure helpers.
- **Explicit errors & security:** Never swallow exceptions silently, never log secrets/OTPs/tokens, and never commit `.env` or credential values.
- **No speculative abstractions:** Reuse existing utilities and patterns before introducing new dependencies or wrappers.
