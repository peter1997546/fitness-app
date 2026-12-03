#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=cloud-agent-boot-lib.sh
source "$script_dir/cloud-agent-boot-lib.sh"

repo="${BOOT_CHECK_REPO:-$(boot_repo_root_from "$script_dir")}"
home_dir="${BOOT_CHECK_HOME:-$HOME}"
boot_install_vm "$repo" "$home_dir"
boot_install_vm "$repo" "$home_dir"
