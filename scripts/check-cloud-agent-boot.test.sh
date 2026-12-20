#!/usr/bin/env bash
# Proves scripts/check-cloud-agent-boot.sh fails on the two boot-input mistakes
# already seen in this repo, and passes once the VM matches an activated build.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
check="$root/scripts/check-cloud-agent-boot.sh"
install="$root/scripts/install-cloud-agent-vm.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

fail() {
  printf 'FAIL: %s\n' "$1" >&2
  exit 1
}

assert_fails() {
  local name="$1"
  shift
  local out
  set +e
  out="$("$@" 2>&1 >/dev/null)"
  local rc=$?
  set -e
  [ "$rc" -ne 0 ] || fail "$name exited 0"
  printf '%s' "$out" | grep -F 'draft environment build' >/dev/null || fail "$name missing draft build instruction: $out"
  printf '%s' "$out" | grep -F 'user must activate' >/dev/null || fail "$name missing activate instruction: $out"
  printf '%s' "$out" | grep -F 'cloud-agent-build-page-url.sh' >/dev/null || fail "$name missing build page URL instruction: $out"
}

new_fixture() {
  local dir="$1"
  mkdir -p "$dir/.cursor/skills/demo" "$dir/.cursor/cloud-agent/vm" "$dir/scripts"
  printf 'name: demo\n' > "$dir/.cursor/skills/demo/SKILL.md"
  printf 'rule-v1\n' > "$dir/.cursor/cloud-agent/vm/pstack-models.mdc"
  printf '%s\n' '.cursor/cloud-agent/vm/pstack-models.mdc	.cursor/rules/pstack-models.mdc' > "$dir/.cursor/cloud-agent/vm-manifest.txt"
  cp "$root/scripts/cloud-agent-boot-lib.sh" "$dir/scripts/cloud-agent-boot-lib.sh"
  cp "$check" "$dir/scripts/check-cloud-agent-boot.sh"
  cp "$install" "$dir/scripts/install-cloud-agent-vm.sh"
}

# Past mistake 1: /setup-pstack wrote ~/.cursor/rules/pstack-models.mdc on the VM
# and left no repo source and no activated-build stamp.
past_vm="$(mktemp -d "$tmp/past-vm.XXXXXX")"
fixture="$tmp/past-rule"
new_fixture "$fixture"
rm -f "$fixture/.cursor/cloud-agent/vm/pstack-models.mdc"
mkdir -p "$past_vm/.cursor/rules"
printf 'rule-only-on-vm\n' > "$past_vm/.cursor/rules/pstack-models.mdc"
assert_fails "home-only pstack rule" \
  env BOOT_CHECK_REPO="$fixture" BOOT_CHECK_HOME="$past_vm" BOOT_CHECK_REQUIRE_VM=1 \
  "$fixture/scripts/check-cloud-agent-boot.sh"

# Past mistake 2: skills changed after the build agents were already running
# (PR #2: an agent that was already running keeps the skills it started with).
skill_vm="$(mktemp -d "$tmp/skill-vm.XXXXXX")"
fixture="$tmp/stale-skills"
new_fixture "$fixture"
env BOOT_CHECK_REPO="$fixture" BOOT_CHECK_HOME="$skill_vm" "$fixture/scripts/install-cloud-agent-vm.sh"
printf 'name: demo\nedited after the build\n' > "$fixture/.cursor/skills/demo/SKILL.md"
assert_fails "skill edited after stamp" \
  env BOOT_CHECK_REPO="$fixture" BOOT_CHECK_HOME="$skill_vm" BOOT_CHECK_REQUIRE_VM=1 \
  "$fixture/scripts/check-cloud-agent-boot.sh"

# Activated build: install twice, VM matches, check passes.
ok_vm="$(mktemp -d "$tmp/ok-vm.XXXXXX")"
fixture="$tmp/activated"
new_fixture "$fixture"
env BOOT_CHECK_REPO="$fixture" BOOT_CHECK_HOME="$ok_vm" "$fixture/scripts/install-cloud-agent-vm.sh"
env BOOT_CHECK_REPO="$fixture" BOOT_CHECK_HOME="$ok_vm" BOOT_CHECK_REQUIRE_VM=1 \
  "$fixture/scripts/check-cloud-agent-boot.sh"

# Repo integrity mode used in CI does not need a VM. A missing source still fails.
broken="$tmp/broken-source"
new_fixture "$broken"
rm -f "$broken/.cursor/cloud-agent/vm/pstack-models.mdc"
if env BOOT_CHECK_REPO="$broken" BOOT_CHECK_REQUIRE_VM=0 "$broken/scripts/check-cloud-agent-boot.sh" >/dev/null 2>&1; then
  fail "missing source passed integrity mode"
fi

printf 'ok\n'
