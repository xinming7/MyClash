#!/usr/bin/env bash
# 下载并校验版本清单指定的内核资产。
# 用法：bash Tools/download-kernel.sh mihomo /path/to/output.gz
set -euo pipefail

KERNEL_SOURCE="${BASH_SOURCE[0]:-${(%):-%x}}"
KERNEL_ROOT="$(cd "$(dirname "$KERNEL_SOURCE")/.." && pwd)"
# shellcheck source=Tools/kernel-env.sh
source "$KERNEL_ROOT/Tools/kernel-env.sh"

id="${1:-}"
output="${2:-}"
if [[ -z "$id" || -z "$output" ]]; then
  echo "用法: bash Tools/download-kernel.sh <mihomo|meow> <output>" >&2
  exit 2
fi

case "$id" in
  mihomo)
    url="$MIHOMO_URL"
    sha="$MIHOMO_SHA256"
    ;;
  meow)
    url="$MEOW_URL"
    sha="$MEOW_SHA256"
    ;;
  *)
    echo "未知内核：$id" >&2
    exit 2
    ;;
esac

mkdir -p "$(dirname "$output")"
curl -fsSL --retry 3 --retry-delay 2 -o "$output" "$url"
echo "$sha  $output" | sha256sum -c -
chmod +x "$output"

case "$(uname -s)" in
  Linux) host_os=linux ;;
  Darwin) host_os=darwin ;;
  *) host_os=unknown ;;
esac
if [[ "$host_os" == "linux" && "$id" != "mihomo" && "$id" != "meow" ]]; then
  echo "未知平台：$host_os" >&2
  exit 2
fi
