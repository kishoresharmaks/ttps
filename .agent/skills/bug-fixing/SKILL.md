---
name: bug-fixing
description: >-
  Diagnose and fix bugs in TTPS with minimal file reads by reproducing first,
  tracing the exact execution path, applying the smallest safe fix, and running
  targeted regression tests. Use when investigating defects or test failures.
---

# Bug Fixing

## Steps

1. **Reproduce & bound:** Capture the failing route, UI action, or test command (prefer `pnpm --filter <pkg> test -- <spec>`). Keep command output filtered to the failure.
2. **Trace the execution path:** Use `.agent/scripts/search-code.sh "<error-or-symbol>"` to jump directly to the handler, service, or component in the stack trace.
3. **Inspect minimal context:** Read only the failing function and its immediate callees/contracts (`@ttps/shared`, Prisma query, or guard).
4. **Fix root cause minimally:** Patch the smallest relevant area while preserving RBAC, validation, transactions, and existing invariants.
5. **Verify with regression tests:** Add or update a focused unit/integration test covering the bug, then run the targeted test, typecheck, and lint on the affected package.

## Validation

- Confirm the reproduction test fails before (or passes after) the fix and no regressions appear in the affected package's test suite.
