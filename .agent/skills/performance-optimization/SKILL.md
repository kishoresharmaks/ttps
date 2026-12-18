---
name: performance-optimization
description: >-
  Optimize performance in TTPS safely by measuring bottlenecks first, inspecting
  only hot paths, avoiding speculative rewrites, and verifying improvements.
  Use when addressing slow queries, endpoints, builds, or UI rendering.
---

# Performance Optimization

## Steps

1. **Establish a baseline:** Measure latency, query count, bundle size, or test/build timing before editing. Do not optimize from guesswork.
2. **Isolate the bottleneck:** Use `.agent/scripts/search-code.sh` to inspect only the hot endpoint, Prisma query (`apps/api`), or component tree (`apps/web`, `apps/portal`, `apps/mobile`).
3. **Apply targeted fixes:** Address the measured cause (e.g., N+1 Prisma queries, missing cursor pagination via `apps/api/src/common/cursor-pagination.ts`, redundant network fetches, heavy client imports) with minimal scope.
4. **Preserve correctness:** Keep RBAC guards, Zod validation, transaction boundaries, and public data redaction intact.
5. **Re-measure & validate:** Re-run the benchmark/timing check plus package-scoped `lint`, `typecheck`, and `test`.

## Validation

- Report before/after measurements and confirm all affected tests pass without relaxing assertions.
