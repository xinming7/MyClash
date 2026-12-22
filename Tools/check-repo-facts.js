#!/usr/bin/env node
'use strict';

/**
 * 仓库事实一致性检查。
 *
 * 这类检查不替代单元测试，只锁住「文档/CI 还在描述已经不存在的环境」这种低风险但
 * 高频漂移：例如根目录已有 package.json、Test 已改用 pnpm、ES2020 检查已移除。
 * 一旦这些事实变了，脚本会明确指出需要同步的文档或配置。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const problems = [];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function readJson(rel) {
  return JSON.parse(read(rel));
}

function check(name, fn) {
  try {
    const message = fn();
    if (message) console.log(`✔ ${name}${message === true ? '' : `：${message}`}`);
  } catch (err) {
    problems.push(`${name}：${err.message}`);
    console.error(`✘ ${name}：${err.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function main() {
  const rootPkg = readJson('package.json');
  const testPkg = readJson('Test/package.json');
  const workspace = read('pnpm-workspace.yaml');
  const agents = read('AGENTS.md');
  const readme = read('README.md');
  const forkCi = read('.github/workflows/fork-ci.yaml');
  const sync = read('.github/workflows/upstream-sync.yaml');
  const kernelUpdate = read('.github/workflows/kernel-update.yaml');
  const kernelUpdateSteps = kernelUpdate
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  check('根 package.json 使用 pnpm 且固定 Prettier', () => {
    assert(rootPkg.packageManager && rootPkg.packageManager.startsWith('pnpm@'), 'packageManager 不是 pnpm');
    assert(rootPkg.devDependencies?.prettier === '3.10.1', 'Prettier 未固定为 3.10.1');
    return rootPkg.packageManager;
  });

  check('pnpm workspace 包含 Test', () => {
    assert(/packages:\s*\n\s*-\s*Test\s*$/m.test(workspace), 'pnpm-workspace.yaml 未包含 Test');
  });

  check('测试依赖与当前实现一致', () => {
    assert(testPkg.devDependencies?.['quickjs-emscripten'], '缺少 quickjs-emscripten');
    assert(!testPkg.devDependencies?.espree, '仍保留已移除的 espree');
    assert(!fs.existsSync(path.join(ROOT, 'Test/package-lock.json')), '仍存在 Test/package-lock.json');
  });

  check('fork 测试入口与套件存在', () => {
    for (const rel of ['Test/run-fork-tests.js', 'Test/suites/fork.js', 'Test/suites/meow.js']) {
      assert(fs.existsSync(path.join(ROOT, rel)), `缺少 ${rel}`);
    }
  });

  check('AGENTS.md 不再描述旧环境', () => {
    assert(!agents.includes('npm --prefix Test'), '仍写 npm --prefix Test');
    assert(!agents.includes('根目录没有 package.json'), '仍写根目录没有 package.json');
    assert(!agents.includes('两个**新增**文件'), '仍写 Test 只有两个新增文件');
    assert(agents.includes('pnpm install'), '未写 pnpm install');
    assert(agents.includes('node Test/run-fork-tests.js'), '未写 fork 测试入口');
  });

  check('README 仍声明 Meow-RS 适配', () => {
    assert(readme.includes('Meow-RS'), 'README 未声明 Meow-RS');
  });

  check('fork-ci 使用固定 Prettier 与 pnpm', () => {
    assert(forkCi.includes('pnpm exec prettier --check'), 'fork-ci 未通过 pnpm 执行 Prettier');
    assert(!forkCi.includes('npm install -g prettier'), 'fork-ci 仍在全局安装未固定版本 Prettier');
  });

  check('upstream-sync 覆盖 Meow 真启动与统一配置校验', () => {
    assert(sync.includes('Tools/meow-verify.js'), 'upstream-sync 未执行 meow-verify.js');
    assert(sync.includes('Tools/validate-configs.js'), 'upstream-sync 未复用 validate-configs.js');
    assert(sync.includes('pnpm install --frozen-lockfile'), 'upstream-sync 未使用 pnpm frozen-lockfile');
  });

  check('内核版本清单是 fork CI 的单一真源', () => {
    assert(fs.existsSync(path.join(ROOT, 'Tools/lib/kernel-versions.json')), '缺少内核版本清单');
    assert(fs.existsSync(path.join(ROOT, 'Tools/kernel-env.sh')), '缺少内核版本环境变量脚本');
    assert(fs.existsSync(path.join(ROOT, 'Tools/kernel-asset.sh')), '缺少内核资产名助手脚本');
    assert(fs.existsSync(path.join(ROOT, 'Tools/download-kernel.sh')), '缺少内核下载脚本');
    assert(fs.existsSync(path.join(ROOT, '.github/workflows/kernel-update.yaml')), '缺少 kernel-update workflow');
    assert(forkCi.includes('Tools/kernel-env.sh'), 'fork-ci 未读取内核版本清单');
    assert(sync.includes('Tools/kernel-env.sh'), 'upstream-sync 未读取内核版本清单');
    assert(kernelUpdate.includes('Tools/kernel-env.sh'), 'kernel-update 未读取内核版本清单');
    assert(!forkCi.includes('VER=0.30.0'), 'fork-ci 仍有硬编码 meow 版本');
    assert(!forkCi.includes('VER=1.19.33'), 'fork-ci 仍有硬编码 mihomo 版本');
    assert(!sync.includes('VER=0.30.0'), 'upstream-sync 仍有硬编码 meow 版本');
    assert(!sync.includes('VER=1.19.33'), 'upstream-sync 仍有硬编码 mihomo 版本');
    assert(!/sing-box/.test(kernelUpdateSteps), 'kernel-update 不应包含 sing-box 步骤');
  });

  if (problems.length > 0) {
    console.error(`\n仓库事实检查失败：${problems.length} 项`);
    return 1;
  }
  console.log('\n仓库事实检查通过。');
  return 0;
}

if (require.main === module) process.exit(main());
module.exports = { main };
