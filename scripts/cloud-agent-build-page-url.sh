#!/usr/bin/env bash
# Print the dashboard page where the user activates one environment build.
# The environment overview page is a different URL and does not open this build.
set -euo pipefail

build_id="${1:-}"
if [[ ! "$build_id" =~ ^bld-[0-9]{8}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  printf 'usage: bash scripts/cloud-agent-build-page-url.sh <buildId>\n' >&2
  exit 1
fi

printf 'https://grok.com/dashboard/cloud-agents/builds/%s\n' "$build_id"
