#!/usr/bin/env bash
# Tells the agent when boot inputs are not on the activated Cloud Agent build.
set -euo pipefail

mode="${1:-stop}"
input="$(cat || true)"
repo="$(cd "$(dirname "$0")/../.." && pwd)"

if [ "$mode" = "stop" ]; then
  status="$(printf '%s' "$input" | python3 -c 'import json,sys
raw=sys.stdin.read().strip()
if not raw:
    print("completed")
else:
    try:
        print(json.loads(raw).get("status") or "completed")
    except Exception:
        print("completed")
' 2>/dev/null || printf 'completed')"
  if [ "$status" != "completed" ]; then
    printf '%s\n' '{}'
    exit 0
  fi
fi

if msg="$(bash "$repo/scripts/check-cloud-agent-boot.sh" 2>&1)"; then
  printf '%s\n' '{}'
  exit 0
fi

export BOOT_HOOK_MODE="$mode"
export BOOT_HOOK_MSG="$msg"
python3 - <<'PY'
import json, os
msg = os.environ["BOOT_HOOK_MSG"]
mode = os.environ["BOOT_HOOK_MODE"]
if mode == "session-start":
    print(json.dumps({"additional_context": msg}))
else:
    print(json.dumps({"followup_message": msg}))
PY
