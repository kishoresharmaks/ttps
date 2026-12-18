---
trigger: always_on
description: Core token and context efficiency rules for AI coding agents working in the TTPS monorepo.
---

# Token Efficiency Rules

## Exploration & Context Loading
- **Targeted exploration first:** Consult `docs/ai/PROJECT-MAP.md` or `docs/ai/MODULE-INDEX.md` before scanning directories.
- **Progressive disclosure:** Load `docs/01-business/*`, `docs/02-product/*`, and `docs/03-architecture/*` only for the specific feature or module under active work.
- **Minimal context loading:** Read only the symbol, function, or line range needed. Avoid reading entire large files (e.g., `apps/api/prisma/schema.prisma`, `apps/mobile/src/App.tsx`).
- **Avoid unrelated modules:** Do not inspect `apps/mobile` or `apps/web` when changing an isolated `apps/api` service, unless verifying a shared contract in `packages/shared`.
- **Exclude generated/dependency trees:** Never inspect `node_modules`, `.next`, `dist`, `build`, `coverage`, `.git`, `.turbo`, `.expo`, `apps/api/generated`, or `apps/api/uploads`.

## Tool & Terminal Discipline
- **Search before reading:** Run `.agent/scripts/search-code.sh <pattern> [path]` (or targeted grep) to locate exact lines before calling `read_file`.
- **No duplicate reads or calls:** Do not re-read unchanged files or repeat identical directory listings within a task.
- **Concise command output:** Prefer package-scoped commands (`pnpm --filter @ttps/api test`, `pnpm --filter @ttps/web typecheck`) and tail/filter build logs instead of dumping full Turborepo output unless diagnosing a failure.
- **No unnecessary dependency inspection:** Rely on `package.json` and `@ttps/shared` exports rather than reading `node_modules` internals (except Next.js docs when explicitly required by `apps/*/AGENTS.md`).

## Output & Change Discipline
- **Preserve architectural decisions:** Respect `AGENTS.md` non-negotiable product rules and `docs/05-ai-agent/DECISION_LOG.md`.
- **Concise summaries:** Report changed files, verified checks, and exact gaps concisely; avoid generating speculative or duplicate documentation.
- **Correctness over brevity:** Never skip required validation, auth checks, or business-rule verification to save tokens.
