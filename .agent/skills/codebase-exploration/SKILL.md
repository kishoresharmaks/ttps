---
name: codebase-exploration
description: >-
  Explore unfamiliar areas of the TTPS monorepo with minimal token usage by using
  architecture indexes, symbol-boundary discovery, and targeted search before
  reading code. Use when mapping a module, tracing a data flow, or answering
  architecture questions.
---

# Codebase Exploration

## Steps

1. **Read canonical index first:** Check [PROJECT-MAP.md](../../../docs/ai/PROJECT-MAP.md) and [MODULE-INDEX.md](../../../docs/ai/MODULE-INDEX.md) (including its large-file symbol index) before scanning directories.
2. **Locate entry points:** Start from the app entry point (`apps/api/src/app.module.ts`, `apps/web/src/app/[locale]/page.tsx`, `apps/portal/src/app/page.tsx`, `apps/mobile/src/App.tsx`, or `packages/shared/src/index.ts`).
3. **Search before opening:** Run `.agent/scripts/search-code.sh "<symbol-or-route>" [path]` to locate definitions and callers. Skip `node_modules`, `.next`, `dist`, `generated`, and `.turbo`.
4. **Discover method/function boundaries before reading large files:** Before calling `read_file` on any file > 200 lines (or listed in `MODULE-INDEX.md` > 50 KB), check its symbol index or run `.agent/scripts/search-code.sh "^(export |(  )?(async |private )?[a-zA-Z0-9_]+\()" <file>` to find the exact start line of the target method and the next method.
5. **Inspect targeted line ranges only:** Set `StartLine` and `EndLine` strictly around the target symbol/method and its immediate imports/callees. Never guess wide ranges that spill into unrelated methods.
6. **Return a compact summary:** Report entry points, affected files (with exact line ranges), data/auth flow, and open gaps without pasting large code blocks.

## Validation

- Confirm every cited file path, route, symbol, and line range was directly matched or read in tool output, and verify no unrelated methods or duplicate reads occurred.
