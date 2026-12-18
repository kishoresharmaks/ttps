---
name: documentation
description: >-
  Update TTPS project and AI documentation concisely without duplicating existing
  specs or inventing unverified behavior. Use when documenting implemented changes,
  architectural decisions, or AI context updates.
---

# Documentation

## Steps

1. **Identify exact doc targets:** Consult `AGENTS.md` and [PROJECT-MAP.md](../../../docs/ai/PROJECT-MAP.md) to pick only the affected doc (`docs/ai/*`, `docs/03-architecture/*`, `docs/05-ai-agent/*`).
2. **Verify against repository evidence:** Inspect the actual files/symbols being documented. Never invent endpoints, schema fields, or deployment status.
3. **Avoid duplication:** Link to canonical files instead of copying rules or schemas across multiple Markdown files.
4. **Keep updates concise:** Use compact tables, bullet lists, and exact file paths; avoid verbose prose.
5. **Sync AI index if structure changed:** Update `docs/ai/PROJECT-MAP.md` or `docs/ai/MODULE-INDEX.md` only when new apps, modules, or entry points are added.

## Validation

- Check Markdown links/paths exist in the repo and confirm documented facts match observed code.
