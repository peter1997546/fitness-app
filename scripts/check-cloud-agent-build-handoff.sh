#!/usr/bin/env bash
# Reads an agent reply on stdin. Fails when that reply asks the user to
# activate an environment build and does not include the build page URL.
set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
python3 "$script_dir/check-cloud-agent-build-handoff.py"
