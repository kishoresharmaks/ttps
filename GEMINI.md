---
description: Entry reference to the TTPS AI Agent Token Optimization Framework and project instructions.
---

# GEMINI.md — TTPS Workspace Reference

- **Project Rules (Mandatory):** Follow root `AGENTS.md` (TTPS product invariants, phase discipline, security, and token-efficiency rules). Do not duplicate or override `AGENTS.md`.
- **Framework Rules (`.agent/rules/`):**
  - `token-efficiency.md` (always-on context/tool discipline)
  - `coding-standards.md`, `architecture.md`, `frontend.md`, `backend.md`, `testing.md` (load on demand for the affected layer)
- **Workflow Skills (`.agent/skills/`):** `codebase-exploration`, `feature-development`, `bug-fixing`, `code-review`, `performance-optimization`, `documentation` (distinct from domain checklists in `.agents/skills/`; see `docs/ai/PROJECT-MAP.md#skill-selection`).
- **Discovery Scripts (`.agent/scripts/`):** `project-summary.sh`, `search-code.sh`, `file-stats.sh` (prefer these over broad file dumps).
- **Compact Architecture Docs (`docs/ai/`):** `PROJECT-MAP.md`, `ARCHITECTURE-SUMMARY.md`, `MODULE-INDEX.md` — check these before scanning `apps/`, `packages/`, or `docs/`.
- **Never Scan:** `node_modules`, `.next`, `dist`, `build`, `coverage`, `.git`, `.turbo`, `.expo`, `apps/api/generated`, `apps/api/uploads`.
