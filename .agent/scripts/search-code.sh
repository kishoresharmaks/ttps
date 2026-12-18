#!/usr/bin/env bash
set -euo pipefail

# Token-safe ripgrep wrapper (with grep fallback) that excludes dependency/generated
# directories, prints reliable file:line output, and caps output lines.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

MAX_LINES=120
FILES_ONLY=0
ENGINE="${SEARCH_ENGINE:-auto}"
EXTRA_FLAGS=()

usage() {
  cat <<'EOF'
Usage: search-code.sh [options] <pattern> [path]

Options:
  -i, --ignore-case   Case-insensitive search
  -F, --fixed         Treat pattern as a literal string
  -l, --files         Print matching file paths only
  -m, --max <N>       Cap output at N lines (default: 120)
      --grep          Force GNU/POSIX grep fallback instead of ripgrep
  -h, --help          Show this help
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    -i|--ignore-case) EXTRA_FLAGS+=("-i"); shift ;;
    -F|--fixed)       EXTRA_FLAGS+=("-F"); shift ;;
    -l|--files)       FILES_ONLY=1; shift ;;
    -m|--max)
      [ "$#" -ge 2 ] || { echo "Missing value for $1" >&2; exit 2; }
      MAX_LINES="$2"; shift 2 ;;
    --grep)           ENGINE="grep"; shift ;;
    -h|--help)        usage; exit 0 ;;
    --)               shift; break ;;
    -*)               echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    *)                break ;;
  esac
done

if [ "$#" -lt 1 ]; then
  usage >&2
  exit 2
fi

PATTERN="$1"
TARGET_PATH="${2:-.}"
# Normalize Windows backslashes for Git Bash / MSYS2 compatibility.
TARGET_PATH="${TARGET_PATH//\\//}"

cd "$ROOT_DIR"

EXCLUDES=(
  "node_modules" ".next" "dist" "build" "coverage" ".git"
  "vendor" ".turbo" ".expo" "generated" "uploads" "pnpm-lock.yaml"
)

RG_CMD=""
if [ "$ENGINE" != "grep" ]; then
  if [ -n "${RG_BIN:-}" ] && [ -x "$RG_BIN" ]; then
    RG_CMD="$RG_BIN"
  elif command -v rg >/dev/null 2>&1; then
    RG_CMD="$(command -v rg)"
  fi
fi

if [ -n "$RG_CMD" ]; then
  RG_ARGS=("--color=never" "--with-filename" "--path-separator=/")
  if [ "$FILES_ONLY" -eq 1 ]; then
    RG_ARGS+=("--files-with-matches")
  else
    RG_ARGS+=("--no-heading" "--line-number")
  fi
  for ex in "${EXCLUDES[@]}"; do
    RG_ARGS+=("--glob" "!${ex}" "--glob" "!${ex}/**" "--glob" "!**/${ex}/**")
  done
  RG_ARGS+=("${EXTRA_FLAGS[@]}" "--" "$PATTERN" "$TARGET_PATH")

  set +e
  OUTPUT="$(MSYS_NO_PATHCONV=1 "$RG_CMD" "${RG_ARGS[@]}" 2>/dev/null | tr -d '\r')"
  STATUS=${PIPESTATUS[0]}
  set -e
  if [ "$STATUS" -gt 1 ]; then
    echo "ripgrep failed with status $STATUS" >&2
    exit "$STATUS"
  fi
else
  GREP_ARGS=("-rEH")
  if [ "$FILES_ONLY" -eq 1 ]; then
    GREP_ARGS+=("-l")
  else
    GREP_ARGS+=("-n")
  fi
  for f in "${EXTRA_FLAGS[@]}"; do
    [ "$f" = "-i" ] && GREP_ARGS+=("-i")
    [ "$f" = "-F" ] && GREP_ARGS+=("-F")
  done
  for ex in "${EXCLUDES[@]}"; do
    GREP_ARGS+=("--exclude-dir=${ex}" "--exclude=${ex}")
  done
  GREP_ARGS+=("-e" "$PATTERN" "$TARGET_PATH")

  set +e
  OUTPUT="$(MSYS_NO_PATHCONV=1 grep "${GREP_ARGS[@]}" 2>/dev/null | tr -d '\r')"
  STATUS=${PIPESTATUS[0]}
  set -e
  if [ "$STATUS" -gt 1 ]; then
    echo "grep failed with status $STATUS" >&2
    exit "$STATUS"
  fi
fi

if [ -z "${OUTPUT:-}" ]; then
  echo "No matches for '$PATTERN' in '$TARGET_PATH'."
  exit 0
fi

TOTAL_LINES="$(printf '%s\n' "$OUTPUT" | awk 'END { print NR }')"
printf '%s\n' "$OUTPUT" | head -n "$MAX_LINES"
if [ "$TOTAL_LINES" -gt "$MAX_LINES" ]; then
  echo "... truncated ($TOTAL_LINES total lines; showing first $MAX_LINES). Narrow [path] or pass --max."
fi
