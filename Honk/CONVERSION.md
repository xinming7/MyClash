# `Config/mihomoConfig.yaml` → `Honk/config.dae` 转换说明

源文件 **未被修改**。本目录是新增文件，不影响现有 CI（`fork-ci` 的 prettier 只扫 `Config/*.yaml`，
`check-repo-facts` 也不检查本目录）。

产物：`Honk/config.dae`（54 个策略组、78 条路由规则）。

---

## 一、能 1:1 平移的

| 源 | honk |
| --- | --- |
| `proxy-groups` 的 40 个组（`select` / `url-test` / `load-balance`） | `group { }` + `policy: select` / `urltest` / `loadbalance` |
| `HK/JP/US/SG/TW_filter`、`home_filter` 正则 | `filter: name(regex: '…')` |
| `exclude_filter`（"不属于任何地区"） | `filter: !name(regex: '…')` |
| `default-selected` | `default:` |
| `lazy: true` | `idle_timeout: 600` |
| `tolerance: 50` | `tolerance: 50`（单位 ms，写法有差异：不带 `ms`） |
| `health-check.url` / `url` | `global.tcp_check_url` 或组级 `check_url` |
| `provider1` 的订阅 | `subscription { }`、`route: direct` 对应 `proxy: DIRECT` |
| `nameserver` / `nameserver-policy` 的分流意图 | `dns.upstream` + `dns.routing.request` |
| `external-controller: 127.0.0.1:9090` | `experimental.clash_api.external_controller` |
| `external-ui-url`（zashboard） | `assets.ui.url` |
| `AND,((NETWORK,UDP),(DST-PORT,443),…)` 禁 QUIC | `l4proto(udp) && dport(443) && …` |
| `DOMAIN,x,直连` / `DOMAIN-SUFFIX,x,直连` | `domain(full: x)` / `domain(suffix: x)` |
| `MATCH,漏网之鱼` | `fallback: 漏网之鱼` |

## 二、靠 geo 包顶替的（最大一块差异）

源配置的 **30+ 个 `.mrs` rule-provider** 在 honk 里**没有任何对应机制**。honk 只认
`domain(geosite: <code>)` / `dip(geoip: <code>)`，代码来自 `geosite.dat` / `geoip.dat`。

所以改用作者配套的 [`Wcoom/honk-rules-dat`](https://github.com/Wcoom/honk-rules-dat) 融合包，
它的 `merged-*` 桶是按源分类重构过的（我已反向解析 geosite.dat 核对过全部桶名与条目数）：

| 源 RULE-SET | 替代的 geosite / geoip code | 条目数 |
| --- | --- | --- |
| `category-ads` | `merged-ads` + `geoip: merged-ads-ip` | 38859 / 226 |
| `geolocation-cn` + `cn` | `geolocation-cn` + `merged-cn` | 110785 |
| `games_cn` / `games_download_cn` | `category-games-cn` | — |
| `synology` / `nvidia_cn` / `apple_cn` | `synology` / `nvidia` / `apple-cn` | — |
| `googlefcm` / `youtube` / `google` / `ai` | `merged-googlefcm` / `merged-youtube` / `merged-google` / `merged-ai` | 16 / 181 / 875 / 262 |
| `github` / `microsoft` / `apple` / `telegram` / `steam` | `merged-github` / `merged-microsoft` / `merged-apple` / `merged-telegram` / `merged-steam` | 65 / 638 / 1505 / 28 / 50 |
| `tiktok` / `twitter` / `reddit` / `meta` / `line` | `merged-tiktok` / `merged-twitter` / `merged-social-other` / `merged-facebook` | 60 / 31 / 84 / 550 |
| `netflix` / `emby` / `pikpak` / `spotify` | `merged-netflix` / `merged-emby` / `merged-pikpak` / `merged-spotify` | 40 / 99 / 16 / 30 |
| `cryptocurrency` / `paypal` / `patreon` / `ehentai` | `merged-tech-other` / — (同上) / — / `merged-ehentai` | 566 / 8 |
| `geolocation-!cn` | `merged-overseas` | 23202 |
| `cn_ip` / `google_ip` / `telegram_ip` / … | `geoip: cn` / `merged-google-ip` / `merged-telegram-ip` / … | — |

**粒度变化**：`paypal` / `patreon` / `cryptocurrency` 这三个源里有独立组，融合包里被并进
`merged-tech-other`，我把它们统一指到 `Crypto` 组。如果要严格分开，需要自己造 geo 包。

**没有替代的源规则集**：
- `fakeip_filter` / `custom_fakeip_filter` —— honk 没有 fake-ip，整段失效（DNS 改为真解析 + qname 分流）
- `douyin` —— 只在 DNS 段用到，已改用 `qname(geosite: merged-douyin)`

## 三、内联进 routing 的（找到了源 YAML）

源配置的 4 个自定义规则集来自 `xinming7/ruleset-builder`。`.mrs` 是 zstd + 自定义 MRS 格式，
但该仓库 `main` 分支有 **源 YAML**，我逐条内联，没有留占位：

| 源 | 处理 |
| --- | --- |
| `custom_proxy`（2 条） | `domain(full: …) -> 默认代理` |
| `custom_direct`（25 条） | `domain(full: …)` / `domain(suffix: …) -> direct` |
| `custom_direct_ip`（1 条） | `dip(103.14.76.98/32) -> direct` |
| `custom_fakeip_filter` | 丢弃（无 fake-ip） |

注意：`+.xxx` 是 mihomo 的"含子域"语法，已转成 `domain(suffix: xxx)`；
`*.xxx` 转成 `domain(full: '*.xxx')`（honk 的 `full:` 支持 `*` 通配）。

## 四、无法平移的（必须知道）

| 源 | 原因 |
| --- | --- |
| `Script/mihomoScript.js` 覆写脚本 + raw URL 导入 | honk 不执行 JS 覆写脚本（和 meow 一样的限制） |
| `fake-ip` + `fake-ip-range` + `fake-ip-filter` | honk 无 fake-ip，改 `dial_mode: domain++` 嗅探 SNI |
| `mixed-port: 7890` / `allow-lan` / `bind-address` | honk 是内核级 tproxy+EBPF，没有混合端口，也不给局域网开 SOCKS |
| 5 个 `🇨🇳 直连 \| *` 节点（含 `ip-version` 变体） | honk 无 direct 类型节点、无 ip-version 选项，直连统一用内置 `direct` |
| `proxy-providers` 的 `additional-prefix` / `exclude-filter` | honk 无对应字段，机场广告节点会一并进池 |
| `profile.store-selected` / `store-fake-ip` | 对应 `experimental.cache_file.enabled` |
| `ntp` 段 | honk 无此配置 |
| `hosts` 段（`doh.pub`、`services.googleapis.cn` 等） | 需写成 `dns.use_host` 的 hosts 文件，本次未做 |
| `tun` 段（`stack: mips` 等） | honk 用 `wan_interface: auto` 接管，不需要 TUN 配置 |
| Clash 特有的 `AND,((OR,((RULE-SET,cn),(RULE-SET,cn_ip))))` | 已等价改写为 `!domain(geosite:…) && !dip(geoip: cn)` |

## 五、正则改写（源里用了环视，Rust regex 不支持）

`(?<![A-Za-z])HKG?(?![A-Za-z])` 这类负向环视在 Rust `regex` crate 里会**直接报错**，
honk 的容错是"忽略该 filter 行"——后果是地区组全部变空，很隐蔽。已改成 `(^|[^A-Za-z])HKG?([^A-Za-z]|$)`。

`low_filter` / `high_filter` 原文有嵌套环视 + `(?!.*(?:剩|期))`，语义上还带"排除已过期节点"。
这类组合无法严格等价，已按语义重写为保守版本（见 config.dae 里的注释）。
**如果你的节点命名特别（例如 `1.0x 倍率`、`免费试用`），建议启动后在 Doona 里核对这两个组的成员。**

## 六、我在转换时主动纠正的 3 处源配置问题

1. **`NETWORK,UDP,REJECT` 是死规则**：源里它写在 `MATCH,漏网之鱼` **之后**，mihomo 永远走不到。
   照搬进 honk 会让所有未匹配的 UDP（含 QUIC、游戏、视频）被阻断。**已删除**，仅保留第 7 条禁 QUIC。
2. **`merged-cn` 的位置**：它与 `merged-apple` 等桶有 4 条重叠（实测），因此放在所有海外专属桶**之后**，
   否则 Apple 的 `mzstatic.com` 等会被国内直连规则抢走。
3. **不给组加 `final: direct`**：节点全挂时静默直连是危险行为（用户以为在代理，实际明文出网）。
   源配置的 `empty-fallback: REJECT` 语义保持不变 —— 组选不出成员时 honk 会失败，而不是偷偷直连。

## 七、上线前必须做的事

1. **填订阅**：`subscription { provider1: '…' }` 取消注释。
2. **放 geo 包**：`geosite.dat` / `geoip.dat` 到
   `/data/user/0/com.boxproxy.honk/files/box/honk/data/`（`assets.geodata` 已配自动更新）。
3. **语法自检**（手机上有内核时）：
   ```bash
   adb shell su -c '/data/user/0/com.boxproxy.honk/files/box/bin/honk \
     -c /data/user/0/com.boxproxy.honk/files/box/honk/config.dae --mock-ebpf'
   ```
   `--mock-ebpf` 只校验配置、不挂 eBPF，最快能看出语法/引用错误。
4. **策略组名不要加引号**：`默认代理 { }` 而不是 `'默认代理' { }`，否则 routing 报 target 未声明。

## 八、本地做过的校验

本机是 macOS，honk 只有 Linux 构建，无法跑真内核，因此只做了静态校验
（脚本未入库，临时放在 `/tmp/validate-dae.py`）：

- 花括号平衡、54 个组名无重复
- 22 个 routing 目标 / 63 处 `group()` 引用 / 全部 `default:` 目标均存在
- **全部 37 个 geosite code 与 10 个 geoip code 都真实存在于 geo 包中**（反向解析 `geosite.dat` / `geoip.dat` 比对）
- 无 Rust 不兼容的环视 / 反向引用

**未验证**：内核是否接受（需在手机上用 `--mock-ebpf` 跑一次）。
