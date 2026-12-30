# MyClash

## 这是什么

面向 mihomo 内核客户端的**覆写脚本 + 静态配置**仓库，是 `AIsouler/MyClash` 的 fork（remote 为 https://github.com/xinming7/MyClash.git，分支 `main`，工作区干净）。它在配置加载期把机场订阅重写成策略组 + 路由，不预生成任何产物；分发靠客户端直接导入 raw URL。入口文件：`Script/mihomoScript.js`（完整版）与 `Script/mihomoScriptLite.js`（lite 版，旧名 `Script/Script.js`）；`Script/meowScript.js` 是由前者生成的 Meow-RS 变体。同步上游用 `Tools/sync-upstream.js`（见下文）。

## 技术栈

- JavaScript：由 mihomo 的覆写脚本引擎执行；当前测试用 QuickJS 实际加载并运行 `main()`
- YAML：mihomo 配置（proxy-providers / proxy-groups / rule-providers / rules / DNS）
- Node.js 测试套件：`quickjs-emscripten`（真实引擎跑 `main()`），只是 devDependencies
- Prettier（`.prettierrc.json`）+ GitHub Actions
- 无构建步骤、无运行时依赖；图标只有 `Icons/svg`（与上游逐字节相同，脚本并不引用，见「坑」一节）；`Icons/png` 已随上游 2026-12-30 `ca1d6ff` 全部删除

## 常用命令

- 安装依赖：`pnpm install`（根目录 `package.json` + `pnpm-workspace.yaml`，`Test/` 是 workspace 成员）
- 测试/校验：`node Test/run-tests.js`（CI 同款）
  - 单跑某项：`node Test/run-tests.js --node`、`--quickjs`；fork 套件单独跑 `node Test/run-fork-tests.js`
  - pnpm 别名：`pnpm test`、`pnpm --dir Test run test:quickjs`
- 同步上游：`node Tools/sync-upstream.js compare --fetch`（差异报告 + 特性在位检查）
  - 注入对象是 **3 个派生目标**：`Script/mihomoScript.js`、`Script/mihomoScriptLite.js`、`Config/mihomoConfig.yaml`（上游 2026-12-30 `26bd52c` 删除了精简版静态配置，本 fork 跟随）
  - 注入特性：`node Tools/sync-upstream.js apply --dry-run` 确认后去掉 `--dry-run`
  - 只查不改：`node Tools/sync-upstream.js verify`（适合放进 CI）
  - 回放校验：`node Tools/sync-upstream.js replay [--ref upstream/main] [--json]`，确认「脚本 == 上游 + 清单」，非 0 退出即有未声明漂移
  - 锚点体检：`node Tools/audit-anchors.js [--json] [--strict] [--no-history]`，逐个锚点查「在上游还能不能命中 / 上游历史上被改过几次 / 是否依赖别的补丁的产物」，有死锚点即非 0 退出
  - 文档行号：`node Tools/check-doc-refs.js [--strict] [--fix]`，校验文档里的 `文件:行号` 是否仍指向预期代码；`--fix` 按特征串重新定位（仅唯一命中时改写）
  - 发布漂移：`node Tools/check-release-drift.js [--max-lag-days 7] [--stable ref] [--json]`，查 `stable` 落后 `main` 多少、是否分叉、最新 tag 有没有发出去
  - 内核版本清单：`node Tools/check-kernel-versions.js`，校验 `Tools/lib/kernel-versions.json` 的版本、资产名、SHA256 与缓存键；`Tools/kernel-env.sh` 给 workflow 导出环境变量，`Tools/download-kernel.sh <mihomo|meow> <output>` 下载并校验
  - 首次需配 upstream：`git remote add upstream https://github.com/AIsouler/MyClash.git`
- 配置校验：`node Tools/validate-configs.js /opt/homebrew/bin/mihomo`（一次跑十份配置；CI 版本由 `Tools/lib/kernel-versions.json` 固定，当前 mihomo 1.19.35）
  - 生成待校验产物：`node Tools/gen-config.js Script/mihomoScript.js /tmp/full.json '{"VG":true}'` 与 `node Tools/gen-config.js Script/mihomoScriptLite.js /tmp/lite.json`
  - 产物是 JSON 但可直接喂 mihomo（JSON ⊂ YAML）；生成器遇空策略组即非 0 退出
- meow 版（生成物，见「Meow-RS 变体」）：
  - 重新生成：`node Tools/build-meow.js`（`--check` 只比对，CI 用；`--only <id>` 单跑一条补丁）
  - 产物 + 方言断言：`node Tools/meow-emit.js Script/meowScript.js /tmp/meow.json '{"VG":true}'`
  - 内核级验证：`MEOW_BIN=/path/to/meow node Tools/meow-verify.js /tmp/meow.json`（真启动 + 探活 + 断言，**不能只跑 `meow -t`**）
- 构建：（无）
- 发布/部署：客户端直接导入 raw URL，**一律走本仓库 `xinming7/MyClash` 的 `stable` 分支**（`main` 是开发分支，见「分发与发布」）：
  - `https://raw.githubusercontent.com/xinming7/MyClash/stable/Script/mihomoScript.js`
  - `https://raw.githubusercontent.com/xinming7/MyClash/stable/Script/mihomoScriptLite.js`
  - `https://raw.githubusercontent.com/xinming7/MyClash/stable/Config/mihomoConfig.yaml`
  - 发布 = 打 tag：`git tag -a vX.Y.Z && git push origin vX.Y.Z`，`release` workflow 自动把 `stable` 快进过去（不再需要手工 push stable）。
  - 两个脚本头部的「源仓库 / 脚本链接」由清单里的 `brand` 特性改写（`brand-header` / `brand-header-lite`），**两版都必须改**：lite 版曾长期漏改，用户打开脚本看到的仍是上游地址。
  - 上游 `AIsouler/MyClash` 的同类链接只作对照，不含本 fork 特性，**不要写进给用户的说明里**。

## Meow-RS 变体（`Script/meowScript.js`）

`meow-rs` 是 mihomo 的 Rust 重写内核。它有 4 处硬性方言会让**整份配置被拒绝**：DNS 段的 `default-nameserver`/`proxy-server-nameserver` 两处代理标签、`nameserver-policy` 的 `system`、以及 `proxy-server-nameserver-policy`（0.30 会把它当 `nameserver-policy` 解析，条目里 DoH 启动时解析不到地址即 Class A 退出）；另有若干写法被静默忽略。因此本 fork 额外维护一份 meow 版脚本。

- **它是生成物，不要手改**：`Tools/build-meow.js` 读 `Script/mihomoScript.js`，按 `Tools/lib/meow-manifest.js` 的 `MEOW_FEATURES` 补丁清单生成 `Script/meowScript.js`（`build-meow` 会打印注入数）。`upstream-sync` 会在 replay 后自动重跑生成，并用 `build-meow --check` + `meow-emit.js` 校验生成物；手工同步时也要执行同一顺序。
- **不进 `sync-upstream` 的派生体系**：不在 `DEFAULT_FILES` 里；`patch-engine.flavorOf()` 白名单没有它（故意如此，误用会直接报"无法识别的目标文件"，避免半注入）。`MEOW_FEATURES` 全部标 `only: 'meow'`，与 `FEATURES` 互不串门。
- **`Script/mihomoScript.js` 一行不改**：方言差异不通过运行时开关实现，避免 mihomo 用户承担回归风险。
- 改动前先读 `Docs/MeowRS适配方案.md`（逐项原因与实测依据）与 `Docs/MeowRS.md`（给用户的差异说明）。
- 分发：`https://raw.githubusercontent.com/xinming7/MyClash/stable/Script/meowScript.js`。**没有静态 `Config/meowConfig*.yaml`**（静态配置无法按订阅生成地区/家宽组，且 Meow 只吃 YAML 时优先走 `meow-emit.js`）。
- 发布与主脚本同一个 tag，不需要额外流程；`stable` 快进后 raw URL 自动更新。
- **生成物与 prettier 的相互关系**：`Script/meowScript.js` 生成后已是 prettier 干净态，所以上游 `format_and_test` 的 bot 不会改写它。万一将来 prettier 大版本换了排版导致 bot 重排，`build-meow --check` 会变红——这不是故障，重跑一次 `node Tools/build-meow.js` 接受新排版即可（**不要手改生成物去迎合**）。

## 改动流程（用户明确要求）

**每次改完代码，在 commit / push 之前先告诉用户 `README.md` 要不要更新、具体改哪几行、改成什么，
等用户确认后再提交。** README 里的部署方式、配置项、API 端点、可靠性行为都可能随改动过期。

同理，`AGENTS.md` 本身记录的环境事实（部署方式、凭据状态、已知坑）如果被改动影响，也要一并更新。

**改完 `Script/*.js` 后、提交前跑一次 `node Tools/check-doc-refs.js --fix --strict`**：脚本行数一变，
文档里的 `文件:行号` 就可能指向别的代码，肉眼重算靠不住（2026-11-03 那次 18 处里有 10 处要改）。

**fork 独有测试只写在 `Test/suites/fork.js`，不要改 `suites/unit.js` / `suites/integration.js`**：那两个文件
（以及 `Test/README.md`、`Test/lib/scripts.js`）是上游的施工区，上游会定期「清理无意义与冗余测试用例」
（2026-11-05 一次删了 119 行）。fork 的改动混进去，自动同步的合并冲突就会落在「非注入目标」上，
直接触发 L1 人工分支——2026-11-05 那次同步失败正是 `Test/README.md` + `Test/lib/scripts.js` +
`Test/suites/unit.js` 三处冲突导致的。

**fork 用例必须跑在独立入口 `Test/run-fork-tests.js` 里，不要再往 `run-tests.js` 里加任何一行**
（2026-11-13 的教训：上游把 `es2020-check` 改名成 `es2026-check`，改的正是挂载行旁边一行，于是
`Test/run-tests.js` 变成「非注入目标文件」冲突，整次同步 L2 中止，run 43339738242）。现状：
`Test/run-tests.js` 与上游**逐字节相同**；`Test/` 目录对上游的差异应是 3 个**新增**文件
（`run-fork-tests.js`、`suites/fork.js`、`suites/meow.js`）+ `Test/README.md` 一行说明；
`git diff upstream/main --stat -- Test/` 若出现 `run-tests.js` 等上游文件的新改动，说明有人又把 fork 代码塞回上游施工区了。
两个入口都要跑：`node Test/run-tests.js`（上游套件）+ `node Test/run-fork-tests.js`（fork 套件），
CI 的 `format_and_test` 与 `upstream-sync` 里都是两条命令并列。`run-fork-tests.js` 用
`runForkTests(h, api, { fx, loadScript, scriptFile })` 把 fixtures / 注入入口传进 fork 套件。
2026-12-14 上游 `62db8e0` 把 concord 两版脚本加进 `Test/lib/scripts.js` 的 `SCRIPTS`，而 concord 脚本与上游逐字节相同、
fork 从未注入特性（没有自定义规则集、没有 VG）；`run-fork-tests.js` 因此改为按 `FORK_OWNED_SCRIPTS` 过滤（只跑
`mihomoScript.js` / `mihomoScriptLite.js`），并断言 fork 脚本仍在 `SCRIPTS` 里——否则上游改名后 fork 用例会静默漏跑而全绿。

## 部署与 CI

六个 workflow：`format_and_test.yaml`（**上游原样，不要改**）、`fork-ci.yaml`（fork 自己的校验）、`upstream-sync.yaml`（自动同步上游）、`kernel-update.yaml`（内核版本探测与验证）、`release.yaml`（打 tag 后快进 stable）、`release-drift.yaml`（stable 积压告警）。

- `format_and_test`（**上游文件，保持原样**）：`push`（`main` + `Script/*`、`Test/**`、`**/*.yaml|yml`、`.prettierrc*`）+ 同路径 PR + `workflow_dispatch`；job `format` 跑 `prettier --write` 并以 bot 提交 `chore: auto format`，job `test` 跑 `node Test/run-tests.js`。它只覆盖上游自己的逻辑，**fork 需要的东西一律不往这里加**。
- `fork-ci`（fork 自己的校验，新文件，随便改）：同样路径 + `Tools/**` + `**/*.md` + `Config/*`。单 job `check`，顺序是 ①`pnpm exec prettier --check`（版本锁在根 `package.json`）②`node Tools/check-kernel-versions.js` ③`node Tools/sync-upstream.js verify` ④Meow 产物生成/方言断言/内核真启动 ⑤mihomo 十一分配置校验 ⑥`node Test/run-tests.js` ⑦`node Test/run-fork-tests.js` ⑧`node Tools/check-doc-refs.js --strict` ⑨`node Tools/check-repo-facts.js`。**verify 放在测试前**，因为它秒级返回，且是唯一能发现「特性被上游删掉但测试仍全绿」的检查。
- `kernel-update`（内核版本长期跟随）：每天 21:30 UTC 探测 mihomo 与 Meow-RS 的 stable release，忽略 prerelease；候选版本必须先通过资产 SHA256、mihomo 配置矩阵、Meow 方言断言与内核真启动，才更新 `Tools/lib/kernel-versions.json` 并开 Draft PR。默认不直接推 `main`；`KERNEL_BUMP_TOKEN` 可选，用于让 PR 上的 workflow 正常触发。sing-box 当前没有本仓库配置产物，不纳入此流程。
- 为什么拆两份：`format_and_test.yaml` 是上游的施工区，每往里加一行就等于给上游改动埋一个合并冲突（2026-11-13 的 `Test/run-tests.js` 冲突就是这么来的）。代价是 CI 多跑一次上游测试（约 20 秒）。
- `release` 与 `release-drift` 的细节见「分发与发布」。
- **`upstream-sync` 推 main 不会触发 `fork-ci` / `format_and_test`**：它用 workflow 自带的 `GITHUB_TOKEN` 推送，而 GitHub
  明确规定「用 `GITHUB_TOKEN` 产生的 push 不会触发新的 workflow」。历史上这导致同步落地后 `doc-refs` 无人跑：2026-11-06
  那次（上游 633f54c 删了 14 行 Emby/emos）之后 `AGENTS.md` 里 7 处 `Script/mihomoScript.js:行号` 全部下移 14 行，CI 却一片绿。
  **现已由同步 workflow 自己兜住**（2026-11-13 起，`校验 · 文档行号引用` 一步在提交前跑 `--fix` 再 `--strict`，修正结果并进同一提交）；
  非快进重试分支里合并远程 main 之后同样会重跑并自动提交。**Prettier 仍建议本地兜一次**：
  同步后若上游脚本被重排导致格式漂移，跑 `pnpm exec prettier --check`（版本由根 `package.json` 固定）。
- 产物：无。dist 就是 raw URL 本身；图标与规则源走 jsDelivr（`fastly.jsdelivr.net`，2026-11-06 起随上游从 `cdn.jsdmirror.com` 切换），改动必须 commit+push 后客户端才拿得到。

## 分发与发布（2026-11-03 起 `main` 不再直接对外）

客户端导入的地址指向 **`stable` 分支**，`main` 是开发分支：

| 分支/引用 | 用途 | 谁改 |
| --- | --- | --- |
| `main` | 开发主干，自动同步落在它上面 | 人工提交 + `upstream-sync` workflow |
| `stable` | **客户端实际拉取的分支**，只在发布时快进 | 人工，见下 |
| `vX.Y.Z` tag | 发布快照，回滚用 | 人工 |

**发布流程**（`main` 校验全绿之后）只需打一个 tag：

```bash
git checkout main && git pull
git tag -a vX.Y.Z -m "release: vX.Y.Z"
git push origin vX.Y.Z        # 触发 release workflow，它把 stable 快进到这个 tag
```

`release.yaml` 做的事：校验 tag 形态（必须是 `vX.Y.Z`）→ 确认 `stable` 是目标提交的祖先（**只做快进，非快进直接失败并给出回滚命令**）→ `git push origin <sha>:stable` → 用 `ls-remote` 回读确认。带 `-` 的预发布 tag（`v1.7.1-rc1`）只打印 notice、不动 stable。也可以用 `workflow_dispatch` 指定任意 ref 并勾 `dry_run` 先看会推什么。

要点：

- **`stable` 只通过 release workflow 移动**。不要在本地 `git push origin main:stable`——那会绕过 tag 与快进校验，出现「客户端版本比最新 tag 还新」这种对不上的状态。
- 分支保护：`main` 禁强推禁删除；`stable` 禁删除但**允许强推**，因为强推是回滚的专用路径，由人手动执行。
- 回滚：`git push --force-with-lease origin vX.Y.(Z-1):stable`（**唯一允许强推 stable 的场景**，要让客户端回到旧代码）。回滚后 `stable` 不再是 `main` 的祖先，`release-drift` 会立刻报 error，这是预期行为，处理方式是重新打 tag 或接受分叉。
- 想让所有人立刻拿到某次改动，就必须打 tag；**只推 `main` 等于没发布**。校验顺序仍然不可省——发布把 `stable` 指过去，也就把 `main` 上的一切交给了所有客户端。
- 浏览器/客户端对 raw URL 有缓存（通常几分钟），换 tag 或换分支会立刻绕开缓存。

**漂移告警**：`release-drift.yaml` 每天 21:00 UTC（北京时间 05:00，排在自动同步之后）跑 `Tools/check-release-drift.js`，三档判定——`stable` 不是 `main` 祖先（error）、待发布提交积压超过 7 天（warn）、最新 tag 没落到 stable 上（notice）。error/warn 会让 job 失败，并按与 `upstream-sync` 相同的三路告警（issue / Telegram / 运行失败邮件）。阈值可用 `workflow_dispatch` 的 `max_lag_days` 临时收紧；填 `now`（如 `2026-12-01`）可把「当前时间」往后挪来复现积压——本仓库提交时间常集中在同一天，否则积压天数恒为 0，warn 分支永远测不到。**这是「推送不再等于发布」之后唯一的兜底**：没有它，忘记打 tag 就等于客户端长期停在旧版本，而且无人察觉。判定详情：`--json` 可看结构化结论；「最新 tag」只看正式 tag，预发布 tag 不算（它按设计就不推进 stable）。

## 自动同步上游

`.github/workflows/upstream-sync.yaml` 每天 20:00 UTC（北京时间次日 04:00）检查上游，也支持手动 `workflow_dispatch`（可指定 `ref`，可勾 `dry_run` 只验证不推送）。

**核心思路：两个脚本 + 全量静态配置是「上游原版 + 特性清单」的派生产物，不是合并对象。** 因此冲突时不做人工式合并，而是取上游侧再重新注入，正确性由 `replay` 逐字节保证。

流程：预检（`replay` 基准 = 上次已合并的上游提交）→ 建临时分支 `sync/upstream-<时间戳>` → 合并 → 注入 → verify → 幂等二次 apply → `replay --ref upstream` → 生成 Meow-RS 产物并做 `build-meow --check` / `meow-emit.js` 方言断言 → **Meow 真启动** → 跑测试（`run-tests.js` + `run-fork-tests.js`）→ **mihomo 十份配置** → 文档行号 `--fix` + `--strict` → 仓库事实检查 → 全绿才 merge 到 main 并 push（推的是 `main`，不是 `stable`，所以这一步不会直接影响客户端）。

**八项校验** = verify（特性在位）/ 幂等（二次 `apply` 注入 0 处）/ replay（逐字节）/ Meow-RS 生成物、方言与真启动 / 测试（上游 + fork 两套）/ mihomo `-t` / 文档行号 / 仓库事实一致性。最后两项必须放在同步流程内部，因为 `GITHUB_TOKEN` 的 push 不会触发 `fork-ci`（见「部署与 CI」）。

内核校验用 `Tools/gen-config.js` 生成九份动态产物，连同一份静态 YAML 一起交给 mihomo `-t`（共十份）：`full-default`（默认值，`VG: true`、`CF前置: true`、`VG家宽: false`，验最常用路径）、`full-vg-home`（CF 与 VG 家宽同时开启）、`full-noVG`（总开关关闭，验证节点回落与策略组引用）、`full-noCF`（CF前置 关闭且 `VG家宽: true`，验证 `VG家宽` 被强制关闭与节点回落）、`full-minimal`（`极简国内外分流模式` + CF/VG，验解构默认值兜底；选项键必须与脚本里 `ruleOptionsEnable` 的字段名逐字一致）、`full-chain`（CF/VG + `链式代理`，并用第 4 个参数注入自定义节点与 🏠/优选 节点，验特性共存）、`full-device-egress`（`指定设备出口: true` + CF/VG，验来源 IP 规则与专用策略组）、`lite`（精简版默认）、`lite-chain`（精简版 + `链式代理`）。第 4 个参数支持 `{custom:[...],subscription:[...]}`：前者写进脚本的 `customProxyConfigs`，后者追加进订阅节点——链式代理在没有自定义节点时会直接抛错，CF 前置与 VG 家宽组也要订阅里真有对应节点才会生成，没有这个入口这些路径永远进不了内核校验。产物直接输出 JSON —— JSON 是 YAML 1.2 子集，mihomo 可直接解析，所以不需要引入 YAML 依赖。内核版本由 `Tools/lib/kernel-versions.json` 固定并缓存（当前 mihomo 1.19.35、Meow-RS 0.33.1）。这一步补的是「单元测试全绿但配置非法」的盲区：测试验的是逻辑，验不了内核认不认。

三级降级：

| 级别 | 条件 | 动作 |
| --- | --- | --- |
| L0 直合 | `git merge` 无冲突 | 直接注入 + 八项校验 |
| L1 重建 | 冲突**只在** 3 个派生目标或 `README.md` 上（`Script/mihomoScript.js`、`Script/mihomoScriptLite.js`、`Config/mihomoConfig.yaml`；含上游删除派生目标导致的 modify/delete） | `merge --abort` → `git merge -X theirs`（允许 modify/delete 停在冲突态；README 冲突时随后把 `README.md` 整体恢复为合并前的 fork 版本）→ 3 个派生目标逐个对齐上游树：存在则 `checkout <upstream-ref> -- <file>` 回到上游原版，上游已删则 `git rm -f` 跟随删除 → 确认无残留冲突 → `apply` 重新注入。**前置条件：预检 `replay` 通过**（否则说明 main 有未声明漂移，重建会丢代码，此时直接失败转人工） |
| L2 人工 | 冲突含其他文件，或任一补丁 anchor 失败 | 中止，main 不动，开 issue |

**失败与回滚**：全程在临时分支，未通过校验不碰 main，失败即丢弃分支 —— 天然回滚，无需 reset。已合并后发现问题的回退方式：`git revert -m 1 <merge-sha>`。已知良好版本看 tag（`v1.2.0` 起）。

**告警有三路**：① 开 issue（label `upstream-sync-failed`，已有 open issue 则追加评论），正文含运行链接、排查顺序与回滚命令；② Telegram 推送（需 secrets `TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID`，未配置时静默跳过）；③ GitHub 运行失败邮件。任一通道自身失败只打 warning，不会盖掉原始错误。

**推送前会对齐远程**：校验期间若有其他 workflow（如 `format_and_test` 的自动格式化）或人工提交推进了 main，直接 push 会因非快进失败。workflow 改为失败后 `fetch` + `merge` 再推，最多 3 次，且对齐后**重跑** verify / replay / Meow-RS 生成、方言与真启动 / mihomo 十份配置 / 测试 / 仓库事实 / 文档行号，避免推出没验过的组合（行号若被远程提交改动，修正会作为一条 `docs:` 提交一起推上去）。

**演练真推（零变更）**：上游没有新提交时想验证推送段，可造一个「main + 空提交」的临时分支当模拟上游，再手动 `workflow_dispatch` 真跑：

```bash
git checkout -b test/upstream-sim origin/main
git commit --allow-empty -m "test(sim): 上游模拟更新（空提交）"
git push -u origin test/upstream-sim && git checkout main

gh workflow run upstream-sync.yaml --repo xinming7/MyClash --ref main \
  -f ref=origin/test/upstream-sim -f dry_run=false
```

`AHEAD=1` 能过 gate，合并 → 注入 → 八项校验 → commit → push 全部真实执行，但产物与 main 逐字节相同，raw URL 客户端无感知。确认零变更的方式：`git diff --stat <基线tag> origin/main` 应输出为空。演练完记得删掉远程与本地 `test/upstream-sim`。

2026-11-01 用此法完成首推演练：运行 `41257242980`，L0 直合、注入 0 处/跳过 48 处、238 项测试全过、mihomo `-t` 四份全过，`efbf2e9..60fcf9b main -> main` **第 1 次推送即成功**（未走非快进重试）。代价是 main 多两个提交（空提交 + merge commit），文件不变。

**局限**：零 diff 不满足 `format_and_test` 的 paths 过滤，所以那次没触发它；也验不到「推送带真实文件变更」和「分支保护拒绝后 3 次重试是否生效」。加了分支保护后建议再演练一次。

**注意**：客户端拉的是 `stable` 分支，同步 workflow 只推 `main`，所以它**不会**直接影响客户端（2026-11-03 之前是 @main，推送即发布）。校验顺序仍不可省：发布时 `stable` 会快进到 `main`，等于把这里验过的全部内容交给客户端。首次真推已验证通过（见上），`dry_run` 现在留给「想先看差异再决定推不推」的场景。改 workflow 时别动 `concurrency: upstream-sync`，并发的两次同步会在 push 时互相打断。

## 改这个项目时的坑

- **meow 不执行 JS 覆写脚本**：二进制里没有 QJS/Boa/JavaScriptCore，官方客户端只支持 YAML 订阅/编辑/导入。把 `meowScript.js` 直接"导入 Meow"是无效操作，必须先经脚本模式客户端或 `meow-emit.js` 变成 YAML。
- **`meow -t` 不可信**：它走 offline validation，`nameserver-policy` 这类致命项检不出来（实测 `-t` 通过、`meow -f` 启动即退）。校验必须用 `Tools/meow-verify.js` 真启动（启动超时默认 300s：真实订阅 ~28s，而测试夹具的假节点会让 46 个 rule-provider 全部超时重试、v0.30.0 实测要 ~180s，别改回 20s）。
- **悬空引用静默跳过**：规则 target 指向不存在的策略组时，meow 只打一行 WARN 就继续匹配下一条，`-t` 也过。所以生成端要保证引用自洽（`pruneUnavailableGroups`），
  并靠 `meow-emit.js` 的第 10 条断言兜住。
- **`.mrs` 规则集 meow 原生支持**，不要为它换成 yaml/list；`path-in-bundle` 被静默忽略，可以留着。
- **加密 DNS 的出口标签是 `?proxy=NAME`**，`#NAME` 会被当成 SNI；但明文 IP 条目（`223.5.5.5#DIRECT`）仍按代理标签解析，所以只把加密条目改掉是必须项，明文条目属可选项。
- **加密 DNS 不能同时带 `?proxy=` 和 `#`（双标签会被判非法 URL）**：上游 `b4311ed` 新增 `buildRuleSetDnsPolicy()`（先 `stripDnsSuffix` 再拼 `#组名` 写进分流组 `nameserver-policy`），meow 版 `foreignDns` 已改成 `?proxy=` 没有 `#`，若 `stripDnsSuffix` 只按 `#` 截断就会漏剥并拼出 `...?proxy=默认代理#YouTube`（run `51467745049` strict 失败根因，实证 #28）。`meow-dns-proxy-tag` 下的 `meow-strip-dns-proxy-param` 负责剥离 `?proxy=`，`meow-ruleset-dns-policy-tag` 让加密条目拼 `?proxy=${svc.name}`、明文条目拼 `#${svc.name}`。
- **`ws-opts.max-early-data` 必须置 0**：meow 把 early data 写进 `Sec-WebSocket-Protocol`，`tokio-tungstenite` 又按 RFC 6455 校验子协议，服务器不回该头就报 `Server sent no subprotocol`（mihomo 不校验）。该字段由订阅下发，`meowScript.js` 已在生成期归零；手改产物时要记得。
- **select 组不要带 `url`**：meow 会为每条 select 组刷 `select: 'url' is not used`，本仓库产物已在生成期摘掉（`groupBaseOption` 模板带着它）。
- **校验用 `strict: true`**：官方 `docs/config-validation.md` 规定 `strict` 把「操作者写的缺陷」（proxies/groups/rules 条目、provider 定义）从 warn-and-skip 升为硬错误；`meow-verify.js` 已用 strict 做离线预检，并比对告警白名单，清单外类别即失败。
- **协议白名单**：SS / VMess / VLESS / Trojan / Hysteria2 / Snell / AnyTLS / HTTP / SOCKS5 / DIRECT 可用；openvpn / ssr / hysteria(1) / tuic / wireguard / ssh / masque / tailscale / zerotier / mieru / sudoku 不支持（`meowScript.js` 已提前剔除）。
- **meow 的 trojan 只有 TLS+TCP，trojan+ws 必须剔除**：`crates/meow-config/src/validation.rs` 的 `TROJAN_NODE_KEYS` 只有 server/port/password/sni/skip-cert-verify/udp/smux/mux，`network`/`ws-opts` 被静默丢弃后按纯 TLS 直连 443，服务端回明文 400。实测同一份订阅 73 个 trojan+ws 在 meow 全挂、在 mihomo 59 个正常。**别指望转成 VLESS 救回来**：凭据不同（password vs uuid）。meow 的 ws 传输只挂在 VLESS / VMess 上。
- **hysteria2 的 `auth` 必须映射成 `password`**：部分机场用 mihomo 的 `auth` 别名传 hysteria2 密码，meow 的 `parse_hysteria2`（`crates/meow-config/src/proxy_parser.rs`）**只读 `password`**，命中即整条节点 `missing password` 被丢弃（strict 下整份配置拒绝加载）。实测某订阅 22 个 hysteria2 全用 `auth`：修复前全丢、还留下 22 条悬空组引用；补丁 `meow-hysteria2-no-ech` 里一并做了 `auth`→`password` 映射（实证 #27），`build-meow.js` 有 `hysteria2-auth-to-password` 兜底。**另有 `up-speed`/`down-speed` 也是 meow 不认的写法**（它只认 `up`/`down`），但纯告警，已在 `meow-verify.js` 白名单放行，不做删改。
- **TUN 必须配 `inet6-address`，否则双栈全挂**：DNS 段带 `fake-ip-range6: 2001:2::1/48`，meow 会据此返回 fake IPv6；TUN 没有 `inet6-address` 时它**不装 IPv6 路由**，fake IPv6 无处可去，而 macOS 默认优先 IPv6 → **每个域名都卡 ~5s 超时**（`curl -4` 却完全正常，极易误判成代理或 DNS 问题）。实证 #22：未修时 `curl -6` 与默认双栈全 `HTTP=000 t=5.0`；补 `'inet6-address': 'fdfe:dcba:9876::1/126'` 后 8 条 IPv6 路由入 utun、五个站点全 200。补丁落在 `meow-tun-keys` 的 `text` 里，`build-meow.js` 的 `REQUIRED` 有 `tun-inet6-address` 兜底，`Test/suites/meow.js` 同时断言 `dns.fake-ip-range6` 存在（两者必须成对）。**TUN 在 macOS 需 root**（建 utun、改路由与 DNS），`Tools/meow-verify.js` 会 `tun.enable = false` 跑，所以 TUN 路径不在 CI 覆盖范围内，改动后要手工真机验一次。
- **`external-ui-url` 在 meow 里永不执行**：mihomo 按该 URL 自动下载面板 zip 到 `external-ui` 目录，meow **接受字段但完全不下载**（官方 migration 文档「External dashboard auto-download — not performed」），且**不告警**——`-t` 也是 exit 0。所以 meow 用户打开 `/ui` 是空白时需要自己装面板，别去查"为什么没下载失败"。这条**不需要补丁**（字段留着无害，删了反而和 mihomo 版差异变大）。
- **meow 静默忽略的字段已在生成期删掉**（`meow-unsupported-fields-strip`）：VLESS 的 `alterId`/`cipher`、组级 `timeout`/`max-failed-times`/`empty-fallback`/`default-selected`、`dns.cache-algorithm`/`dns.ipv6`、`tun.dns-hijack` 的 `tcp://any:53`。**另有 `dns.proxy-server-nameserver-policy` 也在生成期删除**（补丁 `meow-dns-strip-proxy-server-policy`）：meow 0.30 会把它当 `nameserver-policy` 解析，条目里的 DoH 启动时解析不到地址即 Class A 致命（上游 2026-11 `f249621` 才引入这个键，meow 用不到它）。**别顺手删 `hidden`/`exclude-type`/`tolerance`/`lazy`/`interval`**——那些 meow 是认的。改 `groupBaseOption` 或 `dns` 模板时只动 mihomo 版语义，meow 侧靠补丁收口。
- **启动耗时分两档，别按短的设超时**：真实订阅（可达节点）在 v0.30.0 macOS 上 ~28s 就监听控制器；但**测试夹具的 example.com 假节点会让 46 个 rule-provider 全部超时重试，实测 ~180s**（同一份夹具在 0.29.0 只要 15s——这是 0.30 的行为变化，不是配置错误）。`Tools/meow-verify.js` 的 `BOOT_TIMEOUT_MS` 默认 300s、CI 显式传 300000，都别改回 20s。

- **图标基址两版都指向上游，规则源基址也指上游**：`const iconBaseUrl` 始终跟随上游，现为 `fastly.jsdelivr.net/gh/AIsouler/MyClash@main/Icons/svg/`（2026-11-06 前是 `cdn.jsdmirror.com`，随上游 `feb68ce` 一起换的）——曾有过一条 `brand-icons` 补丁把它改指本仓库 `@stable`（图标自持），已按需求删除，别再加回来。仓库内 `Icons/svg`（当前 51 个）与上游**逐字节相同**、脚本不再引用；`Icons/png` 已于上游 2026-12-30 `ca1d6ff` 全部删除，本 fork 同步删除，**别再放回**，否则每次合并上游都会制造 modify/delete 冲突。规则源基址由 `const ruleSetBaseUrl` 给出（两版同值 `appshubcc/bett-rules@meta/geo/`），同样是上游的。
- **完整版 / lite 版是两份脚本**：`Script/mihomoScript.js` 与 `Script/mihomoScriptLite.js`（旧名 `Script/Script.js`），各有自己的 `function main(config)`。改一处必须同步改另一处，否则两版行为分叉。
- **下游消费 ruleset-builder 的产物**：完整版脚本从 `xinming7/ruleset-builder` 的 `rules` 分支拉取 4 份规则集（URL 全部走 `v6.gh-proxy.org` 前缀），在 `newConfig['rule-providers']` 里登记：`custom_proxy`（domain/`默认代理`）、`custom_direct`（domain/`直连`）、`custom_direct_ip`（**ipcidr**，规则带 `no-resolve`）、`custom_fakeip_filter`（domain，注册进 `dns.fake-ip-filter` 而非 `rules`）。这 4 个**不受任何开关控制、始终生效**。`ruleOptionsEnable.VG` 是 CF/VG 策略组总开关；`CF前置` 控制 `⚡ CF前置`，`VG家宽` 控制 `VG家宽` / `🏠 家宽自动` 且依赖 `CF前置` 开启（`CF前置: false` 时 `VG家宽` 在 `main()` 里被强制关闭）。节点排除（`Script/mihomoScript.js:1168`、`Script/mihomoScript.js:1328`）与 `vgCfGroupNames` 注入都按这两个子开关分别判断。lite 版脚本没有这些引用；静态配置里只有全量版 `Config/mihomoConfig.yaml` 注册了这 4 份规则集（`config-custom-ruleset` 特性），精简版静态配置已于上游 2026-12-30 删除。
- **规则集下载域名必须走前置直连**：`prefixRules`（`const prefixRules = [`）开头的 `DOMAIN,...,直连` 不是可有可无的优化，是防循环依赖的必需品。provider 下载时要走规则匹配，域名不在直连名单里就会命中 `MATCH,漏网之鱼` 走代理；节点不可用时所有规则集全部拉取失败（实测日志：`[TCP] dial 漏网之鱼 (match Match/) mihomo --> v6.gh-proxy.org:443 error: ... i/o timeout`）。当前已覆盖 `v6.gh-proxy.org`、`gh-proxy.org`、`static-file-global.353355.xyz`（`prefixRules` 里开头那 3 条 `DOMAIN,...,直连`）——2026-11-06 上游换成 `fastly.jsdelivr.net` 时把 `DOMAIN,cdn.jsdmirror.com,直连` 连同注释一起删了，并明确「不要再为 CDN 域名补直连规则」，本 fork 因此只给自有源（gh-proxy）保留直连条目。**这条补丁的锚点也已改为 `insertAfter` 锚 `const prefixRules = [`**，不再押在上游的 CDN 行上。**新增任何非 jsDelivr 的规则集源，必须同时把域名加进这个名单**，否则只在节点全挂时才暴露，极难排查。
- **配置校验会被两件事打挂，`empty-fallback` 兜不住**：mihomo `-t` 阶段会拒绝 ①`rules` 里引用了未注册的 rule-provider（删 provider 时必须连规则一起删），②`select`/`url-test`/`load-balance` 组 `proxies` 为空数组（`empty-fallback: 'REJECT'` 只在运行时生效）。第 ① 条典型踩法：`GitHub` 开关关掉后 provider 不注册，但 Microsoft 组曾被误留在规则里（`name: 'Microsoft'` 的规则已删）。第 ② 条典型触发：CF/VG 子开关开启且订阅节点全部命中对应正则（`const functionalGroupProxies = svc.includeAll && candidateProxies.length === 0 ? [...allProxyNames] : candidateProxies` 的空组回退兜底）。**验证方式**：`/opt/homebrew/bin/mihomo -d <tmpdir> -f <cfg.yaml> -t`。
- **同步上游时不能只 diff 一个文件**：上游经常一个提交同时改 `Script/mihomoScript.js`、`Script/mihomoScriptLite.js`（旧名 `Script/Script.js`）、`Config/mihomoConfig.yaml`、`Config/mihomoConfigLite.yaml`。2026-10 就漏过一次：上游 `badd718b`「显式定义规则集下载域名规则，避免出现鸡蛋问题」四个文件各 +3 行（在两处 `prefixRules` 与两处 YAML `rules:` 段首插入 `DOMAIN,cdn.jsdmirror.com,直连`），本 fork 当时只 diff 了全量版脚本，整条漏掉，两天后才发现。**正确做法**：先 `curl -s "https://api.github.com/repos/AIsouler/MyClash/commits?per_page=20"` 列出上游提交，再对可疑提交取 `commits/<sha>` 看 `files` 数组，逐个文件核对，而不是只看 `Script/mihomoScript.js`。现在可直接 `node Tools/sync-upstream.js compare --fetch`，它会打印上游每个提交改到的文件并标出 `[改脚本]`（2026-12-30 上游删除精简版静态配置后，派生目标为 3 个，这条历史记录里的四个文件名仅作当年示例）。
- **fork 仓库的 Issues 默认是关闭的，issue 告警会稳定失败**：GitHub 对 fork 出来的仓库把 `has_issues` 设为 `false`，此时 `gh issue create` 报 `the '<owner>/<repo>' repository has disabled issues`。2026-10 排查时先误判成 `gh` 按 remote 猜错仓库（那个问题真实存在，已修），其实根因是功能没开。现已启用，workflow 也加了 `has_issues` 探测：未启用时跳过并给 notice，不刷无意义警告。**排查同类问题时先查 `gh api repos/<owner>/<repo> --jq .has_issues`，别急着怀疑权限。**
- **workflow 里 `$变量` 后面紧跟中文会把中文并进变量名**：`echo "fail=$fail（应为 1）"` 在 bash 下会去找名为 `fail（` 的变量，展开为空。写带中文的日志时务必用 `${VAR}` 花括号形式，或让变量后跟空格/标点。同理，`if "$BIN" ... -t | tail -1; then` 的退出码是 `tail` 的而非内核的——**校验类命令绝不能接管道后判 `if`**，否则校验形同虚设。
- **上游「删代码」的提交最阴险：声明被自动合并删掉，而使用点还在**。2026-10 同步上游 `cf3d3f6a`（移除链式代理）时，`链式代理` 开关、`dialerProxyName`、`const chainEnabled`、`const chainGroup` 这些**声明行**在无冲突的情况下被自动删除，而冲突区里保留下来的 `chainEnabled` / `chainGroup` **使用点**还在，于是报 `chainEnabled is not defined` / `chainGroup is not defined`。精简版更隐蔽：`链式代理` 开关被删后，默认值恰好都是 falsy，功能测试仍然全绿，只有 `node Tools/sync-upstream.js compare` 才看得出缺参。**结论**：删功能的提交必须把「声明」和「使用」成对核对，别只看冲突标记。**后续**：上游 `e0eb0da`（2026-11-03）又把链式代理整体恢复了，所以现在这套代码是上游原生的；本 fork 原有的「`dialer-proxy` 只补不覆盖」语义补丁已于同日删除，链式代理完全跟随上游（见下一条）。
- **本 fork 有意偏离上游的地方**（同步时别顺手改回去）：`Meta` 默认 `false`（**仅全量版**，补丁 `toggle-meta-off`，源自 `d181bb0` 的手改、现已纳入清单）；`Cloudflare` 默认 `true`（本 fork 覆盖上游 2026-12-30 `26bd52c` 的默认关闭，补丁 `toggle-cloudflare-on`，开关与配置块位置不变，上游测试 `Test/suites/integration.js` 对应断言已同步调整）；`Reddit`、`Line`、`PikPak`、`Crypto`、`PayPal`、`EHentai`、`Patreon` 七个服务分流组与 `英国`/`法国`/`加拿大`/`澳大利亚`/`俄罗斯`/`印度`/`马来西亚` 七个地区组默认 `false` 已跟随上游 2026-12-30 `26bd52c`（原先的 6 条 `toggle-*-off` 补丁随之删除）；精简版无这些开关；`负载均衡` 已于 2026-12-23 随上游 `dd58a50` 整体移除；`VG` 是 CF/VG 总开关，默认 `true`；`CF前置` 默认 `true`、`VG家宽` 默认 `false`（本 fork 独有，补丁 `vg-switch`），即默认保留 `⚡ CF前置` 而不生成 `VG家宽` / `🏠 家宽自动`；`CF前置` 关闭时 `VG家宽` 会被强制关闭（`vg-cf-dependency` 补丁）；`屏蔽代理QUIC流量` 默认 `true`（上游 2026-11-05 起 `false`，**两版都改**，补丁 `quic-default-on`，见下条；上游 2026-11-06 前叫 `屏蔽国外QUIC`）；新增 VG 家宽功能（`vgRegex`、`autoExcludeRegex`、`vgCfGroups`，**仅全量版**），其中 `vgCfGroupNames`（`Script/mihomoScript.js:1446` `默认代理`、`Script/mihomoScript.js:1472` 分流组、`Script/mihomoScript.js:1496` `漏网之鱼`、`Script/mihomoScript.js:1513` GLOBAL；上游 2026-12-29 `5c7be15` 把策略组配置拆成 `baseGroups` / `functionalGroupConfigs` / `nodeGroupConfigs` 后，分流组只剩这一处统一装配点）**有意注入所有分流策略组**，便于把家宽节点作为任意分流目标，不是遗漏；自动选择组里「自动选择」排在 `proxies` 首位（上游排末位，**仅全量版**）。**精简版已无任何 GitHub 补丁**（2026-11-05 按需求删除 `lite-github-switch` / `lite-github-service`，精简版完全跟随上游、没有 `GitHub` 组）。**链式代理已不在偏离清单里**：2026-11-03 起完全跟随上游，连 `dialer-proxy` 语义也不改（上游会覆盖用户已有值；2026-12-29 起关闭开关时会清空手写的 `dialer-proxy`，不再留悬空引用）。
- **`屏蔽代理QUIC流量` 的默认值与实现都变过，且本 fork 有意与上游不同**：上游 2026-11-05 `a65d318` 把默认值从 `true` 改成 `false`，`b9bd75e` 又调了规则细节，最终规则是 `AND,((NETWORK,UDP),(DST-PORT,443),(NOT,((OR,((RULE-SET,cn),(RULE-SET,cn_ip,no-resolve)))))),REJECT`。**规则实现完全跟随上游，只把默认值改回 `true`**（补丁 `quic-default-on`，两版各一处 `屏蔽代理QUIC流量: false,` → `true`；上游 2026-11-06 `b0ea9e4` 把开关从 `屏蔽国外QUIC` 统一改名成 `屏蔽代理QUIC流量`，补丁的 `anchor` / `marker` / `text` 已同步改名，**默认值不变**）。**全量静态配置 `Config/mihomoConfig.yaml` 里的同名规则也已取消注释**（上游原样是注释掉的，注释文案改成「本 fork 默认启用」；精简版静态配置已于 2026-12-30 随上游删除）——该改动由清单特性 `config-quic-enable` 注入，不要再手工编辑 `Config/*.yaml`。同步上游时如果看到这条被判「已存在」而跳过，属正常；如果 `replay` 报锚点找不到，说明上游又改了这行的写法（当前注释是「是否屏蔽非国内目标的 QUIC 流量」），按提示更新 `anchor` 即可。**别把默认值也改成跟随上游**——那是本 fork 明确的取舍，用户升级后 QUIC 仍应被屏蔽。
- **上游家宽节点组与本 fork VG 家宽是两套语义，别合并**：上游 `d906c45` 的「家宽节点」组用关键词归类（`homeNodeGroupDefinitions`，旧名 `homeRegionDefinitions`，正则 `家宽|住宅|原生\s*IP|家庭宽带|ISP|RES|residential`），受 `生成家宽节点组` 开关控制；本 fork 的 `VG家宽` / `🏠 家宽自动` 只认 `vgRegex` 的 `🏠 XX-家宽-NN` 固定格式，受 `VG家宽` 子开关控制；`⚡ CF前置` 按节点名中的“优选”识别，受 `CF前置` 子开关控制。`VG家宽` 开启时 `buildNodeGroups` 先跳过 VG 节点，`CF前置` 开启时跳过优选节点，避免重复收录。**改任意一边都要先跑相关用例**。`CF前置` 关闭时 `VG家宽` 会被 `main()` 强制关闭，避免只生成半套策略组。
- **`Tools/sync-upstream.js` 的特性清单是唯一真源**：新增 fork 特性时改 `Tools/lib/feature-manifest.js`，不要只手改脚本——否则下次同步会被上游覆盖。判断注入器是否还准确的方法：把 3 个目标临时换成 `git show upstream/main:<path>` 后跑 `apply`，结果应与工作区**逐字节一致**——直接跑 `node Tools/sync-upstream.js replay` 就行，它做的就是这件事（2026-11-13 起覆盖脚本 + Config；2026-12-30 上游删除精简版静态配置后共 3 个文件）。**2026-12-19 上游 `7ff107c` 统一命名后，清单里的 `vg-*` 补丁同时保留旧/新候选锚点与候选级文本**；**2026-12-20 上游 `9fbf8ce` 把精简版脚本改名为 `Script/mihomoScriptLite.js`**，派生目标、`flavorOf()`（保留旧名 `Script.js` 兼容）、测试过滤与 workflow 白名单都要同步；L1 重建必须在 `merge -X theirs` 后对 3 个派生目标逐个对齐上游树（存在则 `git checkout "$UPSTREAM_REF" -- ...`，上游已删则 `git rm -f`，2026-12-30 `26bd52c` 删除精简版静态配置时就是这种 modify/delete）再 `apply`，否则非冲突区残留的旧补丁会被 marker 误判为已存在，留下已重命名的旧变量引用。
- **指定设备出口是独立开关**：`指定设备出口` 默认 `true`（布尔开关，留在 `ruleOptionsEnable`）；`指定设备IP` 默认 `192.168.31.113`，是脚本顶部的字符串常量 `const 指定设备IP`，**不能**放进 `ruleOptionsEnable`——上游测试断言该对象的值全为布尔开关；功能实现位于 `Tools/lib/feature-manifest.js` 的 `device-egress` 特性。策略组通过 `functionalGroupConfigs` 条目复用应用分流组候选逻辑（`direct: true`），并通过 `allowPass: true` 把 `PASS` 注入为第一个候选；上游 2026-12-29 `5c7be15` 把 `serviceConfigs` 拆成 `baseGroups` / `functionalGroupConfigs` / `nodeGroupConfigs`，设备组条目落在 `functionalGroupConfigs` 的 `Spotify` 之后（默认启用组之后、上游 2026-12-30 的 8 个默认关闭组 + `AdBlock` 之前，以免撞上上游对末尾 9 个配置块的顺序断言）；选择 `PASS` 表示跳过当前来源 IP 规则，继续按后续规则正常分流。Bettbox 会自动获得该开关，且节点候选跟随 `分流组添加所有节点`。规则在 `main()` 的 `newConfig.rules` 中动态展开，不能放进静态 `prefixRules`，否则 Bettbox/测试的运行时 true/false 开关不生效；极简国内外分流模式不生成该规则与组；RFC1918 网段直连规则必须早于 `SRC-IP-CIDR`，`SRC-IP-CIDR` 必须早于 `RULE-SET,private,DIRECT`。
- **VG 开关的职责边界是收敛过的，别再把无关东西塞进去**：2026-10 做过一次收敛——`custom_proxy` / `custom_direct` 曾和 VG 绑在同一个三元表达式里（关 VG 就整条规则消失），现已解绑为独立「ruleset-builder 自定义规则集」块；`vgRegex` / `autoExcludeRegex` 的节点排除现在分别受 `VG家宽` / `CF前置` 门控（`Script/mihomoScript.js:1168`、`Script/mihomoScript.js:1328`），否则关闭对应子开关时节点会从所有策略组里凭空消失。判断标准：**`VG` 只作为总开关，`CF前置` 与 `VG家宽` 各自只管自己的策略组与节点排除，但 `VG家宽` 依赖 `CF前置` 开启**；自定义规则集、地区组归属、通用节点过滤都与它们无关。
- **空占位必须用户自填**：两个 `Config/*.yaml` 的 `provider1:` 下，`url` 与 `age-secret-key` 都是空串占位，分别填机场订阅链接与解密私钥；仓库内没有任何已提交的订阅或密钥。
- **改了不 push 等于没改，push 了不发布也等于没改**：jsDelivr 与 raw URL 都按分支/提交取内容。脚本与配置走 `@stable`；图标地址跟随上游（`AIsouler/MyClash@main`），不随本仓库发布变化。只推 `main` 时客户端拿到的仍是上一个 `stable` 提交。发布动作见「分发与发布」一节。
- **测试依赖不装会静默跳过**：`quickjs-emscripten` 缺失时 QuickJS 检查直接略过，看起来仍然"通过"。CI 用 `pnpm install --frozen-lockfile`，本地也建议走同一命令。
- **静默跳过的第二种形态：依赖装了但损坏**。`quickjs-check.js` 只在 `MODULE_NOT_FOUND` 时返回 `null`（跳过）；依赖链里任意一个包损坏同样可能抛 `MODULE_NOT_FOUND`，表现仍是"已跳过"而非报错。不可信就删掉 `node_modules` 后重新 `pnpm install`，并确认 `node Test/run-tests.js --quickjs` 真的执行了 QuickJS 用例。
- **依赖管理统一走 pnpm**：根 `pnpm-lock.yaml` 是唯一锁文件；不要再生成或提交 `Test/package-lock.json`，也不要让 CI 混用 npm 安装。
- **npm 全局缓存不可写**：`~/.npm` 属主不是当前用户，直接 `npm install` / `npx` 会报 `sudo chown -R 501:20 "/Users/liujiaming/.npm"` 并失败。加 `--cache /tmp/npm-cache`（或 `npm_config_cache=/tmp/npm-cache npx ...`）绕过，不要照提示去 sudo chown。
- **`buildFunctionalGroups()` 的返回值与 `main()` 的解构要保持对齐，但极简模式已不再靠「伪造字段」兜底**：全量版 `buildFunctionalGroups` 返回 8 个字段（末项是 `vgCfGroups,`），`main()` 解构同一组字段，并给 `vgCfGroups` 写了 `= []` 默认值。**为什么改成默认值**：2026-10 曾因极简模式分支漏返回 `vgCfGroups` 报 `TypeError: vgCfGroups is not iterable`，当时靠给极简分支补 `vgCfGroups: []` 修好，但那条补丁每次都得上游返回值中间去找锚点，2026-11-03 同步时正好被上游新增的 `chainGroup` 挤掉。现在由解构默认值兜住，极简模式不必再返回该字段，**新增提前 `return` 分支时也不用同步补齐**；代价是「字段漏返回」不再报错，所以必须靠集成测试断言组真的生成出来（`Test/suites/integration.js` 的「极简国内外分流模式 + VG」与「VG 与链式代理互不吞噬」两条）。

- **补丁锚点别绑上游会改的业务内容，要绑稳定结构**：`anchor` 匹配的是**上游原版**里的连续行，上游一动那段代码锚点就失效。2026-11-01 就踩了：lite 版补 GitHub 分流组的补丁 `lite-github-service` 把 `rules: ['RULE-SET,ai,AI'],` 当锚点，上游 `170f615`「补充 Claude 第三方组件域名」把它改成了多行数组，同步直接失败。这个失败很阴险：**merge 无冲突 → `apply` 报「注入 0 处」→ `verify` 全绿**（`marker: /name: 'GitHub',/` 命中就 `skipped`，根本不校验锚点），只有 `replay` 才报「锚点未找到」。**别把 `verify` 通过当成锚点没问题的证据。** 修法是换锚点：现改为锚 Telegram 组开头 `['  {', "    name: 'Telegram',"]` + `insertBefore`，插入位置不变，但不再受 AI 组规则变化牵连。**新写补丁时优先锚注释、组名、`const` 声明，不要锚规则数组、开关默认值这类上游常动量。**（这段留作反面教材：`lite-github-service` 本身已于 2026-11-05 随「精简版 GitHub 组」一并删除，精简版现在完全跟随上游。）

- **锚点还分「锚上游原文」和「锚别的补丁的产物」，后者是更隐蔽的失败源**：如果补丁 A 的锚点那一行是补丁 B 注入的（上游原版里根本没有），那 A 的存活就押在 B 身上 —— B 一旦被删/改，A 会跟着炸，而且报错指向 A，排查方向会被带偏。2026-11-02 全量体检（`node Tools/audit-anchors.js`）在 48 个「补丁 × 版本」组合里查出 3 处这种依赖并已消除：`vg-switch`（原来锚 `chain-switch` 注入的 `链式代理: false,`，改锚上游原文的 `代理IPV6优先: false,`——`chain-switch` 已于 2026-11-03 随上游恢复链式代理而删除，锚点留在上游原文上所以不受影响，只是新增的 `VG` 开关现在排在 `链式代理` 之前）、`custom-ruleset-rules`（原来锚 `prefix-domains` 注入的 `DOMAIN,static-file-global.353355.xyz,直连`，改 `insertBefore` 锚「私有网络直连」这组的上游原文）、`custom-fakeip-filter`（原来锚 `'rule-set:fakeip_filter',`，上游「优化/补充 DNS 过滤项」正是在这一段施工，改 `insertBefore` 锚同数组里最闲的 `'rule-set:geolocation-cn',`；2026-11-05 上游 `1aced69` 又把它换成了 `'rule-set:cn',`，条目级锚点第二次失效，现改为锚数组尾部的 `...proxyFakeIpFilter,`——尾部展开项是这段数组里唯一不随条目增删而变的位置。精简版必须整行 `replace` 把单行数组展开成多行（否则插完超过 120 列会被 prettier 拆行、replay 立刻红），只能整行锚定，失效时按 `verify` 提示更新）。**当时删掉的 `vg-main-groups` 已于 2026-11-03 以「VG 自有载荷」的身份重新加回**（见下一条）：它的锚点改成上游原文的 `...(chainGroup ? [chainGroup] : []),` + `directGroup,`，marker 改成只认 `...vgCfGroups,`，不再押在 `main-groups` 身上。**加新补丁前先跑一遍 `audit-anchors.js --strict`，它会把这类依赖直接判成非 0。**

- **上游重排代码时，同一处会同时存在两种形态——补丁要用「多候选锚点 + 候选级 text」**：2026-11-02 上游 `6bc887c`「代理 IP 规则去掉 no-resolve 并延后到域名规则之后」给 `buildFunctionalGroups` 返回值新增了 `functionalIpRules`，并把 `main()` 里的调用从 5 行折成 2 行，一次打断 3 个补丁 ×2 版本 = 6 个锚点（`chain-return` / `main-destructure` / `chain-minimal-return`）。麻烦点在于**预检 `replay` 用的是 `git merge-base`（旧基线）**，所以 `main` 上的脚本必须仍能被旧形态重建，而合并后又要能被新形态重建——单一锚点做不到。现在 `Tools/lib/patch-engine.js` 支持两种写法：① `substring: true` + 单行片段锚点（只替换行内片段，上游往字段列表中间加东西不受影响）；② `anchor: [{ anchor: [...], text }, ...]` 多候选，按顺序试第一个命中，**每个候选可带自己的 `text`**（旧形态没有 `functionalIpRules`，不能凭空插入；新形态漏了它就会 `functionalIpRules is not defined`）。写多候选时注意 `printWidth: 120`——5 行折行的第一行只要超 120，prettier 就会折回 2 行，所以 `main` 侧只能保留 2 行形态。**2026-11-03 上游恢复链式代理后，`chain-return` / `main-destructure` / `chain-minimal-return` / `chain-groups` / `chain-main` 这些补丁已整体删除**（上游原生具备），多候选能力本身保留备用。

- **比「锚点失效」更隐蔽的是「marker 被上游原生代码抢先命中」**：补丁先查 marker，命中就跳过，根本不走锚点。如果 marker 绑的是一段**上游也可能出现**的写法，那上游一旦写出同样结构，补丁会被判「已存在」，功能整块丢失，而 `verify`（只查 marker）与 `replay`（marker 也命中，回放自然一致）**双双全绿**。2026-11-03 同步上游 `e0eb0da`（恢复链式代理）时就是这样翻车的：`chain-minimal-return` / `chain-full-global` / `main-destructure` / `main-groups` / `chain-return` 的 marker 都是「上游链式代码的产物」，上游把这套代码写回来后全部命中，`vgCfGroups` / `vgCfGroupNames` 的四处载荷被静默丢弃，**VG 功能整个消失且没有任何一个校验步骤报警**。修法是两条：① marker 只写本 fork 独有的文本（例如 `vg-leak-group` 用 `'默认代理', ...vgCfGroupNames, '直连'`，而不是上游也有的 `'默认代理', '直连', ...`）；② **本地特性的载荷必须回归到「自己的特性」名下**，不要寄居在别人的特性里顺带注入（VG 的四处载荷现在独立成 `vg-return` / `vg-global` / `vg-destructure` / `vg-main-groups`，见 `vg-groups`）。**判断某个补丁是否安全的方法：把上游原版单独跑一遍 `apply`，若某补丁被 skip，问一句「上游真的有这个东西吗」——有就必须删掉该补丁，没有就必须收紧 marker。** 按这条规则，`chain-customize`（本 fork 的 `dialer-proxy` 语义补丁）已于 2026-11-03 删除：上游自己就有这段代码，留在清单里只会制造假阳性。`Test/suites/integration.js` 的「VG 与链式代理互不吞噬」与「极简国内外分流模式 + VG」就是为此加的组合用例。

- **「解构字段漏补」是六项校验里唯一只有测试能抓的错**：同一次上游重构中，如果只更新了锚点、忘记在 `main()` 的解构里补 `functionalIpRules`，会出现极其误导的组合：`replay` **逐字节一致**（它只比字节，不跑代码）、`verify` **特性齐全**、`mihomo -t` **四份全过**，但 `node Test/run-tests.js` 直接红 87 项，报 `functionalIpRules is not defined`。原因是上游 `main()` 的 `rules` 拼接里展开了 `...functionalIpRules`，解构漏了就是未定义变量。**教训：不要因为 replay 绿了就跳过测试；改 `buildFunctionalGroups` 的返回值/解构时，字段集合必须成对核对**（与上面那条「返回值必须与解构对齐」是同一类问题的上游版本）。

- **2026-11-06 同步失败复盘：上游「统一开关命名」+「换 CDN」一次打断 4 个锚点**：上游 `b0ea9e4` 把三个开关改名（`极简模式`→`极简国内外分流模式`、`生成倍率组`→`生成高低倍率组`、`屏蔽国外QUIC`→`屏蔽代理QUIC流量`），`feb68ce` 又把图标/规则集 CDN 从 `cdn.jsdmirror.com` 换成 `fastly.jsdelivr.net`，并删掉 `DOMAIN,cdn.jsdmirror.com,直连` 及其上方注释。CI 表现：`rate-default-off` / `quic-default-on` / `prefix-comment` / `prefix-domains` 四个补丁锚点全部失配 → `apply` 注入 0 处、两个脚本「1 个补丁失败，内容未写入」→ 运行 `42138067826` 失败并开 issue。**修法三条，都有普遍意义**：① 开关类补丁的 `anchor` / `marker` / `text` 跟着改名，**fork 的默认值（`生成高低倍率组: false`、`屏蔽代理QUIC流量: true`）不动**——改名的是键，不是取舍（`生成高低倍率组` 曾在 2026-12-03 取消偏离，2026-12-07 又按需求恢复为 `false`）；② 前置直连从「锚上游的 CDN 行」改成「`insertAfter` 锚 `const prefixRules = [`」，注释与三条域名合并成单条补丁，并把 `custom-ruleset-rules` 的 `['', '  // 私有网络直连', ...]` 首行空行去掉（上游删 CDN 行时把那个空行一起删了，锚点跟着废）；③ **凡是「按键名引用选项」的地方都要一起搜**：`.github/workflows/upstream-sync.yaml` 里 `gen-config` 的 `极简模式` 必须改成 `极简国内外分流模式`，因为 `Tools/gen-config.js` 用 `Object.assign(ruleOptionsEnable, options)`，键名写错**不报错**，只会让 `full-minimal` 那条内核校验静默退化成默认配置；`Test/suites/*` 里 fork 遗留的 `withOptions(api, { 极简模式: ... })` 同理（改名后断言才会真的红）。**顺带记一条更一般的判断**：上游「只改名不改语义」的提交在 `compare` 里看起来无害，但只要改名落在锚点或选项键上就是硬失败/静默失效，别因为它 `+/-` 行数小就跳过。**同一批还把 `suites/integration.js` 里 9 条 fork 用例迁进了 `fork.js`**（见「改动流程」）；2026-11-13 进一步把挂载从 `run-tests.js` 挪到独立入口。

- **2026-11-13 同步失败复盘：fork 只要改上游文件，冲突迟早会来（`Test/run-tests.js`）**：同日上游 `4861619` 把 `Test/lib/es2020-check.js` 改名成 `es2026-check.js`、`runES2020Checks` 改名成 `runES2026Checks`，改的正是 fork 挂载行（`const { runForkTests } = require('./suites/fork');`）的下一行，于是 `Test/run-tests.js` 成了「非注入目标文件」冲突，workflow 按设计中止（run `43339738242`，`mihomoScript.js` 的冲突其实能走 L1，是这一个文件把整单拖进 L2）。**更阴险的是 `-X theirs` 的行为**：冲突解完以后我们的 `require` 那行被上游版本吃掉，而函数体里的 `runForkTests(...)` 调用点却留了下来——如果 workflow 允许这个文件走 L1，结果会是 `runForkTests is not defined`，或者更糟：hook 静默消失、fork 用例一条不跑而全绿。修法是**换入口而不是加白名单**：新建 `Test/run-fork-tests.js`（fork 自己的文件，自带 Harness/loadScript/fixtures 装配），把 `run-tests.js` 还原成上游版本，两个 CI workflow 里并列两条命令。原则：**fork 的代码只允许出现在上游不存在的新文件里**；一旦要改上游文件，先问「能不能改成新增文件 + 自己调用」。
- **上游「重构同一段代码」会连带打断锚点，一次要看三层**：同一次 `4861619` 把 `serviceConfigs` 里的 if/else 链改写成嵌套三元（`let groupProxies` → `const groupProxies = svc.includeAll ? ... : ...`），同时给 `buildFunctionalGroups` 的返回值/解构加了 `priorityRules` 字段。后果是三个补丁同时失效：`vg-service-allnodes`（锚的赋值语句没了）、`vg-service-inject`（锚的 if/else 分支没了，且 `const` 不能再被空组兜底赋值）、`vg-return`（字段列表多了一项）。**除了锚点，还要检查 marker**——`vg-service-allnodes` 的 marker 原本匹配 `groupProxies = ruleOptionsEnable.VG`，改写成三元后产物是 `? ruleOptionsEnable.VG`，marker 认不出自己，二次 apply 会重注入并撞锚点。**这块是「校验 · 注入幂等」那一步抓出来的**，所以本地改完锚点务必连续跑两次 `apply`（第二次必须是「注入 0 处」），只跑 `replay` 会漏掉这类自伤。

**2026-11-17 起这段回到 `const` 语义**：`vg-service-allnodes` 产出 `const candidateProxies`（保留 VG 过滤后的原始结果），`vg-service-inject` 再产出 `const functionalGroupProxies = svc.includeAll && candidateProxies.length === 0 ? [...allProxyNames] : candidateProxies` 承接空组兜底；下游 `selected` / `proxies: functionalGroupProxies` 引用不变。不再有「`let` 变量被回写」的写法，与上游的 `const` 风格一致。两个补丁的 marker 因此分别是 `candidateProxies = svc.includeAll` 与 `includeAll 组不能为空`。

- **共享文件（上游也有、fork 也要改）分三档处理，别一律「fork 覆盖」**：2026-11-13 做过一次系统性收口，判据是「上游改动频率 × 改动行数 × 冲突后修复成本」。① **能挪走的挪走**：`.gitignore` 里 fork 只多一行 `.workbuddy/`（本机会话记忆），已挪进 `.git/info/exclude`，该文件现在与上游逐字节相同——换机器要手动重加一次。② **能派生的派生**：`Config/*.yaml` 上游每 10 个提交有 8 个会动，fork 在里面各有两处固定改动（头部链接、QUIC 屏蔽启用），已用 `target: 'config'` 的清单特性接管，`replay` 覆盖到 4 个目标、L1 白名单也放行这两个文件；现在上游改到 QUIC 相邻行（历史上一定冲突）会被自动重建，实测「上游新增一条直连规则 + 我们的注入」可以共存。③ **`README.md` 视为 fork 所有**：它有较多 fork 内容、几乎每次同步都会冲突，2026-12-29 起 `upstream-sync` 在 L1 里把冲突后的 `README.md` 整体恢复为合并前的 fork 版本（上游未冲突的文档改动因此不会自动进入，需要时人工移植），并在日志留 notice；拆成 `FORK.md` 会牺牲门面可读性，不做。`format_and_test.yaml` 走的是另一条路：**fork 检查另立 `fork-ci.yaml`**，上游那份还原原样。
- **`Config/*.yaml` 的 fork 改动也走清单，别手改**：`Tools/lib/feature-manifest.js` 末尾三条特性 `config-brand` / `config-quic-enable` / `config-custom-ruleset`，都带 `target: 'config'`。`patch-engine` 的 `featureAppliesTo()` 按 `flavor` 前缀分区（`full|lite` → 脚本，`config-full` → 配置；精简版静态配置已随上游删除），**脚本补丁绝不会跑进 YAML**（否则脚本锚点在 YAML 里必然找不到、整个文件注入失败）。新增 fork 配置项时照这个模式加，别直接编辑 Config。2026-12-10 的同步失败正是 `1a81867` 手改静态 YAML 却没进清单，replay 报「未声明漂移」直接中止——静态配置的 fork 改动一旦漏声明，同步每天都会红。
  **边界要说清**：`config-quic-enable` 的锚点是「注释行 + 规则行」两行原文——上游只改**相邻**内容（新增规则、调顺序）时 L1 能自动重建（2026-11-13 实测：`-X theirs` + apply 后 fork 链接、QUIC 启用、上游新规则三者共存，replay 逐字节一致）；上游改**这两行本身**（例如把注释文案改写成「如需启用请删除下面的 # 号」）时 apply 会失败并直接报出锚点首行，此时更新 `anchor` 即可——仍然是 L2，但比手解三方冲突快得多。这是「跟着上游走」与「不被上游静默带偏」之间刻意选的取舍：宁可红灯，也不要留一条语义已经过期的 QUIC 规则。

## 相关

- 详细档案：`/Users/liujiaming/Documents/deepseek-harness/default-workspace/project-kb/MyClash.md`
- 项目总索引：`/Users/liujiaming/Documents/deepseek-harness/default-workspace/project-kb/INDEX.md`
