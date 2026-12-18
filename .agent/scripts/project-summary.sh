#!/usr/bin/env bash
set -euo pipefail

# Lightweight, read-only project summary for AI agents.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"

echo "=== Project Summary ==="

if [ -f package.json ]; then
  PROJECT_NAME="$(sed -n 's/^[[:space:]]*"name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' package.json | head -n 1)"
  PKG_MGR="$(sed -n 's/^[[:space:]]*"packageManager"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' package.json | head -n 1)"
else
  PROJECT_NAME="$(basename "$ROOT_DIR")"
  PKG_MGR=""
fi

if [ -z "$PKG_MGR" ]; then
  if [ -f pnpm-lock.yaml ]; then PKG_MGR="pnpm (pnpm-lock.yaml)";
  elif [ -f yarn.lock ]; then PKG_MGR="yarn (yarn.lock)";
  elif [ -f package-lock.json ]; then PKG_MGR="npm (package-lock.json)";
  else PKG_MGR="unknown"; fi
fi

echo "Project: ${PROJECT_NAME:-$(basename "$ROOT_DIR")}"
echo "Root: $ROOT_DIR"
echo "Package Manager: $PKG_MGR"

STACK=()
[ -f turbo.json ] && STACK+=("Turborepo")
[ -f tsconfig.base.json ] || [ -f tsconfig.json ] && STACK+=("TypeScript")
[ -f apps/api/nest-cli.json ] && STACK+=("NestJS (apps/api)")
[ -f apps/api/prisma/schema.prisma ] && STACK+=("Prisma + PostgreSQL")
[ -f apps/web/next.config.ts ] || [ -f apps/web/next.config.mjs ] && STACK+=("Next.js (apps/web)")
[ -f apps/portal/next.config.ts ] || [ -f apps/portal/next.config.mjs ] && STACK+=("Next.js (apps/portal)")
[ -f apps/mobile/app.json ] && STACK+=("Expo / React Native (apps/mobile)")
[ -f docker-compose.yml ] && STACK+=("Docker Compose")
echo "Detected Stack: ${STACK[*]:-unknown}"

echo ""
echo "--- Main Directories ---"
for base in apps packages scripts; do
  if [ -d "$base" ]; then
    for d in "$base"/*/; do
      [ -d "$d" ] && echo "  - ${d%/}"
    done
  fi
done

echo ""
echo "--- Documentation ---"
for f in README.md AGENTS.md GEMINI.md CLAUDE.md; do
  [ -f "$f" ] && echo "  - $f"
done
if [ -d docs ]; then
  find docs -maxdepth 2 -type d | sort | sed 's/^/  - /'
fi

echo ""
echo "--- AI Instruction & Config Files ---"
find . -maxdepth 3 \
  \( -name node_modules -o -name .next -o -name dist -o -name build -o -name coverage -o -name .git -o -name vendor -o -name .turbo -o -name .expo -o -name generated -o -name uploads \) -prune \
  -o \( -name "AGENTS.md" -o -name "GEMINI.md" -o -name "CLAUDE.md" -o -path "./.agent/*" -o -path "./.agents" -o -path "./.cursor/*" \) \
  \( -type f -o -type d -name ".agents" -o -type d -name ".agent" \) -print 2>/dev/null | sort | sed 's|^\./|  - |'
