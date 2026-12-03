#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=cloud-agent-boot-lib.sh
source "$script_dir/cloud-agent-boot-lib.sh"

repo="${BOOT_CHECK_REPO:-$(boot_repo_root_from "$script_dir")}"
home_dir="${BOOT_CHECK_HOME:-$HOME}"

if [ "${1:-}" = "--print-hash" ]; then
  boot_repo_hash "$repo"
  exit 0
fi

if [ -n "${BOOT_CHECK_REQUIRE_VM+x}" ]; then
  require_vm="$BOOT_CHECK_REQUIRE_VM"
elif [ -n "${CURSOR_AGENT:-}" ]; then
  require_vm=1
else
  require_vm=0
fi

boot_check "$repo" "$home_dir" "$require_vm"
