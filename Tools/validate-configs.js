#!/usr/bin/env node
'use strict';

/**
 * 用真实 mihomo 内核校验完整配置矩阵。
 *
 * 这个脚本是 `upstream-sync` 主路径与推送重试路径的单一入口：两条路径如果各自维护
 * 一段 shell，迟早会出现「主路径与重试路径校验的份数不一致」的漂移。
 *
 * 用法：
 *   node Tools/validate-configs.js /path/to/mihomo
 *   MIHOMO_BIN=/path/to/mihomo node Tools/validate-configs.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const { main: genConfig } = require('./gen-config');

const NODES =
  '{"custom":[{"name":"自建-落地","type":"ss","server":"custom.example.com","port":443,"cipher":"aes-256-gcm","password":"x"}],' +
  '"subscription":[{"name":"🏠 HK-家宽-01","type":"ss","server":"g.example.com","port":443,"cipher":"aes-256-gcm","password":"x"},' +
  '{"name":"🇭🇰 香港 优选-01","type":"ss","server":"p.example.com","port":443,"cipher":"aes-256-gcm","password":"x"}]}';

const CASES = [
  { name: 'full-default', script: 'Script/mihomoScript.js', options: '{}', nodes: NODES },
  {
    name: 'full-vg-home',
    script: 'Script/mihomoScript.js',
    options: '{"VG":true,"CF前置":true,"VG家宽":true}',
    nodes: NODES,
  },
  {
    name: 'full-noVG',
    script: 'Script/mihomoScript.js',
    options: '{"VG":false,"CF前置":true,"VG家宽":true}',
    nodes: NODES,
  },
  {
    name: 'full-noCF',
    script: 'Script/mihomoScript.js',
    options: '{"VG":true,"CF前置":false,"VG家宽":true}',
    nodes: NODES,
  },
  {
    name: 'full-minimal',
    script: 'Script/mihomoScript.js',
    options: '{"VG":true,"CF前置":true,"VG家宽":true,"极简国内外分流模式":true,"指定设备出口":false}',
  },
  {
    name: 'full-chain',
    script: 'Script/mihomoScript.js',
    options: '{"VG":true,"CF前置":true,"VG家宽":true,"链式代理":true}',
    nodes: NODES,
  },
  {
    name: 'full-device-egress',
    script: 'Script/mihomoScript.js',
    options: '{"指定设备出口":true,"VG":true,"CF前置":true}',
    nodes: NODES,
  },
  { name: 'lite', script: 'Script/mihomoScriptLite.js', options: '{}' },
  { name: 'lite-chain', script: 'Script/mihomoScriptLite.js', options: '{"链式代理":true}', nodes: NODES },
];

const STATIC_CASES = [
  { name: 'static-full', src: 'Config/mihomoConfig.yaml' },
  { name: 'static-lite', src: 'Config/mihomoConfigLite.yaml' },
];

function usage() {
  console.error('用法: node Tools/validate-configs.js <mihomo-bin>');
  console.error('   或: MIHOMO_BIN=/path/to/mihomo node Tools/validate-configs.js');
  return 2;
}

function main(argv = process.argv.slice(2)) {
  const bin = argv[0] || process.env.MIHOMO_BIN;
  if (!bin) return usage();
  if (!fs.existsSync(bin)) {
    console.error(`mihomo 不存在：${bin}`);
    return 2;
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'myclash-configs-'));
  let failed = 0;

  const runOne = (name, src) => {
    const dir = path.join(tmpRoot, name);
    fs.mkdirSync(dir, { recursive: true });
    const cfg = path.join(dir, 'config.yaml');
    fs.copyFileSync(path.join(ROOT, src), cfg);

    console.log(`=== ${name} ===`);
    const r = spawnSync(bin, ['-d', dir, '-f', cfg, '-t'], { encoding: 'utf8' });
    const output = `${r.stdout || ''}${r.stderr || ''}`.trim();
    if (output) console.log(output);
    if (r.status !== 0) {
      console.error(`✘ ${name} 未通过 mihomo -t（exit ${r.status}）`);
      failed += 1;
    } else {
      console.log(`✔ ${name} 通过`);
    }
  };

  for (const item of CASES) {
    const out = path.join(tmpRoot, `${item.name}.json`);
    const rc = genConfig([item.script, out, item.options, item.nodes || '']);
    if (rc !== 0) {
      console.error(`✘ ${item.name} 生成失败（exit ${rc}）`);
      failed += 1;
      continue;
    }
    runOne(item.name, path.relative(ROOT, out));
  }

  for (const item of STATIC_CASES) runOne(item.name, item.src);

  fs.rmSync(tmpRoot, { recursive: true, force: true });
  if (failed > 0) {
    console.error(`\n配置校验失败：${failed} 份未通过`);
    return 1;
  }
  console.log(`\n配置校验通过：${CASES.length + STATIC_CASES.length} 份全部通过`);
  return 0;
}

if (require.main === module) process.exit(main());
module.exports = { main, CASES, STATIC_CASES };
