#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

version="1.7.12"
os="$(uname -s)"
arch="$(uname -m)"
asset=""
hash=""

case "${os}-${arch}" in
  Linux-x86_64)
    asset="linux_amd64"
    hash="8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8"
    ;;
  Linux-aarch64)
    asset="linux_arm64"
    hash="325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6"
    ;;
  Darwin-x86_64)
    asset="darwin_amd64"
    hash="5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644"
    ;;
  Darwin-arm64)
    asset="darwin_arm64"
    hash="aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f"
    ;;
  *)
    printf 'unsupported platform: %s-%s\n' "$os" "$arch" >&2
    exit 1
    ;;
esac

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
archive="${tmpdir}/actionlint.tar.gz"
url="https://github.com/rhysd/actionlint/releases/download/v${version}/actionlint_${version}_${asset}.tar.gz"
curl -fsSL -o "$archive" "$url"
if command -v sha256sum >/dev/null 2>&1; then
  printf '%s  %s\n' "$hash" "$archive" | sha256sum -c -
else
  printf '%s  %s\n' "$hash" "$archive" | shasum -a 256 -c -
fi
tar -xzf "$archive" -C "$tmpdir" actionlint
"$tmpdir/actionlint" -color
