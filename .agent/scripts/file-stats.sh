#!/usr/bin/env bash
set -euo pipefail

# Metadata-only source file statistics (never reads file contents).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
TARGET_DIR="${1:-.}"
TOP_N="${2:-10}"

cd "$ROOT_DIR"

if [ ! -d "$TARGET_DIR" ]; then
  echo "Directory not found: $TARGET_DIR" >&2
  exit 2
fi

mapfile -t SOURCE_FILES < <(
  find "$TARGET_DIR" \
    \( -name node_modules -o -name .next -o -name dist -o -name build -o -name coverage -o -name .git -o -name vendor -o -name .turbo -o -name .expo -o -name generated -o -name uploads \) -prune \
    -o -type f \( -name "*.ts" -o -name "*.tsx" -o -name "*.js" -o -name "*.jsx" -o -name "*.mjs" -o -name "*.cjs" -o -name "*.prisma" -o -name "*.css" -o -name "*.scss" -o -name "*.sh" \) \
    -print | sort
)

TOTAL_COUNT="${#SOURCE_FILES[@]}"
echo "=== Source File Stats ($TARGET_DIR) ==="
echo "Total source files: $TOTAL_COUNT"

if [ "$TOTAL_COUNT" -eq 0 ]; then
  exit 0
fi

echo ""
echo "--- Top $TOP_N Largest Source Files (by bytes, metadata only) ---"
if find "$TARGET_DIR" -maxdepth 0 -printf '' >/dev/null 2>&1; then
  find "$TARGET_DIR" \
    \( -name node_modules -o -name .next -o -name dist -o -name build -o -name coverage -o -name .git -o -name vendor -o -name .turbo -o -name .expo -o -name generated -o -name uploads \) -prune \
    -o -type f \( -name "*.ts" -o -name "*.tsx" -o -name "*.js" -o -name "*.jsx" -o -name "*.mjs" -o -name "*.cjs" -o -name "*.prisma" -o -name "*.css" -o -name "*.scss" -o -name "*.sh" \) \
    -printf '%s\t%p\n'
elif stat -c '%s\t%n' "${SOURCE_FILES[0]}" >/dev/null 2>&1; then
  stat -c '%s\t%n' "${SOURCE_FILES[@]}"
else
  stat -f '%z\t%N' "${SOURCE_FILES[@]}"
fi | sed 's|\t\./|\t|' | sort -rn -k1,1 | head -n "$TOP_N" | awk '{ printf "  %8d bytes  %s\n", $1, $2 }'

echo ""
echo "--- Main Source Extensions ---"
printf '%s\n' "${SOURCE_FILES[@]}" | awk -F/ '{
  file = $NF;
  if (index(file, ".") > 0) {
    n = split(file, parts, ".");
    print "." parts[n];
  } else {
    print "(no-ext)";
  }
}' | sort | uniq -c | sort -rn | awk '{ printf "  %5d  %s\n", $1, $2 }'

echo ""
echo "--- Directory-Level Source Counts ---"
printf '%s\n' "${SOURCE_FILES[@]}" | sed 's|^\./||' | awk -F/ '{
  if (NF >= 3) print $1 "/" $2;
  else if (NF == 2) print $1;
  else print ".";
}' | sort | uniq -c | sort -rn | awk '{ printf "  %5d  %s\n", $1, $2 }'
