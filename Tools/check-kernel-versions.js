#!/usr/bin/env node
'use strict';

/**
 * 校验内核版本清单的完整性。
 *
 * 版本清单是 fork-ci / upstream-sync / kernel-update 的单一真源；字段缺失会让
 * workflow 在下载阶段才失败，排查成本很高。这里提前把格式与必备字段检查掉。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const VERSIONS_PATH = path.join(ROOT, 'Tools/lib/kernel-versions.json');

function main() {
  const errors = [];
  let versions;

  try {
    versions = JSON.parse(fs.readFileSync(VERSIONS_PATH, 'utf8'));
  } catch (err) {
    console.error(`✘ 无法解析 ${path.relative(ROOT, VERSIONS_PATH)}：${err.message}`);
    return 1;
  }

  for (const id of ['mihomo', 'meow']) {
    const entry = versions[id];
    if (!entry) {
      errors.push(`缺少 ${id} 条目`);
      continue;
    }
    if (!/^\d+\.\d+\.\d+$/.test(entry.version || '')) errors.push(`${id}.version 不是稳定的 x.y.z 版本`);
    if (!/^[^/\s]+\/[^/\s]+$/.test(entry.repo || '')) errors.push(`${id}.repo 不是 owner/repo 格式`);
    if (!(entry.asset || '').includes('{version}')) errors.push(`${id}.asset 缺少 {version} 占位符`);
    if (!/^[a-f0-9]{64}$/.test(entry.sha256 || '')) errors.push(`${id}.sha256 不是 64 位十六进制`);
    if (!(entry.cacheKey || '').includes('{version}')) errors.push(`${id}.cacheKey 缺少 {version} 占位符`);
    if (!(entry.checkCommand || '').startsWith('node Tools/')) errors.push(`${id}.checkCommand 未指向 Tools 脚本`);
  }

  for (const id of Object.keys(versions)) {
    if (!['mihomo', 'meow'].includes(id)) errors.push(`未识别的内核条目：${id}`);
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(`✘ ${error}`);
    return 1;
  }

  console.log(`✔ 内核版本清单通过：mihomo ${versions.mihomo.version} / meow ${versions.meow.version}`);
  return 0;
}

if (require.main === module) process.exit(main());
module.exports = { main };
