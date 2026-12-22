#!/usr/bin/env bash
# 按版本清单展开内核资产名。
# 用法：bash Tools/kernel-asset.sh <mihomo|meow> <version>
set -euo pipefail

KERNEL_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
id="${1:-}"
version="${2:-}"
if [[ -z "$id" || -z "$version" ]]; then
  echo "用法: bash Tools/kernel-asset.sh <mihomo|meow> <version>" >&2
  exit 2
fi

node -e '
  const fs = require("fs");
  const v = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  process.stdout.write(v[process.argv[2]].asset.replaceAll("{version}", process.argv[3]));
' "$KERNEL_ROOT/Tools/lib/kernel-versions.json" "$id" "$version"
