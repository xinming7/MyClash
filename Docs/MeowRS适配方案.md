# 为 Meow-RS 新增适配脚本的改动方案

> 基线：`main` @ `48a5e10`（v1.9.0），`Script/mihomoScript.js` 2054 行、`Script/Script.js` 1643 行。
> 文中行号均为该基线快照，改代码后会漂移；引用前按锚点重新定位（`node Tools/check-doc-refs.js` 只覆盖根目录/`Test`/`Tools` 的 md，不含 `Docs/`）。
> 事实依据：2026-11-23 用 `meow-rs v0.29.0`（aarch64-darwin 官方二进制）+ `mihomo 1.19.34` 对照实测，见文末「实测记录」。

---

## 0. 结论摘要

1. **meow-rs 内核不执行 JS 覆写脚本**。二进制里没有 QJS / Boa / JavaScriptCore / Rhai 符号，README 与 meow-android 的导入方式只有「Clash YAML 订阅 / YAML 编辑 / 文件导入」。所以「适配脚本」不可能在 meow 内核里跑，只能：
   - 跑在**支持脚本模式但内核换成 meow** 的客户端（FlClash / Clash Party / SubStore 这类），或
   - 作为**离线生成器**，把订阅洗成 meow 能吃的 YAML，供官方 Meow 客户端/内核导入。
2. 本方案的产物同时服务这两种场景：**一份生成式脚本 + 一个 Node 侧生成器**，避免像 `concordScript.js` 那样手写副本、长期漂移。
3. 真正必须改的是 **8 个方言语义点 + 2 个结构点**（节点类型白名单、空组引用完整性）；其余（`.mrs` 规则集、`path-in-bundle`、`hidden`、`empty-fallback`、`find-process-mode`、`ntp`、`unified-delay`、`tcp-concurrent`、`?proxy=` 语法本身）实测 meow 都能接受，**不要动**。
4. 最大的隐性风险不是"报错"，而是 **meow 静默吞掉**：规则指向不存在的组时只打一行 WARN 就继续匹配下一条；`-t` 通过但启动即死（`nameserver-policy: system` 就是这样漏掉的）。所以必须有「真启动探活 + 产物断言」两道 CI 闸。

---

## 1. 实测到的 meow 方言差异（决定改动清单）

| #   | 现象                                                                                                                                                                           | meow 行为                                                                                                                                                                                               | mihomo 行为                                           | 证据                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `default-nameserver` 带 `#DIRECT`                                                                                                                                              | **拒绝加载**，进程退出                                                                                                                                                                                  | 接受                                                  | `ERROR ... default-nameserver may not use #PROXY or ?proxy=`                                                                                                                                                                                                                                                                                                                                      |
| 2   | `proxy-server-nameserver` 带 `#DIRECT`                                                                                                                                         | 同上                                                                                                                                                                                                    | 接受                                                  | 同上                                                                                                                                                                                                                                                                                                                                                                                              |
| 3   | 加密条目 `#默认代理`                                                                                                                                                           | `#` 被当 **SNI**，不是出口                                                                                                                                                                              | `#` 是出口                                            | `WARN ... \`#X\` on encrypted entries is SNI — did you mean \`?proxy=X\`?`                                                                                                                                                                                                                                                                                                                        |
| 4   | 加密条目 `?proxy=默认代理`                                                                                                                                                     | 正确识别为出口                                                                                                                                                                                          | 未作断言（mihomo 不是兼容目标）                       | 实测 `?proxy=` 无告警、正常加载                                                                                                                                                                                                                                                                                                                                                                   |
| 5   | `nameserver-policy: 'system'`                                                                                                                                                  | **启动即死**（Class A，不降级）                                                                                                                                                                         | 支持                                                  | `ERROR ... has no valid nameservers` + `nameserver-policy: not found rule-set: private`                                                                                                                                                                                                                                                                                                           |
| 6   | 逻辑规则内嵌 `RULE-SET`                                                                                                                                                        | 整条丢弃                                                                                                                                                                                                | 支持                                                  | `unknown rule type: RULE-SET`                                                                                                                                                                                                                                                                                                                                                                     |
| 7   | `SUB-RULE,块名,组名`                                                                                                                                                           | 不支持带 target                                                                                                                                                                                         | 支持                                                  | `SUB-RULE takes exactly <block-name> — trailing fields are not supported`                                                                                                                                                                                                                                                                                                                         |
| 8   | `AND,((NETWORK,UDP),(DST-PORT,443)),REJECT`                                                                                                                                    | **支持**                                                                                                                                                                                                | 支持                                                  | `/rules` 回读为 `AND \| UDP AND 443 -> REJECT`                                                                                                                                                                                                                                                                                                                                                    |
| 9   | `load-balance strategy: sticky-sessions`                                                                                                                                       | 整组丢弃                                                                                                                                                                                                | 支持                                                  | `unknown strategy 'sticky-sessions'`                                                                                                                                                                                                                                                                                                                                                              |
| 10  | `openvpn` 节点                                                                                                                                                                 | 不支持，整条丢弃                                                                                                                                                                                        | 支持                                                  | `unsupported proxy type: openvpn`                                                                                                                                                                                                                                                                                                                                                                 |
| 11  | `hysteria2` + `ech-opts`                                                                                                                                                       | 整条丢弃（其它协议 ECH 可用）                                                                                                                                                                           | 支持                                                  | `'ech-opts' is not supported by the Rust backend`                                                                                                                                                                                                                                                                                                                                                 |
| 12  | `tun.stack / auto-redirect / strict-route / auto-detect-interface / congestion-controller`                                                                                     | 忽略 + 告警                                                                                                                                                                                             | 生效                                                  | `field is not supported in meow-rs and will be ignored`                                                                                                                                                                                                                                                                                                                                           |
| 13  | `keep-alive-interval`                                                                                                                                                          | 忽略（提示改用 `tcp-keepalive-interval`）                                                                                                                                                               | 生效                                                  | 同上                                                                                                                                                                                                                                                                                                                                                                                              |
| 14  | `format: mrs` 规则集                                                                                                                                                           | **支持**                                                                                                                                                                                                | 支持                                                  | 本地托管真 `.mrs`：domain 250 条、ipcidr 9681 条解析成功                                                                                                                                                                                                                                                                                                                                          |
| 15  | `path-in-bundle`（45 处）                                                                                                                                                      | 静默忽略                                                                                                                                                                                                | 使用                                                  | 无告警、无错误                                                                                                                                                                                                                                                                                                                                                                                    |
| 16  | 规则 target 指向不存在的组                                                                                                                                                     | **静默跳过该规则**，继续下一条                                                                                                                                                                          | 启动报错                                              | `rule DOMAIN matched target 'GhostGroup' which is unavailable ... skipping it`                                                                                                                                                                                                                                                                                                                    |
| 17  | `-t` 校验                                                                                                                                                                      | 只做 offline validation，**漏检 DNS 致命项**                                                                                                                                                            | 接近完整                                              | `-t` 通过、`meow -f` 启动退出                                                                                                                                                                                                                                                                                                                                                                     |
| 18  | 协议支持面                                                                                                                                                                     | ss / vmess / vless / trojan / hysteria2 / snell / anytls / http / socks5 / direct                                                                                                                       | 更宽                                                  | 21 类型逐个探测：ssr / hysteria(1) / tuic / wireguard / ssh / openvpn / masque / tailscale / zerotier / mieru / sudoku 全部 `unsupported`                                                                                                                                                                                                                                                         |
| 19  | `trojan` + `network: ws`                                                                                                                                                       | 只按 TLS+TCP 连接，ws 字段**静默丢弃** → 全部连不通                                                                                                                                                     | 支持 ws                                               | 真实订阅 73 个 trojan+ws：meow **0/73**、mihomo 同批 **59/73**；`crates/meow-config/src/validation.rs` 的 `TROJAN_NODE_KEYS` 只有 server/port/password/sni/skip-cert-verify/udp/smux/mux                                                                                                                                                                                                          |
| 20  | 组级 `timeout` / `max-failed-times` / `empty-fallback` / `default-selected`、`dns.cache-algorithm`、`dns.ipv6`、`tun.dns-hijack` 的 `tcp://` 项、VLESS 的 `alterId` / `cipher` | 全部静默忽略（各刷一条 unknown-keys 告警）                                                                                                                                                              | 生效                                                  | v0.30.0 `-t`：236 条 unknown keys，归一后 86 个节点/配置位；键表见 `validation.rs` 的 `UNSUPPORTED_KEYS` 与各 `*_NODE_KEYS`                                                                                                                                                                                                                                                                       |
| 21  | 冷启动耗时                                                                                                                                                                     | 46 个 rule-provider 串行下载：真实订阅 **~28s**；测试夹具（假节点使 46 个 provider 全部超时重试）**~180s**（同一夹具在 0.29.0 只要 15s）                                                                | 秒级                                                  | v0.30.0 macOS arm64 实测；`-t` 不受影响，但真启动的超时须按 180s 档设，`Tools/meow-verify.js` 默认 300s                                                                                                                                                                                                                                                                                           |
| 22  | TUN + `dns.fake-ip-range6` 但没有 `tun.inet6-address`                                                                                                                          | DNS 返回 fake IPv6 却不建 IPv6 路由，双栈系统优先 IPv6 → **所有域名访问 5s 超时**                                                                                                                       | 两者默认配套（`auto-route` 接管 IPv6）                | v0.30.0 macOS：`curl -4` 200/204 正常、`curl -6` 与默认双栈全 `HTTP=000 t=5.0`；给 `tun` 加 `inet6-address: fdfe:dcba:9876::1/126` 后 8 条 IPv6 路由入 utun，baidu/google/youtube/wikipedia/github 全 200                                                                                                                                                                                         |
| 23  | `external-ui-url`                                                                                                                                                              | **接受但完全不执行**（不告警，静默无效）                                                                                                                                                                | 按该 URL 自动下载面板 zip 并解压到 `external-ui` 目录 | v0.30.0：`-t` exit 0、无任何告警；官方 `migration-from-go-mihomo.md` 明确「External dashboard auto-download (`external-ui-url`) — **not performed**」。本仓库产物带该字段，meow 用户需自行下载面板                                                                                                                                                                                                |
| 24  | `default-nameserver` 带加密方案（`tls://` / `https://`）                                                                                                                       | **只有 hostname 会硬错误**：`tls://dns.google` → `bootstrap root cannot carry a hostname that itself needs resolving`；**IP 字面量允许**（`tls://223.5.5.5`、`https://1.12.12.12/dns-query` 都 exit 0） | 允许（存在 bootstrap 环路风险）                       | v0.30.0 四组对照：`tls://223.5.5.5` exit 0、`tcp://223.5.5.5` exit 0、`tls://dns.google` exit 1、`https://cloudflare-dns.com` exit 1。官方文档表格写「`default-nameserver: tls://...` → Hard error」是**过度概括**，源码 `crates/meow-dns/src/resolver.rs` 的 `DefaultNameserverNotPlain` 只在 `needs_bootstrap()`（即条目本身是 hostname）时触发。**本仓库产物三条全是 IP 字面量，安全，无需改** |
| 25  | `MATCH` 之后的规则                                                                                                                                                             | **永不命中**（与 mihomo 相同：MATCH 是终止规则）                                                                                                                                                        | 同样永不命中                                          | 本仓库两版脚本的 `rules` 末两条是 `MATCH,xxx` + `NETWORK,UDP,REJECT`，后者永远不可达。实测把这两条对调后 meow 能正常解析 `NETWORK`，即若想让「拒绝 UDP」真正生效就得前移；但那会改变分流行为（未命中 UDP 全被拒，影响 QUIC/游戏/语音），且偏离上游语义，**决定不动**                                                                                                                              |
| 26  | 产物中的 `nameserver-policy` / `fake-ip-filter` 用 `rule-set:`                                                                                                                 | 按 rule-provider 解析；**`ipcidr` provider 是硬错误**                                                                                                                                                   | 同                                                    | 已核对：被引用的 6 个 provider（private/cn/fakeip_filter/googlefcm/custom_fakeip_filter 及各分流组 domain provider）全部 `behavior: domain`；`custom_direct_ip`（ipcidr）只在 `rules` 里用、不进 DNS，因此安全。**新增任何 `ipcidr` provider 时别放进 `nameserver-policy`**                                                                                                                       |
| 27  | hysteria2 用 mihomo 的 `auth` 别名传密码                                                                                                                                       | **整条节点被丢弃**（`hysteria2[x]: missing password`）；strict 下是硬错误                                                                                                                               | 支持 `auth`（mihomo 认）                              | 实测某订阅 22 个 hysteria2 全部用 `auth`：meow 非 strict 下逐条 WARN 丢弃并留下 22 条悬空组引用，strict 下整份配置拒绝加载；mihomo `-t` 对同一份配置 successful。源码 `crates/meow-config/src/proxy_parser.rs` 的 `parse_hysteria2` 只读 `password`。另有 `up-speed`/`down-speed` 也是 meow 不认的写法（它只认 `up`/`down`），但纯告警。修复：生成期 `auth`→`password`                            |
| 28  | 加密 DNS 同时带 `?proxy=` 与 `#组名`（如 `https://dns.google/dns-query?proxy=默认代理#YouTube`）                                                                               | **非法 URL**：`#` 紧挨 `?proxy=` 会被判为歧义的第二个代理标签，strict 下 `nameserver-policy` 直接拒绝加载                                                                                               | `#` 是出口后缀                                        | 上游 `b4311ed` 新增 `buildRuleSetDnsPolicy()` 先 `stripDnsSuffix` 再拼 `#组名`；meow 版 `foreignDns` 已无 `#`，漏剥 `?proxy=` 即触发。v0.33.1 实测非 strict 刷 `dns_parser` WARN 并跳过该条策略，strict exit 1；改为 `?proxy=${svc.name}` 后 strict 与真启动均通过                                                                                                                                |

> 注意 #18：meow-android 的 README 把协议面写成 **Shadowsocks / Trojan / AnyTLS / Direct**，比桌面内核窄。若目标是手机端，VLESS / VMess / Hysteria2 是否可用必须先真机确认，这会直接决定"这份配置对手机端还剩多少价值"。

---

## 2. 方案选型

| 方案              | 做法                                                                                                                                         | 代价                                                                                                  | 结论                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| A. 手写整份副本   | 复制 `mihomoScript.js` 改 10 处（8 方言 + 2 结构），像 `concordScript.js` 那样独立维护                                                       | 上游每次改脚本都要手工重放；无 CI 覆盖（concord 现状：不在 `Test/lib/scripts.js`、不在任何 workflow） | ❌ 不采纳，这是漂移的根源                  |
| B. 生成式（推荐） | `Script/meowScript.js` 由 `Tools/build-meow.js` 从 **`mihomoScript.js` + 补丁清单**生成；生成物入库供 raw URL 分发；CI 校验"重新生成无 diff" | 需要一个新工具 + 一份补丁清单                                                                         | ✅ 采纳，与 `sync-upstream` 同一套心智模型 |
| C. 只做静态 YAML  | 手写 `Config/meowConfig.yaml`                                                                                                                | 无法按订阅动态生成组；家宽/地区组全废                                                                 | 作为 B 的补充（手机端只能吃 YAML 时需要）  |

方案 B 的关键收益：上游同步后只需 `node Tools/build-meow.js`，**没有人工合并**；补丁锚点失效时工具明确报错（复用 `patch-engine` 的"不猜"策略），而不是静默生成一份缺功能的脚本。

---

## 3. 目标产物与分发

| 场景                                 | 产物                                                | 分发方式                                        |
| ------------------------------------ | --------------------------------------------------- | ----------------------------------------------- |
| 客户端支持脚本模式、内核是 meow      | `Script/meowScript.js`（+ `meowScriptLite.js`）     | raw URL（`stable` 分支），与现有脚本并列        |
| 官方 Meow 客户端/纯内核（只吃 YAML） | 由 `Tools/meow-emit.js` 从脚本+订阅现生成 YAML/JSON | 用户本地生成后导入 / 交给 SubStore 之类的处理端 |

全部走 `stable` 分支，发布仍靠打 tag，**不新增发布通道**。

> 2026-11-23 决策：**不做静态 `Config/meowConfig*.yaml`**。静态配置无法按订阅动态生成地区/家宽组，与 meow 版的价值点（订阅驱动）冲突；只吃 YAML 的场景统一走 `meow-emit.js`。

---

## 4. 改动清单

### 4.1 新增文件

| 文件                                                    | 作用                                                                                                                   | 为什么必须新增                                                                  | 影响范围                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------- |
| `Tools/lib/meow-manifest.js`                            | `MEOW_FEATURES`：meow 补丁清单（方言 + 结构，锚点对齐 `mihomoScript.js`；条数以清单为准）                              | 把"改哪几行"变成数据，可重复执行、可失败上报                                    | 仅新工具读取                           |
| `Tools/build-meow.js`                                   | 读 `Script/mihomoScript.js` → 应用 `MEOW_FEATURES` → 写 `Script/meowScript.js`；`--check` 只比对不落盘                 | 生成式方案的执行体；`--check` 给 CI 用                                          | 只写 `Script/meow*.js`                 |
| `Script/meowScript.js`                                  | **生成物**，meow 方言全量版（约 1900 行）                                                                              | 分发载体                                                                        | 新入口，不影响现有脚本                 |
| `Tools/meow-emit.js`                                    | Node 侧跑 `meowScript.js` 的 `main()`（复用 `Test/lib/loader.js` 的 vm 沙箱，或 `quickjs-emscripten`）→ 输出 YAML/JSON | 手机端/纯内核只吃 YAML；同时给 CI 提供"可被 `meow -t` 校验的产物"               | 只写指定输出路径                       |
| `Tools/meow-verify.js`                                  | 启动真内核 → 探活 `/version` `/proxies` → 断言组/规则数 → 退出；带超时与端口隔离                                       | `-t` 漏检 DNS 致命项（#17），必须真启动                                         | 仅 CI/本地校验                         |
| `Test/suites/meow.js`                                   | meow 方言断言（见 §8）                                                                                                 | fork 用例只放 `suites/fork.js`（AGENTS.md 约定）；meow 用例体量独立成文件更清晰 | 由 `run-fork-tests.js` 挂载            |
| `Docs/MeowRS.md`                                        | 面向用户的使用说明 + 「与 mihomo 版的区别」                                                                            | 对标 `Docs/FlClashConcord.md`，说明哪些能力必然缩水                             | 文档                                   |
| `Config/meowConfig.yaml`、`meowConfigLite.yaml`（可选） | 静态配置（无脚本场景）                                                                                                 | 手机端只能导入 YAML                                                             | 手工低频维护，需在文档标注"不含动态组" |

### 4.2 修改文件

| 文件                             | 改动                                                                                                                                                                          | 原因                                                                                 | 影响范围                   |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------- |
| `Test/run-fork-tests.js`         | 加入 meow 脚本清单（本文件内定义数组），逐个 `loadScript` + 跑 `suites/meow.js`                                                                                               | 它是 fork 自有文件，改它不会碰上游；**绝不能改 `Test/lib/scripts.js`**（上游施工区） | 只影响 fork 测试入口       |
| `.github/workflows/fork-ci.yaml` | 加 4 步：①`node Tools/build-meow.js --check` ②`node Tools/meow-emit.js` ③`node Tools/meow-verify.js`（下载 meow 二进制，带 sha256 校验、cache）④产物断言 `grep`               | 生成物漂移与方言回退只有 CI 能拦住                                                   | 只加新 step，不动既有 5 步 |
| `README.md`                      | 内核支持表格加一行 Meow；分发说明区分「脚本模式」与「YAML 导入」                                                                                                              | 用户要能选对文件                                                                     | 第 66 行附近的表格         |
| `AGENTS.md`                      | 新增：meow 生成链路、校验命令、已知坑（`-t` 漏检、悬空组静默跳过、`?proxy=` 语法、协议白名单）                                                                                | 记录环境事实，避免下次重新踩                                                         | 文档                       |
| `Tools/lib/doc-refs.json`        | 目前**不需要动**：`check-doc-refs.js` 的 `SCAN_DIRS` 只有 `.`、`Test`、`Tools` 三层顶层，`Docs/` 不在扫描范围；若将来把 `Docs/` 纳入扫描，再登记 `meowScript.js` 的行号特征串 | 避免为一个不存在的校验提前埋配置                                                     | 无（现状）                 |

### 4.3 明确「不修改」的文件与原因

| 文件                                                                                                    | 不改的原因                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Script/mihomoScript.js`、`Script/mihomoScriptLite.js`                                                  | 不引入方言开关。多一个 `if (KERNEL === 'meow')` 分支，等于让所有 mihomo 用户承担回归风险，且与"生成式"方案冲突                                                                                                 |
| `Tools/lib/patch-engine.js`                                                                             | 无需改：`applyFeaturesToContent(content, flavor, FEATURES)` 的 `flavor` 已是入参，传 `'meow'` 即可；`featureAppliesTo` 只按 `target`/`only` 过滤，`MEOW_FEATURES` 全部标 `only:'meow'` 就不会串到现有 4 个目标 |
| `Tools/lib/feature-manifest.js`、`Tools/sync-upstream.js` 的 `DEFAULT_FILES`                            | 不把 meow 纳入 4 目标派生体系：`replay` 的基准是 `upstream/main:<file>`，上游没有 `meowScript.js`，模型不成立。强行加入会让 `replay` 永久报 `missing-in-ref`                                                   |
| `Test/lib/scripts.js`、`Test/run-tests.js`、`suites/unit.js`、`suites/integration.js`、`Test/README.md` | 上游施工区，历史上已因此触发过 L2 人工冲突（2026-11-05、2026-11-13）                                                                                                                                           |
| `Config/mihomoConfig*.yaml`                                                                             | meow 的静态配置是**另一份**，不复用不改写                                                                                                                                                                      |
| `format_and_test.yaml`                                                                                  | 上游文件，保持逐字节相同                                                                                                                                                                                       |

---

## 5. 八个必须适配的点（逐项：原因 / 改法 / 影响）

> 编号对应 `Tools/lib/meow-manifest.js` 的 feature id。

### M1 `meow-dns-default-ns` — `default-nameserver` 去标签

- **位置**：`Script/mihomoScript.js:1748`（`defaultDns`；旧上游名为 `defaultDNS`）
- **原因**：实证 #1，meow 把 `#DIRECT` 当非法代理引用，**整份配置拒绝加载**（exit 1）
- **改法**：`['114.114.114.114', 'tls://223.5.5.5', 'https://1.12.12.12/dns-query']`
- **影响**：致命项；去掉标签后语义不变（这些 DNS 本来就是直连出口）

### M2 `meow-dns-proxy-ns` — `proxy-server-nameserver` 去标签

- **位置**：`:1749`（`proxyServerDns`；旧上游名为 `proxyServerDNS`）
- **原因**：实证 #2，同 M1
- **改法**：同上，三条去 `#DIRECT`
- **影响**：致命项；`buildDnsAndHostsConfig` 的 `shouldRewriteByListen` / hosts 改写逻辑不受影响（它只读订阅里的原始值）

### M3 `meow-dns-proxy-tag` — 加密条目的出口标签改 `?proxy=`

- **位置**：`foreignDns`（旧名 `foreignDNS`，**必须改**）、`stripDnsSuffix`（订阅自带 DNS 走这里，可能产出加密条目 → 必须改）、`buildRuleSetDnsPolicy`（上游 `b4311ed` 起把 `foreignDns` 写入分流组 `nameserver-policy`）；`chinaDns`（旧名 `chinaDNS`）与明文 IP 条目（可选）
- **原因**：实证 #3/#4。`#默认代理` 落在 `https://` 这种加密条目上时，meow 会把 `#` 当 **SNI**，`?proxy=` 才是出口——DNS 查询不再走代理，等于静默丢掉了"境外 DNS 走代理"的设计，弱网下表现为解析失败或回退系统解析（DNS 泄露）。而明文 IP 条目（`223.5.5.5#DIRECT`、`180.184.1.1#DIRECT`）实测被正常当作出口标签，**不改也不报错**
- **改法**：加密条目 `#NAME` → `?proxy=NAME`；`stripDnsSuffix` 的 direct 拼接改为 `prefix + '?proxy=DIRECT'`，并同时剥离已有的 `?proxy=` 参数（`const str = proxyIndex === -1 ? raw : raw.slice(0, proxyIndex)`）；`buildRuleSetDnsPolicy` 对 `http(s)://` 条目拼 `?proxy=${svc.name}`、明文条目拼 `#${svc.name}`。明文 IP 条目为保持两边一致也建议一并改成 `?proxy=DIRECT`，但**不属于必须项**
- **影响**：中高。必须改的部分不报错、只静默降级；若只改 `foreignDns` 而不让 `stripDnsSuffix` 识别 `?proxy=`，分流组策略会拼出 `...?proxy=默认代理#YouTube`，meow strict 直接报 invalid URL（2026-12-24 run `51467745049` 即此原因，实证 #28）

### M4 `meow-dns-no-system` — `nameserver-policy` 的 `'system'`

- **位置**：`buildDnsAndHostsConfig` 的 `nameserver-policy`：`'*': 'system'`（上游 2026-11-29 新增）与 `'rule-set:private': 'system'`
- **原因**：实证 #5，meow 不支持 `system` 且按 Class A **直接退出**，不降级。更坑的是 **`-t` 检不出来**
- **改法**：两个 `system` 都换成显式直连 DNS `['223.5.5.5', '119.29.29.29']`；旧版本没有 `'*'` 时只替换 `rule-set:private`
- **影响**：致命项。语义从"系统解析器"变成"指定公共 DNS"，内网域名解析行为会变——必须在文档里写明，并建议内网用户自行补 `nameserver-policy`

### M5 `meow-quic-rule-flatten` — QUIC 屏蔽规则去掉内嵌 `RULE-SET`

- **位置**：`Script/mihomoScript.js` 的 `blockForeignQuicRules`（旧名 `blockForeignQuic`）
- **原因**：实证 #6，meow 不支持逻辑规则里嵌 `RULE-SET`，整条规则被丢（`ruleOptionsEnable.屏蔽代理QUIC流量` 在本 fork 默认 **true**，所以这条是默认生效路径）
- **改法**（三选一，需产品决策）：
  1. **删掉该规则**：最保守，放弃 QUIC 屏蔽（UDP 443 走代理，Youtube 等可能变慢）
  2. **降级为 `AND,((NETWORK,UDP),(DST-PORT,443)),REJECT`**：实证 #8 可用，但失去"排除国内"的条件，会误杀国内 QUIC（视频/直播回退 TCP）
  3. **用顺序近似**：把 `AND,((NETWORK,UDP),(DST-PORT,443)),REJECT` 放在所有国内直连规则之后。域名类 CN 已被 `geolocation-cn` 命中直连，效果接近原意；缺点是纯 IP 的 CN 目标仍可能误杀
- **影响**：中。**不要用 `SUB-RULE` 替代**——实证 #7，meow 的 `SUB-RULE` 不接受 target，`SUB-RULE,块,组` 整条被丢，等于没写

### M6 `meow-lb-strategy` — 已撤回（2026-12-23）

- **原位置**：`loadBalanceBaseOption.strategy = 'sticky-sessions'`
- **原原因**：实证 #9，meow 只认 `round-robin` / `consistent-hashing`，`sticky-sessions` 会让整个 `负载均衡` 组被丢弃
- **撤回原因**：上游 `dd58a50` 已从 mihomo 全量版彻底移除 `负载均衡` 策略组，mihomo 与 meow 两版都不再生成它，因此不再需要改策略
- **现状**：`MEOW_FEATURES` 中不再有 `meow-load-balance-strategy`；若出现 `load-balance` 组，测试应直接失败

### M7 `meow-tun-keys` — 删 TUN 的不可用字段

- **位置**：`:1996-2004`（`stack: 'mips'`、`auto-redirect`、`strict-route`、`auto-detect-interface`、`congestion-controller`）
- **原因**：实证 #12，全部被忽略并告警。注意 `stack: 'mips'` 是 **mihomo 的合法值**（`mihomo -t` 通过，换成 `bogus` 会 `test failed`），所以它是"mihomo 有效、meow 无效"的字段，不是笔误
- **改法**：删这 5 个键，保留 `enable`、`auto-route`、`dns-hijack`
- **影响**：中。**这是能力差异不是语法差异**：macOS 上 `auto-redirect`（pf 重定向）在 meow 缺失，TUN 接管方式会变；`strict-route` 缺失意味着防泄露能力下降。必须在 `Docs/MeowRS.md` 的「用起来会不太一样的地方」里写明，而不是假装删字段就等价

### M8 `meow-keepalive-key` — `keep-alive-interval` → `tcp-keepalive-interval`

- **位置**：`:1976`
- **原因**：实证 #13，meow 忽略旧键并提示新键名
- **改法**：改键名（语义对齐后才是真的生效）
- **影响**：低，但改了就真生效，属于"顺手修好"

### M9 `meow-proxy-type-filter` — 节点类型白名单

- **位置**：`:908-970` `filterAndNormalizeProxies`（现有过滤只剔除 `direct/reject/rematch`）
- **原因**：实证 #10/#18。meow 不支持 `openvpn / ssr / hysteria(1) / tuic / wireguard / ssh / masque / tailscale / zerotier / mieru / sudoku`，逐个节点报 `unsupported proxy type` 后丢弃。实测这份订阅 320 个节点里 **62 个 openvpn 全丢（19%）**
- **改法**：在 `filterAndNormalizeProxies` 里加一份 meow 支持类型集合，非白名单节点**在脚本侧提前剔除**
- **影响**：高，但收益明确——①日志不再刷 62×N 行噪音；②**组是否为空变得可预判**（配合 M10）；③`手动选择`/地区组不会出现"面板里有、实际不可用"的假节点

### M10 `meow-empty-group-guard` — 空组兜底，保证引用完整

- **位置**：`main()` 末尾（`:2041-2054` 组装 `proxy-groups`/`rules` 之前），新增一个后处理函数
- **原因**：两层事实叠加：
  1. M9 剔除 openvpn 后，`VG家宽`、`🏠 家宽自动` 两个组**成员全空**，meow 会整组丢弃（`group has no valid proxies or providers`）；
  2. 实证 #16，meow 对「规则/组引用不存在的组」**只打一行 WARN 然后跳过该条**——分流静默走偏，不报错、`-t` 也过。
     实测结果：`默认代理` 成员 9→7、`GLOBAL` 少 2 项、40 组变 37 组，且没有任何致命信号
- **改法**（推荐）：**空组补一个 `REJECT` 成员**，而不是删组。理由：原配置的空组语义本来就是 `empty-fallback: REJECT`（`:341`），补 `REJECT` 既保住组不被 meow 删掉，又与原意一致，且引用关系不需要改
- **备选**：删空组 + 把引用它的组内成员与规则 target 改指 `默认代理`。**不推荐**：自动改指会静默改变分流归属
- **影响**：这是 meow 版**唯一需要新增逻辑**的地方（约 15-25 行），其余都是删/改字面量。必须配断言（§8）

### M11 `meow-proxy-field-sanitize` — hysteria2 去掉 `ech-opts`、`auth` 补成 `password`

- **位置**：`filterAndNormalizeProxies` 里 `const filteredProxies = normalizedProxies.map(...)` 之后
- **原因**：
  - 实证 #11：meow 的 hysteria2 不支持 `ech-opts`，命中即**整条节点被丢弃**（其它协议的 ECH 可用）
  - 实证 #27：部分机场用 mihomo 的 `auth` 别名传 hysteria2 密码，meow 的 `parse_hysteria2` **只读 `password`**，命中即整条节点 `missing password` 被丢弃（strict 下整份配置拒绝加载）
  - 这两条都**不看脚本常量、看订阅内容**——任何带这些字段的 hysteria2 节点都会中招
- **改法**：在节点标准化之后，对 hysteria2 节点：①`delete proxy['ech-opts']`；②若 `password` 为空且有 `auth`，则 `password = auth`；③`delete proxy['auth']`
- **影响**：中。删字段 / 映射字段 vs 丢节点，明确选前者。真实订阅实测：`ech-opts` 命中 22 个、`auth` 命中 22 个（同一批节点），修复前这 22 个 hysteria2 全部不可用且留下 22 条悬空组引用；修复后 184 个节点全部被内核接受（含 22 个 hysteria2），内核对象从 207 升到 229
- **附带**：`up-speed`/`down-speed` 同样是 meow 不认的写法（它只认 `up`/`down`），但**纯告警不影响连接**，已在 `meow-verify.js` 的告警白名单里放行，不做删改（删了反而丢失信息）

### M12 `meow-ws-no-early-data` — ws 节点把 `max-early-data` 置 0

- **位置**：`filterAndNormalizeProxies` 里 `const filteredProxies = normalizedProxies.map(...)` 之后
- **原因**：实证 #12。meow 的 ws 传输把 early data base64 后写进 `Sec-WebSocket-Protocol`（照抄 mihomo 的约定，`crates/meow-transport/src/ws.rs` 的 `build_request`），随后又把该请求交给 `tokio-tungstenite 0.29` 做 RFC 6455 握手校验；请求里带这个头即被视为「请求了子协议」，服务器不回就判 `SubProtocolError::NoSubProtocol`，日志为 `Server sent no subprotocol`。mihomo（Go）不做这个校验
- **改法**：`max-early-data` 置 0（保留 `early-data-header-name` 便于回退），`max_early_data == 0` 时 meow 不再写该头
- **影响**：中。代价是每个 ws 连接多 1 个 RTT；收益是带该字段的节点从「必挂」变「可用」。真实订阅 249 节点里有 132 个带 `max-early-data: 2048`（由订阅下发，非本脚本生成），实测可用数 `0/255 → 13/255`，`dial error` 归零

### M13 `meow-select-group-no-url` — select 组摘掉 `url`

- **位置**：生成物 `main()` 返回前（紧跟 `pruneUnavailableGroups(newConfig)`）
- **原因**：实证 #13。本仓库的 `selectBaseOption` 由 `groupBaseOption` 展开，带着 `url`/`timeout`/`max-failed-times`；meow 对 select 组不读 `url`，每轮重建都刷一条 `select: 'url' is not used by select groups and will be ignored`。整份产物 `-t` 共 245 条告警，其中 **99 条**是这一条
- **改法**：产物生成后遍历策略组，`type === 'select'` 时 `delete group.url`；`url-test`/`fallback` 的 `url` 保持不动
- **影响**：低。剔除后告警 245 → 146，剩下 4 类全部来自订阅节点自身（vision+UDP、`skip-cert-verify`）或 `-t` 的离线特性（provider 无缓存）
- **附带**：`Tools/meow-verify.js` 现在会先用 `strict: true` 跑一次离线校验（把配置自身的 Class A 缺陷升级为硬错误），再把 `-t` 的告警按类别比对白名单，出现清单外类别直接判失败——这两条都来自官方 `docs/config-validation.md`

### M14 `meow-trojan-ws-filter` — 剔除 trojan + ws 节点

- **位置**：`filterAndNormalizeProxies()` 的过滤链，与 `meowUnsupportedProxyTypes` 同一处
- **原因**：实证 #19。meow 的 trojan 适配器只有 TLS+TCP，`validation.rs` 的 `TROJAN_NODE_KEYS` 里没有 `network` / `ws-opts`，这两个字段被静默丢弃后内核按「纯 TLS trojan 直连 443」发起连接，服务器回的是明文的 `HTTP 400`。真实订阅 73 个 trojan+ws 节点在 meow 上 **0 通**，同样的 73 个在 mihomo 上 59 通；同一条 `🇺🇸 美国-TROJAN-62`，mihomo 165ms、meow 直接失败
- **改法**：`type === 'trojan' && network === 'ws'` 的节点在脚本侧剔除，与不支持的协议类型走同一套逻辑（组内悬空引用由 `pruneUnavailableGroups` 收口）
- **影响**：以 trojan+ws 为主的订阅会明显变少（该订阅 239 → 166 节点），但留下的是真能连的。**不能靠「转成 VLESS」补救**：两者凭据不同（trojan 用 password、VLESS 用 uuid），转换必然失败。要保留这些节点只能用 mihomo 内核
- **兜底断言**：`Tools/build-meow.js` 的 `FORBIDDEN` 新增 `trojan-ws-node`，生成物里再出现这种组合即构建失败

### M15 `meow-unsupported-fields-strip` — 删掉静默忽略的字段

- **位置**：节点侧紧跟 `filteredProxies`；组/DNS/TUN 侧在 `main()` 里
- **原因**：实证 #20。这些字段在 meow 里既不生效也不报错，只会各刷一条 `unknown keys`：
  - 节点：VLESS 的 `alterId` / `cipher`（mihomo 遗留）
  - 组：`timeout` / `max-failed-times` / `empty-fallback` / `default-selected`
  - DNS：`cache-algorithm` / `ipv6`（顶层 `ipv6` 才是开关）
  - TUN：`dns-hijack` 里的 `tcp://any:53`（meow 只劫持 UDP/53）
- **改法**：生成期 `delete`，**不改 `groupBaseOption` / `dns` 模板本身**——mihomo 版仍然需要这些字段
- **影响**：行为等价（原本就没生效）；`-t` 告警从 126 类降到 11 类。`empty-fallback: REJECT` 的空组兜底已由 `pruneUnavailableGroups` 在产物上落实，删字段不会让空组漏网
- **注意**：`hidden` / `exclude-type` / `tolerance` / `lazy` / `interval` 是 meow **认**的，不要顺手删

### M16 `meow-tun-inet6-address` — TUN 补 `inet6-address`（随 `meow-tun-keys` 一起注入）

- **位置**：`meow-tun-keys` 补丁的 `text` 里，与 TUN 块的替换同时生效
- **原因**：实证 #22。本仓库 DNS 段带 `fake-ip-range6: 2001:2::1/48`，meow 会据此返回 fake IPv6；但 **TUN 没有 `inet6-address` 时它不装 IPv6 路由**，`fake-ip-range6` 的地址无处可去。现代系统默认双栈 + Happy Eyeballs 优先 IPv6，于是**每个域名访问都卡到 5 秒超时**——而 `curl -4` 完全正常，很难第一时间想到是 IPv6。meow 会打一条 WARN 点明（`'dns.fake-ip-range6' is configured but the device has no 'inet6-address'`），但只在启动日志里
- **实测**（v0.30.0 / macOS arm64，真启动 + 真 curl）：
  - 未修：`curl -4` baidu 200 / google 204；`curl -6` 与默认双栈 **全部 `HTTP=000 t=5.0`**
  - 修复后：8 条 IPv6 分割路由（`100::/8`…`8000::/1`）全部指向 utun，默认 IPv6 出口 `interface: utun4`，baidu/google/youtube/wikipedia/github 全部 200，裸 `curl` 出口 IP 为节点 IP
- **改法**：TUN 块加 `'inet6-address': 'fdfe:dcba:9876::1/126'`（ULA 私网段，避免与真实 IPv6 冲突）
- **影响**：meow 版 TUN 从「只能 IPv4」变成「IPv4+IPv6 双栈」，且不改变 mihomo 版任何行为（mihomo 的 `auto-route` 本来就接管 IPv6）
- **兜底**：`Tools/build-meow.js` 的 `REQUIRED` 加了 `tun-inet6-address`，`Test/suites/meow.js` 加了配套用例（同时断言 `dns.fake-ip-range6` 存在，两者必须成对）

### M17 `meow-external-ui` — 面板不自动下载（仅文档，无补丁）

- **现象**：`external-ui-url` 被 meow 接受但**完全不执行**（实证 #23）。mihomo 会按该 URL 下载面板 zip 并解压到 `external-ui`，meow 不下载、不告警，`-t` 也是 exit 0。用户打开 `http://<控制器>/ui` 得到空白/404 时，不会看到任何错误线索。
- **为什么不加补丁**：字段留着完全无害；删掉反而让 meow 版与 mihomo 版的产物差异变大、且用户想自己装面板时还要找文档。正确做法是**在文档里写清楚**（`Docs/MeowRS.md` 已补）。
- **用户侧做法**：自行下载 zashboard 等面板，解压到 `external-ui` 指向的目录（默认 `ui`，相对 meow 的 home 目录）。

### 附带说明（不用改，但要知道）

| 项                                                                                                            | 结论                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.mrs` 规则集（45 个 provider）                                                                               | meow 原生支持（实证 #14），**保持 `format: mrs` 不动**，不要为 meow 换 `.yaml`                                                                                                                                                                                                                |
| `path-in-bundle`（45 处）                                                                                     | meow 静默忽略（实证 #15），保留即可；若想清日志可整条删，但会让 mihomo 版与 meow 版差异无谓变大                                                                                                                                                                                               |
| `hidden` / `empty-fallback` / `exclude-type` / `max-failed-times` / `tolerance` / `lazy` / `interval`         | 均被接受，不动                                                                                                                                                                                                                                                                                |
| `select` 组的 `url`（实证：`select: 'url' is not used`，93 条告警）                                           | 纯噪音。可选做法：meow 版 `selectBaseOption` 不写 `url`。收益只有日志干净，**列为可选项**                                                                                                                                                                                                     |
| `external-ui` / `bind-address` / `find-process-mode` / `ntp` / `profile` / `unified-delay` / `tcp-concurrent` | 无告警，接受，不动                                                                                                                                                                                                                                                                            |
| `external-ui-url`                                                                                             | **接受但绝不执行**（实证 #23）：mihomo 会按此 URL 自动下载面板 zip 并解压到 `external-ui` 目录，meow **不下载**（官方 `migration-from-go-mihomo.md`「External dashboard auto-download — not performed」）。面板要自己下载解压到 `external-ui` 指向的目录，否则 `/ui` 打不开。字段本身留着无害 |

---

## 6. 与现有逻辑的隔离方式

四道闸，从粗到细：

1. **文件闸**：`Script/meowScript.js` 是生成物，不参与 `sync-upstream` 的 4 目标；`patch-engine.flavorOf()` 白名单里没有它 → 任何人误用 `sync-upstream --file Script/meowScript.js` 会直接报"无法识别的目标文件"，不会半注入。
2. **清单闸**：`MEOW_FEATURES` 每条都标 `only: 'meow'`，`applyFeaturesToContent(content, 'meow', MEOW_FEATURES)` 只匹配自己；现有 `FEATURES` 里 `only: 'full'/'lite'` 的补丁不会误入 meow 目标（反之亦然）。
3. **生成闸**：`Tools/build-meow.js --check` 在 CI 里重跑生成并 `git diff --exit-code`。任何"手改生成物"或"上游改了锚点导致补丁失效"都会被立刻挡下，而不是等到用户节点全挂。
4. **分发闸**：独立 raw URL + 独立文档 + README 表格里与 mihomo 版并列且注明"两套不要混用"，沿用 concord 版已有的用户心智。

---

## 7. 兼容性风险

| 等级 | 风险                            | 说明与缓解                                                                                                                                                                                                       |
| ---- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 高   | **`-t` 通过 ≠ 能启动**          | 实证 #5/#17：`nameserver-policy: system` 是 `-t` 放行、启动即死。缓解：`Tools/meow-verify.js` 必须真启动探活；文档里明确禁止把 `-t` 当上线判据                                                                   |
| 高   | **悬空引用静默跳过**            | 实证 #16：规则 target 缺失只 WARN。缓解：M10 + 产物断言「rules 的 target ⊆ groups ∪ {DIRECT,REJECT,REJECT-DROP,PASS,GLOBAL}」                                                                                    |
| 高   | **手机端协议面更窄**            | meow-android README 只列 SS/Trojan/AnyTLS/Direct。若成立，VLESS/VMess/Hysteria2 在手机端全部不可用，这份配置对手机端价值有限。**必须先真机确认再决定是否投入**                                                   |
| 中   | **能力差异被"删字段"掩盖**      | M7 删掉 `auto-redirect/strict-route` 后配置能跑，但 macOS 上 TUN 接管与防泄露能力确实变弱。缓解：文档如实写差异，不做"已适配"的过度承诺                                                                          |
| 中   | **`stripDnsSuffix` 的语义替换** | 它同时服务 `privateDns`（旧名 `privateDNS`）与 `nameserver-policy`，改标签写法会波及「订阅里自带私有 DNS」的机场。缓解：meow 版保留原逻辑，只换标签字符串；`Test/suites/meow.js` 加一条针对含私有 DNS 夹具的断言 |
| 中   | **生成物 1900 行入库**          | 体积与 review 成本；生成物不该手改，但 git 里看不出来。缓解：文件头写一行 `// 本文件由 Tools/build-meow.js 生成，请勿手工修改（改 Tools/lib/meow-manifest.js）`                                                  |
| 低   | 规则集/图标源被墙               | 与内核无关（mihomo 同环境也只成功 4/49）；文档沿用 concord 版的说明                                                                                                                                              |
| 低   | meow 版本漂移                   | 结论基于 v0.29.0；CI 里固定二进制版本 + sha256，升级时先跑 `meow-verify` 再改清单                                                                                                                                |

---

## 8. 回归验证点

### 8.1 每次 `build-meow` 之后必跑

| 检查                   | 命令                                                                 | 通过标准                                                     |
| ---------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| 生成物无漂移           | `node Tools/build-meow.js --check`                                   | 退出码 0                                                     |
| 语法 ES2020            | `node Test/run-tests.js`                                             | 全绿（它扫 `Test/lib/scripts.js`，需另加 meow 到 fork 入口） |
| 方言断言               | `node Test/run-fork-tests.js`                                        | 含 `suites/meow.js` 全部通过                                 |
| 现有 mihomo 版未受影响 | `node Test/run-fork-tests.js` + `node Tools/sync-upstream.js verify` | 全绿                                                         |

### 8.2 产物断言（`Tools/meow-emit.js --assert`，最划算的一组）

对生成的 YAML/JSON 做静态检查，任何一条命中即失败：

1. `dns.default-nameserver` / `dns.proxy-server-nameserver` 里**不得出现** `#` 或 `?proxy=`
2. 全文不得出现 `#DIRECT` / `#默认代理` / `'system'`
3. 不得生成 `type: load-balance` 策略组（上游已整体移除）
4. 不得有 `tun.stack` / `tun.auto-redirect` / `tun.strict-route` / `tun.auto-detect-interface` / `tun.congestion-controller` / `keep-alive-interval`
5. `proxies[*].type` ⊆ 白名单（§7 #18）
6. `hysteria2` 节点不得带 `ech-opts`
7. **`rules[*].proxy` ⊆ `proxy-groups[].name` ∪ `{DIRECT,REJECT,REJECT-DROP,PASS,GLOBAL,COMPATIBLE}`**
8. 所有 `proxy-groups[].proxies` 里的组名引用必须存在
9. 不得存在内嵌 `RULE-SET` 的 `AND/OR/NOT` 规则

第 7、8 条是 meow 特有的"静默失效"防线，比任何日志都可靠。

### 8.3 内核级

```bash
node Tools/meow-emit.js Script/meowScript.js /tmp/meow.yaml '{"VG":true}'
./meow -f /tmp/meow.yaml -t          # 第一道，会漏检 DNS
node Tools/meow-verify.js /tmp/meow.yaml   # 第二道：真启动 + 探活 + 数断言
```

`meow-verify` 要断言：进程存活、`/version` 200、`/proxies` 组数 == 预期、`/rules` 条数 == 预期、**日志里无 `ERROR`**。

### 8.4 人工/对照

| 场景                   | 做法                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------- |
| 与 mihomo 版对照       | 同订阅分别生成，diff 组名/规则名，差异必须**只有** M5/M9/M10 解释得通的那几项           |
| 家宽订阅（含 openvpn） | 用含 `🏠 XX-家宽-NN` 的夹具，确认 `VG家宽`/`🏠 家宽自动` 是"补 REJECT 保住"而不是"消失" |
| 私有 DNS 订阅          | 夹具里带 `dns.nameserver` 自定义条目，确认 `stripDnsSuffix` 改写正确                    |
| 真机                   | 手机端至少验证：SS/Trojan 各一条能通；VLESS/Hysteria2 是否可用（决定文档措辞）          |

---

## 9. 落地顺序（建议分 3 个 PR）

1. **P1 只做生成链路，不改行为**：`Tools/lib/meow-manifest.js`（仅 M1–M4，DNS 四项）+ `Tools/build-meow.js` + 生成 `Script/meowScript.js` + CI 的 `--check` 与 `meow-verify`。目标：能启动、DNS 正确。
2. **P2 修语义差异**：M5（QUIC 规则，需先定方案）、M7/M8（TUN 与 keepalive）+ 产物断言 1–6 条。
3. **P3 修节点与引用完整性**：M9（类型白名单）、M10（空组兜底）+ 断言 7–9 条 + `Docs/MeowRS.md` + README/AGENTS 更新 + 可选静态 `Config/meowConfig*.yaml`。

每个 PR 都要先回答 AGENTS.md 里那条约定：**README 要不要改、改哪几行**，等确认后再提交。

---

## 10. 已决策（2026-11-23）与落地状态

| 决策点             | 结论                                                            | 落地                                                                                                                      |
| ------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| QUIC 屏蔽规则      | **直接删除**（M5 方案 1）                                       | `blockForeignQuicRules` 置空数组，开关保留但对该版本无效；`meow-emit.js` 断言"逻辑规则不得内嵌 RULE-SET"                  |
| 手机端是否在目标内 | **在**。官方客户端只吃 YAML，故 `meow-emit.js` 是手机端的主路径 | `Docs/MeowRS.md` 的「用法一/用法二」都按"最终喂 YAML"写；VLESS/VMess/Hysteria2 在手机端的可用性仍需真机确认（见 §7 风险） |
| 静态 YAML          | **不做**                                                        | 不新增 `Config/meowConfig*.yaml`，避免与订阅驱动的价值点冲突                                                              |

落地状态（已完成）：

- `Tools/lib/meow-manifest.js`（13 条特性）+ `Tools/build-meow.js`（生成 / `--check` / `--only` / `--dry-run`）
- `Script/meowScript.js` 生成物（prettier 通过；`build-meow --check` 与工作区逐字节一致）
- `Tools/meow-emit.js`（10 条产断言）、`Tools/meow-verify.js`（真启动探活）
- `Test/suites/meow.js` 12 条用例，挂在 `Test/run-fork-tests.js`（未碰 `Test/lib/scripts.js`）
- `fork-ci.yaml` 新增 4 步：build 一致性 → 产物断言 → 下载固定版本 meow（sha256 校验）→ 内核验证
- 文档：`Docs/MeowRS.md`（用户向）、`README.md` 内核表格、`AGENTS.md` 变体说明与已知坑

实测结论：meow 版产物 `meow -t` 零告警通过、真启动 41 组/23 节点/55 规则全部被接受；
同一夹具下 mihomo 版被 `meow-emit` 的断言拦下 16 处、真启动直接退出——正反两边都有对照。

## 附：实测记录（可复现）

```bash
# 二进制与校验
curl -sL -o meow.tar.gz https://github.com/meow-rs/meow-rs/releases/download/v0.29.0/meow-v0.29.0-aarch64-apple-darwin.tar.gz
shasum -a 256 meow.tar.gz   # e5ed5ae6fa0981b5359065820d937d13f3cba5cb92a0b2533209bc120097dd08

# 协议白名单探测（21 类型）
./meow -f types.yaml -t      # 仅 ss/vmess/vless/trojan/hysteria2/snell/anytls/http/socks5/direct 通过类型检查

# .mrs 支持（本地托管真 mrs）
python3 -m http.server 18080 --bind 127.0.0.1   # 提供 private.mrs / cn_ip.mrs
./meow -f mrs-meow.yaml -d /tmp/home
curl -s http://127.0.0.1:19998/providers/rules  # p_domain ruleCount=250, p_ip ruleCount=9681

# ?proxy= 与 AND 规则
./meow -f probe2.yaml -d /tmp/homeA
curl -s http://127.0.0.1:19994/rules            # RULE-SET / AND(UDP AND 443) / MATCH 三条俱在

# 悬空组静默跳过
./meow -f probe3.yaml -d /tmp/homeE             # 规则 target=GhostGroup
# WARN ... which is unavailable for this connection ... skipping it
# 随后落到 MATCH(G)
```

同类报告见 `/Users/liujiaming/Downloads/meow-rs-兼容性测试报告.md`（本次兼容性测试的完整日志与原始配置的适配 diff）。
