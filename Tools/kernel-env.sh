#!/usr/bin/env bash
# 由 GitHub Actions `source` 后读取 Tools/lib/kernel-versions.json，并设置：
#   MIHOMO_VERSION / MIHOMO_REPO / MIHOMO_URL / MIHOMO_SHA256 / MIHOMO_CACHE_KEY
#   MEOW_VERSION / MEOW_REPO / MEOW_URL / MEOW_SHA256 / MEOW_CACHE_KEY
set -euo pipefail

KERNEL_SOURCE="${BASH_SOURCE[0]:-${(%):-%x}}"
KERNEL_ROOT="$(cd "$(dirname "$KERNEL_SOURCE")/.." && pwd)"
KERNEL_JSON="$KERNEL_ROOT/Tools/lib/kernel-versions.json"

read_kernel_version() {
  local id="$1"
  local field="$2"
  node -e '
    const fs = require("fs");
    const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    process.stdout.write(String(data[process.argv[2]][process.argv[3]]));
  ' "$KERNEL_JSON" "$id" "$field"
}

set_kernel_env() {
  local id="$1"
  local prefix="$2"
  local version repo asset sha256 cache_key
  version="$(read_kernel_version "$id" version)"
  repo="$(read_kernel_version "$id" repo)"
  asset="$(read_kernel_version "$id" asset)"
  sha256="$(read_kernel_version "$id" sha256)"
  cache_key="$(read_kernel_version "$id" cacheKey)"
  asset="${asset//\{version\}/$version}"
  cache_key="${cache_key//\{version\}/$version}"

  export "${prefix}_VERSION=$version"
  export "${prefix}_REPO=$repo"
  export "${prefix}_URL=https://github.com/$repo/releases/download/v$version/$asset"
  export "${prefix}_SHA256=$sha256"
  export "${prefix}_CACHE_KEY=$cache_key"
}

node "$KERNEL_ROOT/Tools/check-kernel-versions.js" >/dev/null
set_kernel_env mihomo MIHOMO
set_kernel_env meow MEOW
set_kernel_env mihomo MIHOMO
set_kernel_env meow MEOW
