---
name: code-review
description: >-
  Perform focused, token-efficient code review on TTPS changes by inspecting only
  the diff and affected contracts for correctness, RBAC/security, and regressions.
  Use when reviewing PRs, diffs, or recent edits.
---

# Code Review

## Steps

1. **Scope to the diff:** Run `git status -s` and `git diff --stat` (or `git diff <base>...HEAD -- <path>`) to identify changed files. Do not read unrelated files.
2. **Check correctness & invariants:** Verify TypeScript strictness, edge cases, database transactions (`prisma.$transaction`), and TTPS business rules in `AGENTS.md` (district match, admin approval, Phase 1 boundaries).
3. **Audit security & privacy:**
   - Every `apps/api` route has explicit `@Public()`, `@Authenticated()`, `@RequireRoles(...)`, or `@RequirePermissions(...)` (and `@RequireMfa()` for Staff/Admin).
   - Untrusted input is validated with Zod; ownership/IDOR checks run server-side.
   - Public routes strip private farmer email and non-consented numbers; no secrets or tokens are logged.
4. **Check for regressions:** Inspect modified `@ttps/shared` exports and search callers via `.agent/scripts/search-code.sh` only if a shared signature changed.
5. **Report concisely:** Group findings by severity (Critical/High/Medium/Low) with exact `file:line` references and actionable fixes.

## Validation

- Verify every finding against the actual changed lines and note which checks/tests were run or missing.
