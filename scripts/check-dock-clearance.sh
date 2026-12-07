#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

export FITNESS_VERIFY_HOME="${FITNESS_VERIFY_HOME:-/tmp/fitness-verify-dock-clearance}"
export FITNESS_VERIFY_PORT="${FITNESS_VERIFY_PORT:-4173}"
export FITNESS_VERIFY_EVIDENCE="${FITNESS_VERIFY_EVIDENCE:-/tmp/fitness-verify-dock-evidence}"

verify=(node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs)

cleanup() {
  "${verify[@]}" cleanup || true
}
trap cleanup EXIT

cleanup
"${verify[@]}" launch
"${verify[@]}" doctor
"${verify[@]}" browser open
"${verify[@]}" browser click --role button --name "排課表"
"${verify[@]}" browser see --text "每週幾天"
"${verify[@]}" browser click --role button --name "3 天"
"${verify[@]}" browser click --role button --name "下一步"
"${verify[@]}" browser see --text "自己排"
"${verify[@]}" browser click --testid manual-add
"${verify[@]}" browser click --testid manual-region-chest
"${verify[@]}" browser click --testid manual-category-chest_horizontal
"${verify[@]}" browser click --testid screen-back
"${verify[@]}" browser click --testid screen-back
"${verify[@]}" browser click --role button --name "下一步"
"${verify[@]}" browser see --text "這一份"
"${verify[@]}" browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/dock-clearance.png"
"${verify[@]}" browser clearance --role button --name "使用這份課表" --min 48
