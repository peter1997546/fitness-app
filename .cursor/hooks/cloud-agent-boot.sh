#!/usr/bin/env bash
# Tells the agent when boot inputs are not on the activated Cloud Agent build,
# and when an activation handoff omitted the build page URL.
set -euo pipefail

mode="${1:-stop}"
input="$(cat || true)"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
handoff_dir="${BUILD_HANDOFF_DIR:-/tmp/cursor/build-handoff}"

conversation_id() {
  printf '%s' "$input" | python3 -c 'import json,sys
raw=sys.stdin.read().strip()
if not raw:
    print("unknown")
else:
    try:
        print(json.loads(raw).get("conversation_id") or "unknown")
    except Exception:
        print("unknown")
' 2>/dev/null || printf 'unknown'
}

if [ "$mode" = "after-response" ]; then
  mkdir -p "$handoff_dir"
  id="$(conversation_id)"
  printf '%s' "$input" | python3 -c 'import json,sys
raw=sys.stdin.read().strip()
text=""
if raw:
    try:
        text=json.loads(raw).get("text") or ""
    except Exception:
        text=""
sys.stdout.write(text)
' > "$handoff_dir/$id.txt"
  printf '%s\n' '{}'
  exit 0
fi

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

followups=()

if msg="$(bash "$repo/scripts/check-cloud-agent-boot.sh" 2>&1)"; then
  :
else
  followups+=("$msg")
fi

if [ "$mode" = "stop" ]; then
  id="$(conversation_id)"
  reply_file="$handoff_dir/$id.txt"
  if [ -f "$reply_file" ]; then
    if ! handoff_msg="$(bash "$repo/scripts/check-cloud-agent-build-handoff.sh" < "$reply_file" 2>&1)"; then
      followups+=("$handoff_msg")
    fi
  fi
fi

if [ "${#followups[@]}" -eq 0 ]; then
  printf '%s\n' '{}'
  exit 0
fi

export BOOT_HOOK_MODE="$mode"
export BOOT_HOOK_MSG
BOOT_HOOK_MSG="$(printf '%s\n' "${followups[@]}")"
python3 - <<'PY'
import json, os
msg = os.environ["BOOT_HOOK_MSG"]
mode = os.environ["BOOT_HOOK_MODE"]
if mode == "session-start":
    print(json.dumps({"additional_context": msg}))
else:
    print(json.dumps({"followup_message": msg}))
PY
