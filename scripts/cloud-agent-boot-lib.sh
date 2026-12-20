#!/usr/bin/env bash
# Shared by the boot check and the environment install. One hash, one manifest.

boot_repo_root_from() {
  local script_dir="$1"
  cd "$script_dir/.." && pwd
}

boot_repo_hash() {
  local repo="$1"
  local hash restore=0
  # The read at EOF must not fail the pipeline under pipefail, or set -e
  # exits before the check can print what to do.
  case $- in
    *p*) restore=1 ;;
  esac
  set +o pipefail
  hash="$(
    cd "$repo"
    {
      local dir
      for dir in .cursor/skills .cursor/agents .cursor/rules .cursor/hooks .cursor/cloud-agent; do
        [ -d "$dir" ] || continue
        find "$dir" -type f -print
      done
      if [ -f .cursor/hooks.json ]; then
        printf '%s\n' .cursor/hooks.json
      fi
    } | LC_ALL=C sort -u | while IFS= read -r path || [ -n "$path" ]; do
      [ -n "$path" ] || continue
      sha256sum "$path"
    done | sha256sum | awk '{print $1}'
  )"
  if [ "$restore" = 1 ]; then
    set -o pipefail
  fi
  printf '%s\n' "$hash"
}

boot_read_manifest() {
  local repo="$1"
  local manifest="$repo/.cursor/cloud-agent/vm-manifest.txt"
  [ -f "$manifest" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in
      ''|'#'*) continue ;;
    esac
    printf '%s\n' "$line"
  done < "$manifest"
}

boot_install_vm() {
  local repo="$1"
  local home_dir="$2"
  local source_rel dest_rel
  while IFS=$'\t' read -r source_rel dest_rel; do
    [ -n "$source_rel" ] || continue
    [ -f "$repo/$source_rel" ] || {
      printf 'missing boot source %s\n' "$source_rel" >&2
      return 1
    }
    mkdir -p "$home_dir/$(dirname "$dest_rel")"
    cp "$repo/$source_rel" "$home_dir/$dest_rel"
    chmod 644 "$home_dir/$dest_rel"
  done < <(boot_read_manifest "$repo")
  mkdir -p "$home_dir/.cursor"
  printf 'schema=1\nboot-inputs-sha256=%s\n' "$(boot_repo_hash "$repo")" > "$home_dir/.cursor/cloud-agent-boot-stamp"
}

boot_check() {
  local repo="$1"
  local home_dir="$2"
  local require_vm="$3"
  local manifest="$repo/.cursor/cloud-agent/vm-manifest.txt"
  local failed=0
  local source_rel dest_rel dest_path

  if [ ! -f "$manifest" ]; then
    printf 'missing %s\n' "$manifest" >&2
    failed=1
  else
    while IFS=$'\t' read -r source_rel dest_rel; do
      [ -n "$source_rel" ] || continue
      if [ ! -f "$repo/$source_rel" ]; then
        printf 'missing boot source %s\n' "$source_rel" >&2
        failed=1
        continue
      fi
      if [ "$require_vm" != "1" ]; then
        continue
      fi
      dest_path="$home_dir/$dest_rel"
      if [ ! -f "$dest_path" ]; then
        printf 'VM file missing: %s (source %s)\n' "$dest_path" "$source_rel" >&2
        failed=1
      elif ! cmp -s "$repo/$source_rel" "$dest_path"; then
        printf 'VM file differs from source: %s\n' "$dest_path" >&2
        failed=1
      fi
    done < <(boot_read_manifest "$repo")
  fi

  if [ "$require_vm" = "1" ]; then
    local stamp="$home_dir/.cursor/cloud-agent-boot-stamp"
    local expected actual
    expected="$(boot_repo_hash "$repo")"
    actual=""
    if [ -f "$stamp" ]; then
      actual="$(awk -F= '$1=="boot-inputs-sha256"{print $2}' "$stamp")"
    fi
    if [ -z "$actual" ]; then
      printf 'activated build has no boot stamp at %s\n' "$stamp" >&2
      failed=1
    elif [ "$actual" != "$expected" ]; then
      printf 'boot inputs hash %s does not match activated build %s\n' "$expected" "$actual" >&2
      failed=1
    fi
  fi

  if [ "$failed" != "0" ]; then
    cat >&2 <<'EOF'
Trigger a draft environment build from the default branch so its install runs scripts/install-cloud-agent-vm.sh. Agents cannot activate that build. The user must activate it. After the build exists, run bash scripts/cloud-agent-build-page-url.sh with the build id and give the user that build page URL. Do not give the environment overview page. A new Cloud Agent boots the last activated build and does not see VM-only files or skill edits from this machine. If a draft build for this boot hash is already proposed, do not build another one.
EOF
    return 1
  fi
  return 0
}
