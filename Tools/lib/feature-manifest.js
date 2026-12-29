'use strict';

/**
 * 本 fork 自定义特性清单（声明式补丁）
 *
 * 每条特性 = 一组补丁；每个补丁 = 一个「锚点 → 新文本」的替换/插入动作。
 * 补丁的 marker 命中即视为已注入并跳过，因此对同一份脚本重复执行是安全的。
 *
 * 维护约定：
 *  - 新增 fork 特性时，在这里加一条，不要直接手改上游代码——否则下次同步又会被覆盖。
 *  - anchor 只取能唯一定位目标块的连续几行（trim 后比较，缩进无关）。
 *  - 上游改了目标代码导致锚点找不到时，工具会明确报错并打印锚点首行，按提示更新即可。
 *
 * 文本里若出现 ${...} 或反斜杠正则，注意转义（\${ } 与 \\）。
 */

const FEATURES = [
  {
    id: 'brand',
    title: '脚本头部作者与源仓库指向本 fork',
    patches: [
      {
        id: 'brand-header',
        why: '客户端直接导入本 fork 的 raw URL，头部信息需指向 fork',
        only: 'full',
        marker: /源仓库：https:\/\/github\.com\/xinming7\/MyClash/,
        op: 'replace',
        anchor: [
          ' * 作者：AIsouler',
          ' * 源仓库：https://github.com/AIsouler/MyClash',
          ' * 脚本链接：https://raw.githubusercontent.com/AIsouler/MyClash/main/Script/mihomoScript.js',
        ],
        text: [
          ' * 作者：AIsouler，xinming7',
          ' * 源仓库：https://github.com/xinming7/MyClash',
          ' * 脚本链接：https://raw.githubusercontent.com/xinming7/MyClash/refs/heads/stable/Script/mihomoScript.js',
        ].join('\n'),
      },
      {
        id: 'brand-header-lite',
        why: '同上，精简版头部与全量版只差脚本文件名，但同样是分发出去的地址',
        only: 'lite',
        marker: /源仓库：https:\/\/github\.com\/xinming7\/MyClash/,
        op: 'replace',
        anchor: [
          ' * 作者：AIsouler',
          ' * 源仓库：https://github.com/AIsouler/MyClash',
          ' * 脚本链接：https://raw.githubusercontent.com/AIsouler/MyClash/main/Script/mihomoScriptLite.js',
        ],
        text: [
          ' * 作者：AIsouler，xinming7',
          ' * 源仓库：https://github.com/xinming7/MyClash',
          ' * 脚本链接：https://raw.githubusercontent.com/xinming7/MyClash/refs/heads/stable/Script/mihomoScriptLite.js',
        ].join('\n'),
      },
      // 图标基址有意不动：2026-11-05 起跟随上游 `AIsouler/MyClash@main/Icons/svg/`。
      // 曾有一条 `brand-icons` 补丁把它改指本仓库 @stable（图标自持），已按需求移除；
      // 仓库内的 Icons/ 目录仍保留（与上游同路径，删掉反而会造出 modify/delete 合并冲突），
      // 只是脚本不再引用——`Config/*.yaml` 两个静态配置一直用的就是上游地址。
    ],
  },

  {
    id: 'quic-default-on',
    title: '「屏蔽代理QUIC流量」默认开启（两版）',
    patches: [
      {
        id: 'quic-default-on',
        why: '上游 2026-11-05 把默认值从 true 改成 false；本 fork 仍默认屏蔽（QUIC 走 UDP 易被限速/污染，屏蔽后回落到 TCP 更稳），规则实现跟随上游不改',
        marker: /屏蔽代理QUIC流量: true,/,
        op: 'replace',
        anchor: '  屏蔽代理QUIC流量: false, // 是否屏蔽非国内目标的 QUIC 流量',
        text: '  屏蔽代理QUIC流量: true, // 是否屏蔽非国内目标的 QUIC 流量（本 fork 默认开启）',
      },
    ],
  },

  // 2026-11-30 提交 d181bb0「Disable load balancing and several services」直接手改了
  // 派生目标 Script/mihomoScript.js（只动全量版）把若干开关默认值改成 false，
  // 却没写进清单，导致 replay 报「未声明的漂移」、scheduled upstream-sync 失败。
  // 现把这些默认值纳入清单：上游原版仍是 true，由补丁改成 fork 想要的 false。
  // 精简版（mihomoScriptLite.js）没有这些开关，故 only: 'full'。上游若把任一开关删掉，
  // 对应补丁会「锚点未找到」报错——届时按意图从本块删除该条即可。
  // 2026-12-23 上游 dd58a50 彻底移除负载均衡组，toggle-lb-off 随之删除。
  {
    id: 'toggles-default-off',
    title: '精简策略组：Meta / Line / Crypto / Reddit / PikPak / Patreon / EHentai 默认关闭（仅全量版）',
    only: 'full',
    patches: [
      {
        id: 'toggle-meta-off',
        why: '本 fork 全量版默认关闭 Meta 分流组',
        marker: /Meta: false, \/\/ Meta服务/,
        op: 'replace',
        anchor: '  Meta: true, // Meta服务',
        text: '  Meta: false, // Meta服务',
      },
      {
        id: 'toggle-line-off',
        why: '本 fork 全量版默认关闭 Line 分流组',
        marker: /Line: false, \/\/ Line通讯软件/,
        op: 'replace',
        anchor: '  Line: true, // Line通讯软件',
        text: '  Line: false, // Line通讯软件',
      },
      {
        id: 'toggle-crypto-off',
        why: '本 fork 全量版默认关闭加密货币相关分流组',
        marker: /Crypto: false, \/\/ 加密货币相关服务/,
        op: 'replace',
        anchor: '  Crypto: true, // 加密货币相关服务',
        text: '  Crypto: false, // 加密货币相关服务',
      },
      {
        id: 'toggle-reddit-off',
        why: '本 fork 全量版默认关闭 Reddit 分流组',
        marker: /Reddit: false, \/\/ Reddit论坛/,
        op: 'replace',
        anchor: '  Reddit: true, // Reddit论坛',
        text: '  Reddit: false, // Reddit论坛',
      },
      {
        id: 'toggle-pikpak-off',
        why: '本 fork 全量版默认关闭 PikPak 分流组',
        marker: /PikPak: false, \/\/ PikPak网盘服务/,
        op: 'replace',
        anchor: '  PikPak: true, // PikPak网盘服务',
        text: '  PikPak: false, // PikPak网盘服务',
      },
      {
        id: 'toggle-patreon-off',
        why: '本 fork 全量版默认关闭 Patreon 分流组',
        marker: /Patreon: false, \/\/ Patreon创作者赞助平台/,
        op: 'replace',
        anchor: '  Patreon: true, // Patreon创作者赞助平台',
        text: '  Patreon: false, // Patreon创作者赞助平台',
      },
      {
        id: 'toggle-ehentai-off',
        why: '本 fork 全量版默认关闭 EHentai 分流组',
        marker: /EHentai: false, \/\/ E-Hentai网站/,
        op: 'replace',
        anchor: '  EHentai: true, // E-Hentai网站',
        text: '  EHentai: false, // E-Hentai网站',
      },
    ],
  },

  // 锚点仍绑「代理IPV6优先」（上游长期稳定的一行），因此 VG 开关落在
  // 「代理IPV6优先 → VG → 链式代理」之间，与早期的「链式代理 → VG」顺序不同。
  // 这里刻意不锚 `链式代理:` 那一行：上游 2026-11 恢复链式代理时，同一行的注释文本
  // 就与本地版本不一致（”链式中转” vs “链式中转”），锚它会平白多一处失效点。
  // 选项对象的字段顺序对 mihomo 无影响，仅影响阅读顺序。
  {
    id: 'vg-switch',
    title: 'VG / CF 前置 / VG家宽 开关',
    only: 'full',
    patches: [
      {
        id: 'vg-switch',
        why: '本 fork 独有的 VG / CF 策略组开关；VG 是总开关，CF前置 与 VG家宽 可独立控制',
        marker: /以下为 VG \/ CF 策略配置/,
        op: 'replace',
        anchor: [
          {
            anchor: '  代理IPV6优先: false, // 是否将订阅节点统一为 IPv6 优先（与“代理IPV4优先”同时开启时不生效）',
            text: [
              '  代理IPV6优先: false, // 是否将订阅节点统一为 IPv6 优先（与“代理IPV4优先”同时开启时不生效）',
              '',
              '  // 以下为 VG / CF 策略配置',
              '  VG: true, // 是否启用 VG / CF 策略组（总开关）',
              '  CF前置: true, // 是否生成 ⚡ CF前置 策略组',
              '  VG家宽: false, // 是否生成 VG家宽 / 🏠 家宽自动 策略组',
            ].join('\n'),
          },
          {
            anchor: ['  // 以下为 VG 家宽策略配置', '  VG: false, // 是否启用 VG家宽 / ⚡CF前置 / 🏠家宽自动 策略组'],
            text: [
              '  // 以下为 VG / CF 策略配置',
              '  VG: true, // 是否启用 VG / CF 策略组（总开关）',
              '  CF前置: true, // 是否生成 ⚡ CF前置 策略组',
              '  VG家宽: false, // 是否生成 VG家宽 / 🏠 家宽自动 策略组',
            ].join('\n'),
          },
          {
            anchor: ['  // 以下为 VG 家宽策略配置', '  VG: true, // 是否启用 VG家宽 / ⚡CF前置 / 🏠家宽自动 策略组'],
            text: [
              '  // 以下为 VG / CF 策略配置',
              '  VG: true, // 是否启用 VG / CF 策略组（总开关）',
              '  CF前置: true, // 是否生成 ⚡ CF前置 策略组',
              '  VG家宽: false, // 是否生成 VG家宽 / 🏠 家宽自动 策略组',
            ].join('\n'),
          },
        ],
      },
    ],
  },

  {
    id: 'prefix-direct-hosts',
    title: '规则集下载域名前置直连',
    patches: [
      {
        id: 'prefix-domains',
        why: '本 fork 的自定义规则集走 gh-proxy，域名漏加会形成循环依赖；注释说明原因，防止后人误删',
        marker: /这些域名必须直连/,
        // 上游 2026-11-06 换成 fastly.jsdelivr.net 并删掉了自己的 CDN 直连规则与注释，
        // 原来锚 `'DOMAIN,cdn.jsdmirror.com,直连',` 的两条补丁随之全失效。
        // 改为锚 prefixRules 数组开头：这一段是上游原文，且不依赖任何其它补丁的产物。
        op: 'insertAfter',
        anchor: 'const prefixRules = [',
        text: [
          '  // 这些域名必须直连，否则规则集拉取会走代理形成循环依赖（节点不可用时全部拉取失败）',
          "  'DOMAIN,v6.gh-proxy.org,直连',",
          "  'DOMAIN,gh-proxy.org,直连',",
          "  'DOMAIN,static-file-global.353355.xyz,直连',",
        ].join('\n'),
      },
    ],
  },

  {
    id: 'custom-ruleset',
    title: 'ruleset-builder 自定义规则集（始终生效）',
    patches: [
      {
        id: 'custom-ruleset-rules',
        why: '自定义规则集对应的分流规则，必须与 provider 同时存在',
        marker: /'RULE-SET,custom_proxy,默认代理'/,
        // 锚点只取「私有网络直连」注释：它在两版脚本中唯一，且不随私有规则的值/IP 版本变化。
        // 2026-11-29 上游把首条规则从 `直连` 改成 `DIRECT`，多行锚点因此失效；
        // 继续绑定规则文本会把一次纯语法调整变成同步故障。
        op: 'insertBefore',
        anchor: '  // 私有网络直连',
        text: [
          '',
          '  // 自定义规则集（ruleset-builder 产物，独立维护，始终生效）',
          "  'RULE-SET,custom_proxy,默认代理',",
          "  'RULE-SET,custom_direct,直连',",
          "  'RULE-SET,custom_direct_ip,直连,no-resolve',",
          '',
        ].join('\n'),
      },
    ],
  },

  // 链式代理的开关（`链式代理: false,`）、常数（`dialerProxyName`）、策略组构造与
  // `dialer-proxy` 处理自 2026-11-03 起全部由上游原生提供（上游 e0eb0da 恢复了
  // cf3d3f6 删掉的链式代理），因此这里不再注入任何链式补丁。本 fork 曾有的
  // `chain-customize`（只补不覆盖 + 关闭时清悬空引用）已按「优先复用上游」删除。

  {
    id: 'vg-regex',
    title: 'VG 家宽 / 优选节点识别正则',
    only: 'full',
    patches: [
      {
        id: 'vg-regex',
        why: 'VG 家宽按「🏠 XX-家宽-NN」固定格式识别，优选按关键词识别',
        marker: /const vgRegex = /,
        op: 'insertBefore',
        // 上游 2026-12-29（54caa60）把「定义基础策略组」改成「定义基础策略组配置」，
        // 并重命名 baseGroups → baseGroupConfigs；锚点跟着上游声明走。
        anchor: ['// 定义基础策略组配置', 'const baseGroupConfigs = ['],
        text: [
          '// VG 家宽节点正则（匹配国旗前缀可选：🇭🇰 🏠 HK-家宽-01 或 🏠 HK-家宽-01）',
          'const vgRegex = /^(?:[\\u{1F1E6}-\\u{1F1FF}]{2}\\s)?🏠 [A-Z]{2}-家宽-\\d{2}$/u;',
          '',
          '// 自动选择/负载均衡需要排除的节点关键词（VG 家宽格式由 vgRegex 独立判断）',
          'const autoExcludeRegex = /优选/;',
          '',
        ].join('\n'),
      },
    ],
  },

  {
    id: 'auto-select-first',
    title: '地区组内「自动选择」排首位（仅全量版）',
    only: 'full',
    patches: [
      {
        id: 'auto-select-first',
        why: '上游把自动选择排在末位，本 fork 全量版排首位便于默认命中（精简版保持上游顺序）',
        // 上游 2026-12-29（54caa60）把函数参数 proxies 改名为 proxyNames，
        // 于是产物从 `[urlTestName, ...proxies]` 变成 `[urlTestName, ...proxyNames]`。
        marker: /proxies: \[urlTestName, \.\.\.proxyNames\]/,
        op: 'replace',
        anchor: [
          {
            anchor: '        proxies: [urlTestName, ...proxyNames],',
            text: '        proxies: [urlTestName, ...proxyNames], // 自动选择排在第一位',
          },
          {
            anchor: '        proxies: [urlTestName, ...proxies],',
            text: '        proxies: [urlTestName, ...proxies], // 自动选择排在第一位',
          },
        ],
      },
    ],
  },

  // 精简版的 GitHub 分流组已于 2026-11-05 按需求移除：精简版完全跟随上游，没有该组。
  // 上游只在自己的全量版提供 `GitHub` 开关与分流组，精简版本来就没有——
  // 之前用 `lite-github-switch` / `lite-github-service` 补齐，现在不再补。
  // 想让精简版也有 GitHub 分流，请改用全量版 `Script/mihomoScript.js`。

  {
    id: 'vg-region-filter',
    title: 'VG 开启时家宽/优选节点不进地区组',
    only: 'full',
    patches: [
      {
        id: 'vg-region-filter',
        why: 'CF 前置与 VG 家宽各自只排除自己的节点；任一子开关关闭时，对应节点回落到家宽/地区/其他组',
        marker: /ruleOptionsEnable\.VG && ruleOptionsEnable\.CF前置 && autoExcludeRegex\.test\(proxy\.name\)/,
        op: 'insertBefore',
        anchor: [
          {
            anchor: [
              '    const matchedRegions = getMatchedNodeGroups(proxy.name);',
              '    const isRegionProxy = matchedRegions.some(',
            ],
          },
          {
            anchor: [
              '    const matchedNodeGroups = getMatchedNodeGroups(proxy.name);',
              '    const isRegionProxy = matchedNodeGroups.some(',
            ],
          },
          {
            // 上游 2026-12-29（54caa60）把 `matchedNodeGroups.some(...)` 收成单行；
            // 单行锚 `const matchedNodeGroups = ...` 会同时命中过滤链与节点组构造两处，
            // 因此必须带上这行做消歧。
            anchor: [
              '    const matchedNodeGroups = getMatchedNodeGroups(proxy.name);',
              "    const isRegionProxy = matchedNodeGroups.some((group) => group.type === 'region' && isNodeGroupEnabled(group));",
            ],
          },
        ],
        text: [
          '    // CF 前置与 VG 家宽分别判断，避免关闭其中一个后对应节点从所有策略组消失',
          '    if (',
          '      (ruleOptionsEnable.VG && ruleOptionsEnable.CF前置 && autoExcludeRegex.test(proxy.name)) ||',
          '      (ruleOptionsEnable.VG && ruleOptionsEnable.VG家宽 && vgRegex.test(proxy.name))',
          '    )',
          '      continue;',
          '',
        ].join('\n'),
      },
    ],
  },

  {
    id: 'custom-providers',
    title: '自定义规则集 provider 注册',
    patches: [
      {
        id: 'custom-providers',
        why: 'ruleset-builder 四份规则集的 provider 定义（与前置规则成对存在）',
        marker: /custom_proxy: \{/,
        op: 'replace',
        anchor: "  newConfig['rule-providers'] = finalRuleProviders;",
        text: {
          full: [
            "  newConfig['rule-providers'] = {",
            '    ...finalRuleProviders,',
            '    // 自定义规则集（ruleset-builder 产物，独立维护，始终生效）',
            '    // 尾部 ?path= 不参与下载，仅让 url 与 path-in-bundle 对齐（上游测试要求两者一致）',
            '    custom_proxy: {',
            '      ...domainRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_proxy.mrs?path=/geosite/custom_proxy.mrs',",
            "      path: './ruleset/custom_proxy.mrs',",
            "      'path-in-bundle': 'geo/geosite/custom_proxy.mrs',",
            '    },',
            '    custom_direct: {',
            '      ...domainRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_direct.mrs?path=/geosite/custom_direct.mrs',",
            "      path: './ruleset/custom_direct.mrs',",
            "      'path-in-bundle': 'geo/geosite/custom_direct.mrs',",
            '    },',
            '    custom_fakeip_filter: {',
            '      ...domainRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_fakeip_filter.mrs?path=/geosite/custom_fakeip_filter.mrs',",
            "      path: './ruleset/custom_fakeip_filter.mrs',",
            "      'path-in-bundle': 'geo/geosite/custom_fakeip_filter.mrs',",
            '    },',
            '    custom_direct_ip: {',
            '      ...ipCidrRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_direct_ip.mrs?path=/geoip/custom_direct_ip.mrs',",
            "      path: './ruleset/custom_direct_ip.mrs',",
            "      'path-in-bundle': 'geo/geoip/custom_direct_ip.mrs',",
            '    },',
            '  };',
          ].join('\n'),
          lite: [
            "  newConfig['rule-providers'] = {",
            '    ...finalRuleProviders,',
            '    // 自定义规则集（ruleset-builder 产物，独立维护，始终生效）',
            '    // 尾部 ?path= 不参与下载，仅让 url 与 path-in-bundle 对齐（上游测试要求两者一致）',
            '    custom_proxy: {',
            '      ...domainRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_proxy.mrs?path=/geosite/custom_proxy.mrs',",
            "      path: './ruleset/custom_proxy.mrs',",
            "      'path-in-bundle': 'geo/geosite/custom_proxy.mrs',",
            '    },',
            '    custom_direct: {',
            '      ...domainRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_direct.mrs?path=/geosite/custom_direct.mrs',",
            "      path: './ruleset/custom_direct.mrs',",
            "      'path-in-bundle': 'geo/geosite/custom_direct.mrs',",
            '    },',
            '    custom_fakeip_filter: {',
            '      ...domainRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_fakeip_filter.mrs?path=/geosite/custom_fakeip_filter.mrs',",
            "      path: './ruleset/custom_fakeip_filter.mrs',",
            "      'path-in-bundle': 'geo/geosite/custom_fakeip_filter.mrs',",
            '    },',
            '    custom_direct_ip: {',
            '      ...ipCidrRuleProviderBase,',
            "      url: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/xinming7/ruleset-builder/rules/mihomo/custom_direct_ip.mrs?path=/geoip/custom_direct_ip.mrs',",
            "      path: './ruleset/custom_direct_ip.mrs',",
            "      'path-in-bundle': 'geo/geoip/custom_direct_ip.mrs',",
            '    },',
            '  };',
          ].join('\n'),
        },
      },
      {
        id: 'custom-fakeip-filter',
        why: 'custom_fakeip_filter 是域名规则集，需注册进 fake-ip-filter 而非 rules',
        marker: /'rule-set:custom_fakeip_filter'/,
        only: 'full',
        // 锚数组尾部的 `...proxyFakeIpFilter,`，而不是某个条目：
        // 2026-11-05 上游 1aced69 把 `'rule-set:geolocation-cn',` 换成了 `'rule-set:cn',`，
        // 条目级锚点当场失效。尾部展开项是这段数组最稳定的落点，且必须插在尾部——
        // 上游测试断言 `fake-ip-filter[0] === 'rule-set:private'`，插到首位会让它变红。
        op: 'insertBefore',
        anchor: '      ...proxyFakeIpFilter,',
        text: "      'rule-set:custom_fakeip_filter',",
      },
      {
        id: 'custom-fakeip-filter-lite',
        why: '精简版此处是单行数组，注册新规则集需展开为多行写法',
        marker: /'rule-set:custom_fakeip_filter'/,
        only: 'lite',
        // 精简版是单行数组，只能整行 replace 才能在 prettier 眼里合法（插完超过 120 列会被
        // prettier 拆行，而 CI 的 format job 真的会改写 Script/*.js，改写后 replay 立刻红）。
        // 代价是这行必须跟着上游走：它正是上游调 DNS 过滤项的高频施工区，
        // 2026-11-05 已把 geolocation-cn 换成 cn。锚点失效时 verify 会报，按提示更新即可。
        op: 'replace',
        anchor:
          "    'fake-ip-filter': ['rule-set:private', 'rule-set:fakeip_filter', 'rule-set:cn', ...proxyFakeIpFilter],",
        text: [
          "    'fake-ip-filter': [",
          "      'rule-set:private',",
          "      'rule-set:fakeip_filter',",
          "      'rule-set:cn',",
          "      'rule-set:custom_fakeip_filter',",
          '      ...proxyFakeIpFilter,',
          '    ],',
        ].join('\n'),
      },
    ],
  },

  {
    id: 'vg-groups',
    title: 'VG家宽 / ⚡CF前置 / 🏠家宽自动 三类策略组',
    only: 'full',
    patches: [
      {
        id: 'vg-groups-build',
        why: 'CF 前置与 VG 家宽分别由子开关控制，默认代理只装配实际生成的组',
        marker: /const vgCfGroups = \[\];/,
        op: 'replace',
        anchor: [
          {
            anchor: [
              '  functionalGroups.push({',
              '    ...selectBaseOption,',
              "    name: '默认代理',",
              '    proxies: [...groupNamesOfSelect, ...baseGroupNames, ...customGroupNames],',
              '    icon: `${iconBaseUrl}Proxy.svg`,',
              '  });',
            ],
            text: [
              '  // --- VG / CF 前置策略组 ---',
              '  const vgCfGroups = [];',
              '  const vgCfGroupNames = [];',
              '  const cfEnabled = ruleOptionsEnable.VG && ruleOptionsEnable.CF前置;',
              '  const vgHomeEnabled = ruleOptionsEnable.VG && ruleOptionsEnable.VG家宽;',
              '  const allProxiesWithVg = vgHomeEnabled ? allProxiesNames.filter((name) => vgRegex.test(name)) : [];',
              '  const cfProxies = cfEnabled ? allProxiesNames.filter((name) => autoExcludeRegex.test(name)) : [];',
              '',
              '  if (cfEnabled) {',
              '    if (cfProxies.length > 0) {',
              '      vgCfGroups.push({',
              '        ...groupBaseOption,',
              "        type: 'url-test',",
              '        tolerance: 50,',
              "        'exclude-type': 'DIRECT',",
              "        name: '⚡ CF前置',",
              '        proxies: cfProxies,',
              "        icon: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/lobehub/lobe-icons/refs/heads/master/packages/static-png/light/cloudflare-color.png',",
              '        hidden: false,',
              '      });',
              "      vgCfGroupNames.push('⚡ CF前置');",
              '    }',
              '  }',
              '',
              '  if (vgHomeEnabled) {',
              '    if (allProxiesWithVg.length > 0) {',
              '      const homeAuto = {',
              '        ...groupBaseOption,',
              "        type: 'url-test',",
              '        tolerance: 50,',
              "        'exclude-type': 'DIRECT',",
              "        name: '🏠 家宽自动',",
              '        proxies: allProxiesWithVg,',
              '        icon: `${iconBaseUrl}Auto.svg`,',
              '        hidden: false,',
              '      };',
              '      vgCfGroups.push({',
              '        ...selectBaseOption,',
              "        name: 'VG家宽',",
              '        proxies: [homeAuto.name, ...allProxiesWithVg],',
              "        icon: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Clubhouse_1.png',",
              '      });',
              '      vgCfGroups.push(homeAuto);',
              "      vgCfGroupNames.push('VG家宽');",
              '    }',
              '  }',
              '',
              '  functionalGroups.push({',
              '    ...selectBaseOption,',
              "    name: '默认代理',",
              '    proxies: [...vgCfGroupNames, ...groupNamesOfSelect, ...baseGroupNames, ...customGroupNames],',
              '    icon: `${iconBaseUrl}Proxy.svg`,',
              '  });',
            ].join('\n'),
          },
          {
            anchor: [
              '  functionalGroups.push({',
              '    ...selectBaseOption,',
              "    name: '默认代理',",
              '    proxies: [...selectNodeGroupNames, ...baseGroupNames, ...customNodeGroupNames],',
              '    icon: `${iconBaseUrl}Proxy.svg`,',
              '  });',
            ],
            text: [
              '  // --- VG / CF 前置策略组 ---',
              '  const vgCfGroups = [];',
              '  const vgCfGroupNames = [];',
              '  const cfEnabled = ruleOptionsEnable.VG && ruleOptionsEnable.CF前置;',
              '  const vgHomeEnabled = ruleOptionsEnable.VG && ruleOptionsEnable.VG家宽;',
              '  const allProxiesWithVg = vgHomeEnabled ? allProxyNames.filter((name) => vgRegex.test(name)) : [];',
              '  const cfProxies = cfEnabled ? allProxyNames.filter((name) => autoExcludeRegex.test(name)) : [];',
              '',
              '  if (cfEnabled) {',
              '    if (cfProxies.length > 0) {',
              '      vgCfGroups.push({',
              '        ...groupBaseOption,',
              "        type: 'url-test',",
              '        tolerance: 50,',
              "        'exclude-type': 'DIRECT',",
              "        name: '⚡ CF前置',",
              '        proxies: cfProxies,',
              "        icon: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/lobehub/lobe-icons/refs/heads/master/packages/static-png/light/cloudflare-color.png',",
              '        hidden: false,',
              '      });',
              "      vgCfGroupNames.push('⚡ CF前置');",
              '    }',
              '  }',
              '',
              '  if (vgHomeEnabled) {',
              '    if (allProxiesWithVg.length > 0) {',
              '      const homeAuto = {',
              '        ...groupBaseOption,',
              "        type: 'url-test',",
              '        tolerance: 50,',
              "        'exclude-type': 'DIRECT',",
              "        name: '🏠 家宽自动',",
              '        proxies: allProxiesWithVg,',
              '        icon: `${iconBaseUrl}Auto.svg`,',
              '        hidden: false,',
              '      };',
              '      vgCfGroups.push({',
              '        ...selectBaseOption,',
              "        name: 'VG家宽',",
              '        proxies: [homeAuto.name, ...allProxiesWithVg],',
              "        icon: 'https://v6.gh-proxy.org/https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Clubhouse_1.png',",
              '      });',
              '      vgCfGroups.push(homeAuto);',
              "      vgCfGroupNames.push('VG家宽');",
              '    }',
              '  }',
              '',
              '  functionalGroups.push({',
              '    ...selectBaseOption,',
              "    name: '默认代理',",
              '    proxies: [...vgCfGroupNames, ...selectNodeGroupNames, ...baseGroupNames, ...customNodeGroupNames],',
              '    icon: `${iconBaseUrl}Proxy.svg`,',
              '  });',
            ].join('\n'),
          },
        ],
      },
      {
        id: 'vg-base-groups-filter',
        why: '基础策略组（手动选择/自动选择）在 VG/CF 子开关开启时排除优选与 VG 家宽节点，过滤后为空则回落全部节点',
        marker:
          /const vgFilterEnabled = ruleOptionsEnable\.VG && \(ruleOptionsEnable\.CF前置 \|\| ruleOptionsEnable\.VG家宽\);/,
        op: 'replace',
        // 上游 2026-12-29（5c7be15）把策略组配置拆成 baseGroups / functionalGroupConfigs / nodeGroupConfigs，
        // 基础策略组改由 buildBaseGroups(allProxyNames) 统一装配，原来的 svc.includeAll 过滤点随之消失。
        // 这里把「按子开关过滤节点 + 空组兜底」搬到新的装配函数里。
        anchor: [
          'function buildBaseGroups(allProxyNames) {',
          '  return baseGroupConfigs',
          '    .filter((group) => ruleOptionsEnable[group.name])',
          '    .map((group) => ({',
          '      ...group.baseOption,',
          '      name: group.name,',
          '      ...(group.icon && { icon: group.icon }),',
          '      proxies: [...allProxyNames],',
          '    }));',
          '}',
        ],
        text: [
          'function buildBaseGroups(allProxyNames) {',
          '  const vgFilterEnabled = ruleOptionsEnable.VG && (ruleOptionsEnable.CF前置 || ruleOptionsEnable.VG家宽);',
          '  const filteredProxyNames = vgFilterEnabled',
          '    ? allProxyNames.filter(',
          '        (name) =>',
          '          !(ruleOptionsEnable.CF前置 && autoExcludeRegex.test(name)) &&',
          '          !(ruleOptionsEnable.VG家宽 && vgRegex.test(name)),',
          '      )',
          '    : [...allProxyNames];',
          '',
          '  // 过滤后组不能为空：VG/CF 过滤后若订阅全是相关节点，组会变成空数组，',
          '  // 而 mihomo 校验阶段要求 select/url-test/load-balance 组必须有 proxies 或 use',
          '  const baseProxies = filteredProxyNames.length === 0 ? [...allProxyNames] : filteredProxyNames;',
          '',
          '  return baseGroupConfigs',
          '    .filter((group) => ruleOptionsEnable[group.name])',
          '    .map((group) => ({',
          '      ...group.baseOption,',
          '      name: group.name,',
          '      ...(group.icon && { icon: group.icon }),',
          '      proxies: baseProxies,',
          '    }));',
          '}',
        ].join('\n'),
      },
      {
        id: 'vg-service-vgcfs',
        why: '分流组装配 VG/CF 组名，并让 allowPass 的组（指定设备出口）把 PASS 放在首位',
        marker: /'默认代理',\n\s*\.\.\.vgCfGroupNames,/,
        op: 'replace',
        // 上游 2026-12-29（5c7be15）把分流组配置统一到 functionalGroupConfigs，变量名也从
        // allProxiesNames / customGroupNames / groupNamesOfSelect 换成 allProxyNames /
        // customNodeGroupNames / selectNodeGroupNames；includeAll 分支不复存在。
        anchor: [
          '    const functionalGroupProxyNames = group.reject',
          "      ? ['REJECT', 'REJECT-DROP', 'PASS']",
          '      : [',
          "          '默认代理',",
          '          ...customNodeGroupNames,',
          '          ...baseGroupNames,',
          '          ...selectNodeGroupNames,',
          '          ...(addAllNodesToFunctionalGroupsEnabled ? allProxyNames : []),',
          "          ...(group.direct ? ['直连'] : []),",
          '        ];',
        ],
        text: [
          '    const functionalGroupProxyNames = group.reject',
          "      ? ['REJECT', 'REJECT-DROP', 'PASS']",
          '      : [',
          "          ...(group.allowPass ? ['PASS'] : []),",
          "          '默认代理',",
          '          ...vgCfGroupNames,',
          '          ...customNodeGroupNames,',
          '          ...baseGroupNames,',
          '          ...selectNodeGroupNames,',
          '          ...(addAllNodesToFunctionalGroupsEnabled ? allProxyNames : []),',
          "          ...(group.direct ? ['直连'] : []),",
          '        ];',
        ].join('\n'),
      },
      {
        id: 'vg-cf-dependency',
        why: 'CF前置 是 VG家宽 的前置依赖；关闭 CF前置 时强制关闭 VG家宽，避免只生成半套策略组',
        marker: /CF前置 是 VG家宽 的前置依赖/,
        op: 'insertAfter',
        anchor: '  const newConfig = {};',
        text: [
          '',
          '  // CF前置 是 VG家宽 的前置依赖：关闭 CF前置 时强制关闭 VG家宽，',
          '  // 避免只生成半套（有 VG家宽 / 🏠 家宽自动、没有 ⚡ CF前置）的策略组。',
          '  if (!ruleOptionsEnable.CF前置) ruleOptionsEnable.VG家宽 = false;',
        ].join('\n'),
      },
      {
        id: 'vg-leak-group',
        why: '漏网之鱼组注入 VG 组名',
        marker: /'默认代理', \.\.\.vgCfGroupNames, '直连'/,
        op: 'replace',
        anchor: [
          {
            anchor: "    proxies: ['默认代理', '直连', ...groupNamesOfSelect],",
            text: "    proxies: ['默认代理', ...vgCfGroupNames, '直连', ...groupNamesOfSelect],",
          },
          {
            anchor: "    proxies: ['默认代理', '直连', ...selectNodeGroupNames],",
            text: "    proxies: ['默认代理', ...vgCfGroupNames, '直连', ...selectNodeGroupNames],",
          },
        ],
      },
      // --- 以下是「把 VG 组接到上游既有的链式代理骨架上」的四处载荷 ---
      // 2026-11-03 之前，这四处是寄居在 chain-groups / chain-main 两个特性里的：那些补丁的
      // marker 形如 `finalRuleProviders,\n chainGroup,\n directGroup,`，靠同时命中上游的链式代码
      // 来判定「已注入」。上游恢复链式代理后，原生代码把这些 marker 全部抢先命中，补丁被判「已存在」
      // 而跳过，VG 组随之整块消失（verify 与 replay 都是绿的，因为清单本身也一起失效了）。
      // 现在把 VG 载荷与链式代理彻底解耦：每条补丁的 marker 只认 VG 自己的产物。
      {
        id: 'vg-return',
        why: '全量版返回值带上 VG 组（极简模式提前 return，由 main() 的解构默认值兜底）',
        only: 'full',
        // marker 只认「单独一行的 vgCfGroups,」，与 `...vgCfGroups,`、`vgCfGroups = [],` 区分开
        marker: /^\s*vgCfGroups,$/m,
        op: 'replace',
        // 整段取值字段 + 结尾 `};`：`};` 把 full 的 return 与 main() 的解构区分开，
        // `functionalGroups,` 把 full 的 return 与极简模式的 return 区分开。
        // 上游若在返回值中间插字段，这里会响亮失败——按提示补一行即可。
        // 上游 2026-11-12（4861619）在 functionalIpRules 与 finalRuleProviders 之间加了 priorityRules，
        // 返回值与解构同步增加；锚点必须跟着补这一行。
        anchor: [
          'functionalGroups,',
          'functionalRules,',
          'functionalIpRules,',
          'priorityRules,',
          'finalRuleProviders,',
          'ruleSetDnsPolicy,',
          'chainGroup,',
          'directGroup,',
          '};',
        ],
        text: [
          '    functionalGroups,',
          '    functionalRules,',
          '    functionalIpRules,',
          '    priorityRules,',
          '    finalRuleProviders,',
          '    ruleSetDnsPolicy,',
          '    chainGroup,',
          '    directGroup,',
          '    vgCfGroups,',
          '  };',
        ].join('\n'),
      },
      {
        id: 'vg-global',
        why: '全量版 GLOBAL 组也要能选到 VG 组',
        only: 'full',
        // 必须带上 `...functionalGroups.map(...)` 这一行：分流组里的 `...vgCfGroupNames,` 后面
        // 也紧跟 `...customGroupNames,`，只写后两行会把分流组误判成 GLOBAL。
        // 上游 2026-12-29（54caa60）把回调参数 g 改名为 group。
        marker: /\.\.\.functionalGroups\.map\(\(group\) => group\.name\),\n\s*\.\.\.vgCfGroupNames,/,
        op: 'insertAfter',
        anchor: [
          { anchor: '      ...functionalGroups.map((group) => group.name),', text: '      ...vgCfGroupNames,' },
          { anchor: '      ...functionalGroups.map((g) => g.name),', text: '      ...vgCfGroupNames,' },
        ],
      },
      {
        id: 'vg-destructure',
        why: '解构时给 vgCfGroups 空数组默认值，极简模式不必再在返回值里伪造该字段',
        only: 'full',
        marker: /vgCfGroups = \[\],/,
        op: 'replace',
        anchor: [
          {
            anchor: [
              'chainGroup,',
              'directGroup,',
              '} = buildFunctionalGroups(filteredProxies, generatedNodeGroups, { customProxyNames, customGroup });',
            ],
            text: [
              '    chainGroup,',
              '    directGroup,',
              '    vgCfGroups = [],',
              '  } = buildFunctionalGroups(filteredProxies, generatedNodeGroups, { customProxyNames, customGroup });',
            ].join('\n'),
          },
          {
            anchor: [
              'chainGroup,',
              'directGroup,',
              '} = buildFunctionalGroups(filteredProxies, generatedNodeGroups, { customProxyNames, customNodeGroup });',
            ],
            text: [
              '    chainGroup,',
              '    directGroup,',
              '    vgCfGroups = [],',
              '  } = buildFunctionalGroups(filteredProxies, generatedNodeGroups, { customProxyNames, customNodeGroup });',
            ].join('\n'),
          },
        ],
      },
      {
        id: 'vg-main-groups',
        why: '把 VG 组插入最终 proxy-groups（位于直连组之后、地区组之前）',
        only: 'full',
        marker: /^\s*\.\.\.vgCfGroups,$/m,
        op: 'insertAfter',
        // 锚点尾部必须是 directGroup,（insertAfter 插在锚点最后一行之后）：
        // 若把 `...generatedNodeGroups,` 也写进锚点，VG 组会跑到地区组之后，与历史产物顺序不符。
        anchor: ['...(chainGroup ? [chainGroup] : []),', 'directGroup,'],
        text: '    ...vgCfGroups,',
      },
    ],
  },

  {
    id: 'device-egress',
    title: '指定设备 IP 走专用出口（仅全量版）',
    only: 'full',
    patches: [
      {
        id: 'device-egress-switch',
        why: '路由器场景按来源 IP 给单台设备指定出口；开关关闭时不生成策略组与规则',
        marker: /指定设备出口: true, \/\/ 是否为/,
        op: 'insertAfter',
        anchor: '  链式代理: false, // 是否启用链式代理（自定义节点作为落地节点，经“链式中转”策略组中转）',
        text: [
          '',
          '  // 以下为指定设备出口配置',
          '  指定设备出口: true, // 是否为指定设备生成专用出口策略组和来源 IP 规则',
        ].join('\n'),
      },
      {
        id: 'device-egress-ip',
        why: '设备 IP 是字符串常量，不能放进 ruleOptionsEnable——上游测试要求该对象的值全为布尔开关',
        marker: /^const 指定设备IP = /m,
        op: 'insertBefore',
        anchor: '// 定义前置规则',
        text: [
          '// 指定设备出口的设备 IP（需在路由器 DHCP 中固定）',
          '// 不放进 ruleOptionsEnable：Bettbox 契约要求该对象的值全部是布尔开关',
          "const 指定设备IP = '192.168.31.113';",
          '',
        ].join('\n'),
      },
      {
        id: 'device-egress-rules',
        why: '该设备访问 RFC1918 内网仍直连，其余流量进入专用出口；规则必须早于通用 private 规则',
        marker: /`SRC-IP-CIDR,\$\{指定设备IP\}\/32,指定设备出口`/,
        op: 'insertBefore',
        anchor: '    ...prefixRules,',
        text: [
          '    // 指定设备出口：内网地址直连，其余流量走专用出口（受 指定设备出口 开关控制；极简模式不启用）',
          '    ...(ruleOptionsEnable.指定设备出口 && !ruleOptionsEnable.极简国内外分流模式',
          '      ? [',
          "          'IP-CIDR,10.0.0.0/8,DIRECT,no-resolve',",
          "          'IP-CIDR,172.16.0.0/12,DIRECT,no-resolve',",
          "          'IP-CIDR,192.168.0.0/16,DIRECT,no-resolve',",
          '          `SRC-IP-CIDR,${指定设备IP}/32,指定设备出口`,',
          '        ]',
          '      : []),',
        ].join('\n'),
      },
      {
        id: 'device-egress-service-config',
        why: '复用应用分流组的候选节点逻辑，并让 Bettbox 自动获得该策略组开关',
        marker: /name: '指定设备出口',\n\s*baseOption: selectBaseOption,/,
        op: 'insertAfter',
        // 上游 2026-12-29（5c7be15）把分流组配置收进 functionalGroupConfigs、地区组换成 nodeGroupConfigs，
        // 原来的 ...regionServiceConfigs 已不存在。必须落在 functionalGroupConfigs 内：这个数组才是
        // buildFunctionalGroups 里逐个装配分流组（含 allowPass/直连 语义）的来源。
        anchor: ["    rules: ['RULE-SET,category-ads,AdBlock'],", '  },'],
        text: [
          '  {',
          "    name: '指定设备出口',",
          '    baseOption: selectBaseOption,',
          '    direct: true,',
          '    allowPass: true,',
          '    icon: `${iconBaseUrl}Proxy.svg`,',
          '  },',
        ].join('\n'),
      },
    ],
  },

  // ---------------- 静态配置（Config/*.yaml） ----------------
  // 上游平均每 10 个提交有 8 个会动 Config，而这两个文件里各有两处固定改动。
  // 纳入派生体系后，L1 重建可以把它们一起「取上游侧 + 重新注入」，不必再人工解冲突。
  // 注意 `target: 'config'`：脚本补丁与配置补丁严格分区，否则脚本锚点会在 YAML 里乱撞。
  {
    id: 'config-brand',
    title: '静态配置头部来源指向本 fork',
    target: 'config',
    patches: [
      {
        id: 'config-brand-full',
        why: '客户端直接导入本仓库的 raw URL，配置文件头部应指向 fork 而非上游',
        only: 'config-full',
        marker: /配置链接：https:\/\/raw\.githubusercontent\.com\/xinming7\/MyClash\/main\/Config\/mihomoConfig\.yaml/,
        op: 'replace',
        anchor: '#  配置链接：https://raw.githubusercontent.com/AIsouler/MyClash/main/Config/mihomoConfig.yaml',
        text: '#  配置链接：https://raw.githubusercontent.com/xinming7/MyClash/main/Config/mihomoConfig.yaml',
      },
      {
        id: 'config-brand-lite',
        why: '同上，精简版只差文件名',
        only: 'config-lite',
        marker:
          /配置链接：https:\/\/raw\.githubusercontent\.com\/xinming7\/MyClash\/main\/Config\/mihomoConfigLite\.yaml/,
        op: 'replace',
        anchor: '#  配置链接：https://raw.githubusercontent.com/AIsouler/MyClash/main/Config/mihomoConfigLite.yaml',
        text: '#  配置链接：https://raw.githubusercontent.com/xinming7/MyClash/main/Config/mihomoConfigLite.yaml',
      },
    ],
  },

  {
    id: 'config-quic-enable',
    title: '静态配置里 QUIC 屏蔽默认启用（两版）',
    target: 'config',
    patches: [
      {
        id: 'config-quic-enable',
        why: '上游把这条规则注释掉了；本 fork 两版都默认启用（与脚本里 quic-default-on 的取舍一致）',
        marker: /本 fork 默认启用/,
        op: 'replace',
        anchor: [
          '  # 禁用国外 QUIC 流量（默认不启用，如果想启用请删除前面的#号注释）',
          '  # - AND,((NETWORK,UDP),(DST-PORT,443),(NOT,((OR,((RULE-SET,cn),(RULE-SET,cn_ip,no-resolve)))))),REJECT',
        ],
        text: [
          '  # 禁用国外 QUIC 流量（本 fork 默认启用；不想启用请在前面的 - 前加 # 注释掉）',
          '  - AND,((NETWORK,UDP),(DST-PORT,443),(NOT,((OR,((RULE-SET,cn),(RULE-SET,cn_ip,no-resolve)))))),REJECT',
        ].join('\n'),
      },
    ],
  },

  {
    id: 'config-custom-ruleset',
    title: '静态全量配置接入 ruleset-builder 自定义规则集',
    target: 'config',
    only: 'config-full',
    patches: [
      {
        id: 'config-custom-providers',
        why: '静态全量配置与脚本保持一致：始终注册 4 份自定义规则集 provider',
        marker: /^  custom_proxy:$/m,
        // 插在 rule-providers 段末尾（`# --- 策略组` 之前）——该注释是段边界，上游极少改；
        // 不锚某个具体 provider 尾部，避免上游增删 provider 时锚点跟着失效。
        op: 'insertBefore',
        anchor: '# --- 策略组 (Proxy Groups) ---',
        text: [
          '  # 自定义规则集（ruleset-builder 产物，脚本生成配置中始终注册）',
          '  custom_proxy:',
          '    <<: *rule_providers_domain',
          "    url: 'https://v6.gh-proxy.org/https://github.com/xinming7/ruleset-builder/raw/refs/heads/rules/mihomo/custom_proxy.mrs'",
          "    path: './ruleset/custom_proxy.mrs'",
          '  custom_direct:',
          '    <<: *rule_providers_domain',
          "    url: 'https://v6.gh-proxy.org/https://github.com/xinming7/ruleset-builder/raw/refs/heads/rules/mihomo/custom_direct.mrs'",
          "    path: './ruleset/custom_direct.mrs'",
          '  custom_fakeip_filter:',
          '    <<: *rule_providers_domain',
          "    url: 'https://v6.gh-proxy.org/https://github.com/xinming7/ruleset-builder/raw/refs/heads/rules/mihomo/custom_fakeip_filter.mrs'",
          "    path: './ruleset/custom_fakeip_filter.mrs'",
          '  custom_direct_ip:',
          '    <<: *rule_providers_ip',
          "    url: 'https://v6.gh-proxy.org/https://github.com/xinming7/ruleset-builder/raw/refs/heads/rules/mihomo/custom_direct_ip.mrs'",
          "    path: './ruleset/custom_direct_ip.mrs'",
          '',
        ].join('\n'),
      },
      {
        id: 'config-custom-fakeip-filter',
        why: 'custom_fakeip_filter 是域名规则集，静态配置里同样注册进 fake-ip-filter 而非 rules',
        marker: /- rule-set:custom_fakeip_filter$/m,
        // 单行数组只能整行替换：加第 5 项后超过 printWidth 120，prettier 本来就要求拆成多行。
        // 与 lite 脚本同一处高频施工区，锚点失效时 replay/verify 会立刻报出来。
        op: 'replace',
        anchor: "  fake-ip-filter: ['rule-set:private', 'rule-set:fakeip_filter', 'rule-set:cn', 'rule-set:googlefcm']",
        text: [
          '  fake-ip-filter:',
          '    - rule-set:private',
          '    - rule-set:fakeip_filter',
          '    - rule-set:cn',
          '    - rule-set:googlefcm',
          '    - rule-set:custom_fakeip_filter',
        ].join('\n'),
      },
      {
        id: 'config-custom-rules',
        why: '自定义规则集分流规则与前置直连规则必须与 provider 成对存在，否则拉取走代理形成循环依赖',
        marker: /RULE-SET,custom_proxy,默认代理/,
        // 锚 `# 私有网络直连` 注释而不是 `RULE-SET,private,DIRECT`：上游 2026-11-29 把
        // 首条私有规则从 `直连` 改成 `DIRECT`，绑规则文本的锚点当场失效。
        op: 'insertBefore',
        anchor: '  # 私有网络直连',
        text: [
          '  # 规则集下载域名直连，避免规则集拉取走代理形成循环依赖',
          '  - DOMAIN,v6.gh-proxy.org,直连',
          '  - DOMAIN,gh-proxy.org,直连',
          '  - DOMAIN,static-file-global.353355.xyz,直连',
          '',
          '  # 自定义规则集（ruleset-builder 产物）',
          '  - RULE-SET,custom_proxy,默认代理',
          '  - RULE-SET,custom_direct,直连',
          '  - RULE-SET,custom_direct_ip,直连,no-resolve',
          '',
        ].join('\n'),
      },
    ],
  },
];

module.exports = { FEATURES };
