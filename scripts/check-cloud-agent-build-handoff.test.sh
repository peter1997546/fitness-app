#!/usr/bin/env bash
# Proves the handoff check fails on the activation replies this repo already
# sent, and passes when the reply includes the build page URL.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
check="$root/scripts/check-cloud-agent-build-handoff.sh"
url="$root/scripts/cloud-agent-build-page-url.sh"
hook="$root/.cursor/hooks/cloud-agent-boot.sh"
fixtures="$root/scripts/fixtures/build-handoff"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fail() {
  printf 'FAIL: %s\n' "$1" >&2
  exit 1
}

assert_fails() {
  local name="$1"
  local file="$2"
  local out
  set +e
  out="$("$check" < "$file" 2>&1 >/dev/null)"
  local rc=$?
  set -e
  [ "$rc" -ne 0 ] || fail "$name exited 0"
  printf '%s' "$out" | grep -F 'cloud-agent-build-page-url.sh' >/dev/null \
    || fail "$name missing build-page script: $out"
  printf '%s' "$out" | grep -F 'build page URL' >/dev/null \
    || fail "$name missing build page URL instruction: $out"
}

assert_passes() {
  local name="$1"
  local file="$2"
  "$check" < "$file" || fail "$name failed"
}

# Past mistakes: the user was asked to activate, and either got no link or
# the environment overview page.
assert_fails "pr62 no link" "$fixtures/past-no-link-pr62.txt"
assert_fails "pr64 no link" "$fixtures/past-no-link-pr64.txt"
assert_fails "pr65 no link" "$fixtures/past-no-link-pr65.txt"
assert_fails "pr64 environment page" "$fixtures/past-environment-page-pr64.txt"
assert_fails "pr65 environment page" "$fixtures/past-environment-page-pr65.txt"

assert_passes "build page link" "$fixtures/good-build-page.txt"
assert_passes "unrelated reply" "$fixtures/unrelated-reply.txt"

cursor_page="$tmp/cursor-build-page.txt"
printf '%s\n' \
  '請 activate bld-20261220-2a8efcad-b813-4855-b85c-04c5487c1b98' \
  'https://cursor.com/dashboard/cloud-agents/builds/bld-20261220-2a8efcad-b813-4855-b85c-04c5487c1b98' \
  > "$cursor_page"
assert_passes "cursor build page link" "$cursor_page"

printed="$("$url" bld-20261220-2a8efcad-b813-4855-b85c-04c5487c1b98)"
[ "$printed" = "https://grok.com/dashboard/cloud-agents/builds/bld-20261220-2a8efcad-b813-4855-b85c-04c5487c1b98" ] \
  || fail "build page URL was $printed"
if "$url" 'ea040215-ef63-11f1-a83f-1254d1a6b4db' >/dev/null 2>&1; then
  fail "environment id was accepted as a build id"
fi

# The stop hook must turn a past bad reply into a follow-up that names the script.
handoff_dir="$tmp/handoff"
mkdir -p "$handoff_dir"
python3 - "$fixtures/past-no-link-pr65.txt" <<'PY' | BUILD_HANDOFF_DIR="$handoff_dir" bash "$hook" after-response >/dev/null
import json, sys
print(json.dumps({
    "conversation_id": "past-pr65",
    "text": open(sys.argv[1], encoding="utf-8").read(),
}))
PY
stop_out="$(
  printf '%s\n' '{"conversation_id":"past-pr65","status":"completed","loop_count":0}' \
    | BOOT_CHECK_REQUIRE_VM=0 BUILD_HANDOFF_DIR="$handoff_dir" bash "$hook" stop
)"
printf '%s' "$stop_out" | grep -F 'cloud-agent-build-page-url.sh' >/dev/null \
  || fail "stop hook did not follow up on the past no-link reply: $stop_out"
printf '%s' "$stop_out" | grep -F 'followup_message' >/dev/null \
  || fail "stop hook returned no followup: $stop_out"

python3 - "$fixtures/good-build-page.txt" <<'PY' | BUILD_HANDOFF_DIR="$handoff_dir" bash "$hook" after-response >/dev/null
import json, sys
print(json.dumps({
    "conversation_id": "good-page",
    "text": open(sys.argv[1], encoding="utf-8").read(),
}))
PY
good_out="$(
  printf '%s\n' '{"conversation_id":"good-page","status":"completed","loop_count":0}' \
    | BOOT_CHECK_REQUIRE_VM=0 BUILD_HANDOFF_DIR="$handoff_dir" bash "$hook" stop
)"
[ "$good_out" = "{}" ] || fail "good build page reply still followed up: $good_out"

printf 'ok\n'
