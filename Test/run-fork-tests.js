'use strict';

/**
 * fork 专属测试的独立入口。
 *
 * 为什么不挂在上游的 `Test/run-tests.js` 里：那个文件是上游的施工区，我们只要
 * 往里加两行 require/调用，就等于给每次上游改动都埋一颗合并冲突——2026-11-13
 * 上游把 `es2020-check` 改名成 `es2026-check`，改的正是我们挂载行旁边那一行，
 * 于是 `Test/run-tests.js` 成了「非注入目标文件」冲突，直接触发 L2 人工，
 * 整次自动同步作废（run 43339738242）。
 *
 * 现在 fork 用例一律在这里跑，`Test/run-tests.js` 保持与上游逐字节相同：
 * 上游怎么重构自己的 runner 都不会碰到 fork 的挂载点。CI 里两个入口都要跑
 * （`node Test/run-tests.js` + `node Test/run-fork-tests.js`），顺序无关。
 *
 * 用法：node Test/run-fork-tests.js
 */

const { loadScript } = require('./lib/loader');
const { Harness } = require('./lib/harness');
const fx = require('./lib/fixtures');
const { runForkTests } = require('./suites/fork');
const { runMeowTests } = require('./suites/meow');
const { SCRIPTS } = require('./lib/scripts');

/**
 * meow 版脚本清单。
 *
 * 有意不放进 `Test/lib/scripts.js`：那个文件是上游的施工区，往里面加一行就等于给
 * 上游改动埋一颗合并冲突（2026-11-13 的 `Test/run-tests.js` 冲突就是这么来的）。
 * meow 是本 fork 的产物，清单自然也应该只由 fork 的文件维护。
 */
const MEOW_SCRIPTS = [{ file: 'Script/meowScript.js', label: 'meow 全量版 meowScript.js' }];

/**
 * fork 用例只跑在「本 fork 实际改动过的脚本」上。
 *
 * 上游 2026-12-14（62db8e0）把 concord 两个脚本加进 `Test/lib/scripts.js` 的 `SCRIPTS`，
 * 而那份清单是上游的施工区、fork 不能改。concord 脚本与上游逐字节相同、fork 从未给它
 * 注入过任何特性（没有自定义规则集、没有 VG），把 fork 用例套上去只会制造假红灯：
 * 全量版 concordScript.js 会被误判成精简版，自定义规则集断言必然失败。
 *
 * 因此这里按「fork 是否改过该脚本」过滤，而不是照着上游的脚本清单全量跑。
 * 新增 fork 特性时，记得把对应脚本文件名加进 FORK_OWNED_SCRIPTS。
 */
const FORK_OWNED_SCRIPTS = ['Script/mihomoScript.js', 'Script/mihomoScriptLite.js'];
const FORK_TEST_SCRIPTS = SCRIPTS.filter((s) => FORK_OWNED_SCRIPTS.includes(s.file));

// 上游若把 fork 脚本从 SCRIPTS 里改名/删掉，上面那行会静默少跑用例，看起来仍是全绿。
// 这里显式对账，让缺失直接变红。
for (const file of FORK_OWNED_SCRIPTS) {
  if (!FORK_TEST_SCRIPTS.some((s) => s.file === file)) {
    throw new Error(`上游 SCRIPTS 清单里找不到 fork 脚本 ${file}，fork 用例会静默漏跑，请检查 Test/lib/scripts.js`);
  }
}

function main() {
  console.log('MyClash fork 特性测试');
  console.log('='.repeat(64));

  let totalPassed = 0;
  let totalFailed = 0;

  for (const script of FORK_TEST_SCRIPTS) {
    console.log(`\n${'='.repeat(64)}`);
    console.log(`  测试对象: ${script.label}  (${script.file})`);
    console.log(`${'='.repeat(64)}`);

    const api = loadScript(script.file);
    const h = new Harness(script.label);

    // 第三个参数是 end-to-end 用例需要的最小上下文：fixtures、注入入口、脚本路径
    runForkTests(h, api, { fx, loadScript, scriptFile: script.file });

    const s = h.summary();
    totalPassed += s.passed;
    totalFailed += s.failed;
  }

  for (const script of MEOW_SCRIPTS) {
    console.log(`\n${'='.repeat(64)}`);
    console.log(`  测试对象: ${script.label}  (${script.file})`);
    console.log(`${'='.repeat(64)}`);

    const api = loadScript(script.file);
    const h = new Harness(script.label);

    runMeowTests(h, api, { fx, loadScript, scriptFile: script.file });

    const s = h.summary();
    totalPassed += s.passed;
    totalFailed += s.failed;
  }

  console.log(`\n${'='.repeat(64)}`);
  console.log(`  fork 用例总计: 通过 ${totalPassed} 项，失败 ${totalFailed} 项`);
  console.log(`${'='.repeat(64)}`);

  if (totalFailed > 0) {
    console.log('\n有失败用例，请查看上方 ✗ 标记的详细信息。');
  } else {
    console.log('\n全部 fork 用例通过 ✅');
  }
  return totalFailed > 0 ? 1 : 0;
}

process.exit(main());
