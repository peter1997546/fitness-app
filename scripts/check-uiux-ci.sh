#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

base_sha="${UIUX_BASE_SHA:-}"
if [[ -z "$base_sha" || "$base_sha" =~ ^0+$ ]]; then
  exec node scripts/check-uiux.mjs --floors-only
fi

if ! git cat-file -e "${base_sha}^{commit}" 2>/dev/null; then
  git fetch --no-tags origin "$base_sha"
fi

worktree="$(mktemp -d /tmp/uiux-base-XXXXXX)"
base_report="$(mktemp /tmp/uiux-base-report-XXXXXX.json)"
cleanup() {
  git worktree remove --force "$worktree" >/dev/null 2>&1 || true
  rm -rf "$worktree" "$base_report"
}
trap cleanup EXIT

git worktree add --detach "$worktree" "$base_sha"
ln -s "$root/node_modules" "$worktree/node_modules"
mkdir -p "$worktree/.cursor/skills/verify-fitness-app/scripts"
if [[ ! -e "$worktree/.cursor/skills/verify-fitness-app/scripts/node_modules" ]]; then
  ln -s "$root/.cursor/skills/verify-fitness-app/scripts/node_modules" \
    "$worktree/.cursor/skills/verify-fitness-app/scripts/node_modules"
fi

node "$worktree/scripts/measure-uiux.mjs" measure --out "$base_report"
node scripts/check-uiux.mjs --against "$base_report"
