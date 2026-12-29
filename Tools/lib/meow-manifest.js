'use strict';

/**
 * Meow-RS 方言补丁清单
 *
 * 与 `feature-manifest.js` 同一套机制、不同的目标：本清单只用于把
 * `Script/mihomoScript.js` 派生出 `Script/meowScript.js`（由 `Tools/build-meow.js` 执行），
 * 不参与 `sync-upstream.js` 的 4 个派生目标，也不会被注入到 mihomo 版脚本里。
 *
 * 为什么用补丁而不是维护一份手写副本：`Script/concordScript.js` 就是手写副本的下场——
 * 上游改脚本时没人会记得同步它，它也不在任何 CI 里，最后两份文件语义悄悄分叉。
 * 这里把「meow 与 mihomo 的差异」写成数据，上游同步后重跑一次生成即可。
 *
 * 约束：
 *  - 每条 feature 必须标 `only: 'meow'`，否则 `featureAppliesTo` 会把它放进 full/lite 目标。
 *  - 锚点取能唯一定位目标块的连续行（trim 后比较，缩进无关）；锚点找不到会直接抛错，不会静默跳过。
 *  - 每项改动的原因与影响范围见 `Docs/MeowRS适配方案.md` 第 5 节（M1–M10 与这里一一对应）。
 */

// meow-rs 不支持的协议类型（21 种类型逐个探测的结论，见 Docs/MeowRS适配方案.md 实证 #18）
const UNSUPPORTED_PROXY_TYPES = [
  'openvpn',
  'ssr',
  'hysteria',
  'tuic',
  'wireguard',
  'ssh',
  'masque',
  'tailscale',
  'zerotier',
  'mieru',
  'sudoku',
];

const MEOW_FEATURES = [
  {
    id: 'meow-brand',
    title: '头部改为 meow 版 + 生成物声明',
    only: 'meow',
    patches: [
      {
        id: 'meow-brand-header',
        why: '客户端导入的是 meow 版 raw URL；同时标明本文件由工具生成，避免被手改',
        marker: /本文件由 Tools\/build-meow\.js 生成/,
        op: 'replace',
        anchor: [
          '/**',
          ' * mihomo配置覆写脚本（全量版）',
          ' * 作者：AIsouler，xinming7',
          ' * 源仓库：https://github.com/xinming7/MyClash',
          ' * 脚本链接：https://raw.githubusercontent.com/xinming7/MyClash/refs/heads/stable/Script/mihomoScript.js',
          ' * 友情推荐，非常好用、省电且内存占用低的代理软件：https://github.com/appshubcc/Bettbox',
          ' */',
        ],
        text: [
          '/**',
          ' * meow配置覆写脚本（全量版）',
          ' * 作者：AIsouler，xinming7',
          ' * 源仓库：https://github.com/xinming7/MyClash',
          ' * 脚本链接：https://raw.githubusercontent.com/xinming7/MyClash/refs/heads/stable/Script/meowScript.js',
          ' * 兼容说明：已按 meow-rs 兼容性测试裁剪不支持的写法（DNS 出口标签、nameserver-policy 的 system、',
          ' *           内嵌 RULE-SET 的 QUIC 规则、TUN 扩展键、openvpn 等协议）',
          ' *',
          ' * 本文件由 Tools/build-meow.js 生成，请勿手工修改——改 Tools/lib/meow-manifest.js 后重跑生成。',
          ' * 差异清单与实测依据见 Docs/MeowRS适配方案.md。',
          ' *',
          ' * 友情推荐，非常好用、省电且内存占用低的代理软件：https://github.com/appshubcc/Bettbox',
          ' */',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-dns-default-ns',
    title: 'default-nameserver 去掉代理标签（否则拒绝加载）',
    only: 'meow',
    patches: [
      {
        id: 'meow-default-ns-untagged',
        why: 'meow 明确禁止 default-nameserver 使用 #PROXY/?proxy=，命中即整份配置失败（实证 #1）',
        marker: /const default(?:DNS|Dns) = \['114\.114\.114\.114',/,
        op: 'replace',
        anchor: [
          {
            anchor:
              "const defaultDNS = ['114.114.114.114#DIRECT', 'tls://223.5.5.5#DIRECT', 'https://1.12.12.12/dns-query#DIRECT'];",
            text: "const defaultDNS = ['114.114.114.114', 'tls://223.5.5.5', 'https://1.12.12.12/dns-query'];",
          },
          {
            anchor:
              "const defaultDns = ['114.114.114.114#DIRECT', 'tls://223.5.5.5#DIRECT', 'https://1.12.12.12/dns-query#DIRECT'];",
            text: "const defaultDns = ['114.114.114.114', 'tls://223.5.5.5', 'https://1.12.12.12/dns-query'];",
          },
        ],
      },
    ],
  },
  {
    id: 'meow-dns-proxy-ns',
    title: 'proxy-server-nameserver 去掉代理标签（否则拒绝加载）',
    only: 'meow',
    patches: [
      {
        id: 'meow-proxy-ns-untagged',
        why: '同 meow 对 default-nameserver 的限制，proxy-server-nameserver 带 #DIRECT 同样致命（实证 #2）',
        marker: /const proxyServer(?:DNS|Dns) = \['114\.114\.114\.114',/,
        op: 'replace',
        anchor: [
          {
            anchor:
              "const proxyServerDNS = ['114.114.114.114#DIRECT', 'tls://223.5.5.5#DIRECT', 'https://doh.pub/dns-query#DIRECT'];",
            text: "const proxyServerDNS = ['114.114.114.114', 'tls://223.5.5.5', 'https://doh.pub/dns-query'];",
          },
          {
            anchor:
              "const proxyServerDns = ['114.114.114.114#DIRECT', 'tls://223.5.5.5#DIRECT', 'https://doh.pub/dns-query#DIRECT'];",
            text: "const proxyServerDns = ['114.114.114.114', 'tls://223.5.5.5', 'https://doh.pub/dns-query'];",
          },
        ],
      },
    ],
  },
  {
    id: 'meow-dns-proxy-tag',
    title: '加密 DNS 的出口标签改 ?proxy=（# 在 meow 里是 SNI）',
    only: 'meow',
    patches: [
      {
        id: 'meow-foreign-dns-proxy-tag',
        why: 'https://...#默认代理 会被 meow 当成 SNI，DNS 静默不走代理（实证 #3）；?proxy= 才是出口（实证 #4）',
        marker: /const foreign(?:DNS|Dns) = \[[^\]]*dns-query\?proxy=默认代理/,
        op: 'replace',
        anchor: [
          {
            // 2026-11-29 上游把 Cloudflare DoH 换成明文 IP；明文条目可以保留 #NAME，
            // 只转换真正会被 meow 误当成 SNI 的加密 DNS URL。
            anchor: "const foreignDNS = ['1.1.1.1#默认代理', 'https://dns.google/dns-query#默认代理'];",
            text: "const foreignDNS = ['1.1.1.1#默认代理', 'https://dns.google/dns-query?proxy=默认代理'];",
          },
          {
            // 2026-12-19 上游统一小驼峰命名：foreignDNS → foreignDns。
            anchor: "const foreignDns = ['1.1.1.1#默认代理', 'https://dns.google/dns-query#默认代理'];",
            text: "const foreignDns = ['1.1.1.1#默认代理', 'https://dns.google/dns-query?proxy=默认代理'];",
          },
          {
            // 兼容旧上游形态，便于回放历史提交/临时 ref。
            anchor:
              "const foreignDNS = ['https://cloudflare-dns.com/dns-query#默认代理', 'https://dns.google/dns-query#默认代理'];",
            text: "const foreignDNS = [\n  'https://cloudflare-dns.com/dns-query?proxy=默认代理',\n  'https://dns.google/dns-query?proxy=默认代理',\n];",
          },
          {
            anchor:
              "const foreignDns = ['https://cloudflare-dns.com/dns-query#默认代理', 'https://dns.google/dns-query#默认代理'];",
            text: "const foreignDns = [\n  'https://cloudflare-dns.com/dns-query?proxy=默认代理',\n  'https://dns.google/dns-query?proxy=默认代理',\n];",
          },
        ],
      },
      {
        id: 'meow-strip-dns-suffix',
        why: '订阅自带的私有 DNS 会经这个函数产出加密条目，仍拼 #DIRECT 会退化成 SNI',
        marker: /return prefix \+ '\?proxy=DIRECT';/,
        op: 'replace',
        anchor: "if (suffix.includes('direct') || suffix.includes('直连')) return prefix + '#DIRECT';",
        text: "  if (suffix.includes('direct') || suffix.includes('直连')) return prefix + '?proxy=DIRECT';",
      },
      {
        id: 'meow-strip-dns-proxy-param',
        why: 'meow 版 foreignDns 已带 ?proxy=，上游 stripDnsSuffix 只按 # 截断会漏剥，后续再拼 #组名 会产生双标签',
        marker: /const proxyIndex = raw\.indexOf\('\?proxy='\);/,
        op: 'replace',
        anchor: [
          {
            // 上游 2026-12-29（54caa60）把局部变量 str 改名为 value。
            anchor: [
              'function stripDnsSuffix(dns) {',
              '  const value = String(dns);',
              "  const hashIndex = value.indexOf('#');",
            ],
            text: [
              'function stripDnsSuffix(dns) {',
              '  const raw = String(dns);',
              "  const proxyIndex = raw.indexOf('?proxy=');",
              '  const value = proxyIndex === -1 ? raw : raw.slice(0, proxyIndex);',
              "  const hashIndex = value.indexOf('#');",
            ].join('\n'),
          },
          {
            anchor: [
              'function stripDnsSuffix(dns) {',
              '  const str = String(dns);',
              "  const hashIndex = str.indexOf('#');",
            ],
            text: [
              'function stripDnsSuffix(dns) {',
              '  const raw = String(dns);',
              "  const proxyIndex = raw.indexOf('?proxy=');",
              '  const str = proxyIndex === -1 ? raw : raw.slice(0, proxyIndex);',
              "  const hashIndex = str.indexOf('#');",
            ].join('\n'),
          },
        ],
      },
      {
        id: 'meow-ruleset-dns-policy-tag',
        why: '上游 b4311ed 新增分流组 nameserver-policy：DoH 拼 #组名 会被 meow 当 SNI，必须拼 ?proxy=组名',
        marker: /\? `\$\{dns\}\?proxy=\$\{(group|svc)\.name\}`/,
        op: 'replace',
        anchor: [
          {
            anchor: '      const groupDns = foreignDnsWithoutSuffix.map((dns) => `${dns}#${group.name}`);',
            text: [
              '      const groupDns = foreignDnsWithoutSuffix.map((dns) =>',
              '        /^https?:\\/\\//.test(dns) ? `${dns}?proxy=${group.name}` : `${dns}#${group.name}`,',
              '      );',
            ].join('\n'),
          },
          {
            anchor: '    const groupDns = foreignDnsWithoutSuffix.map((dns) => `${dns}#${svc.name}`);',
            text: [
              '      const groupDns = foreignDnsWithoutSuffix.map((dns) =>',
              '        /^https?:\\/\\//.test(dns) ? `${dns}?proxy=${svc.name}` : `${dns}#${svc.name}`,',
              '      );',
            ].join('\n'),
          },
        ],
      },
    ],
  },
  {
    id: 'meow-dns-no-system',
    title: 'nameserver-policy 不用 system（meow 启动即死）',
    only: 'meow',
    patches: [
      {
        id: 'meow-ns-policy-explicit',
        why: "meow 不认 'system' 且按 Class A 直接退出、不降级，且 -t 检不出来（实证 #5/#17）",
        marker: /'rule-set:private': \['223\.5\.5\.5', '119\.29\.29\.29'\],/,
        op: 'replace',
        anchor: [
          {
            // 2026-11-29 上游新增默认兜底 '*': 'system'，meow 同样不认。
            anchor: ["'*': 'system',", "'rule-set:private': 'system',"],
            text: [
              "      '*': ['223.5.5.5', '119.29.29.29'],",
              "      'rule-set:private': ['223.5.5.5', '119.29.29.29'],",
            ].join('\n'),
          },
          {
            // 兼容尚未引入 wildcard 兜底的上游/历史版本。
            anchor: "'rule-set:private': 'system',",
            text: "      'rule-set:private': ['223.5.5.5', '119.29.29.29'],",
          },
        ],
      },
    ],
  },
  {
    id: 'meow-quic-rule-removed',
    title: '删除 QUIC 屏蔽规则（内嵌 RULE-SET 不被支持）',
    only: 'meow',
    patches: [
      {
        id: 'meow-quic-rule-empty',
        why:
          'meow 不解析逻辑规则里的 RULE-SET，整条规则被丢弃（实证 #6）；SUB-RULE 也不接受 target（实证 #7），' +
          '无法等价改写。按项目决定直接删除，开关保留但对该版本无效',
        marker: /const blockForeignQuicRules = \[\];/,
        op: 'replace',
        anchor: [
          '// 屏蔽代理QUIC流量',
          'const blockForeignQuicRules = [',
          "  'AND,((NETWORK,UDP),(DST-PORT,443),(NOT,((OR,((RULE-SET,cn),(RULE-SET,cn_ip,no-resolve)))))),REJECT',",
          '];',
        ],
        text: [
          '// 屏蔽代理QUIC流量',
          '// meow 不解析逻辑规则内的 RULE-SET，这条规则会被内核整条丢弃，故 meow 版删除（见 Docs/MeowRS.md）',
          'const blockForeignQuicRules = [];',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-tun-keys',
    title: '删除 TUN 的不支持字段，并补 inet6-address',
    only: 'meow',
    patches: [
      {
        id: 'meow-tun-strip',
        why:
          'stack / auto-redirect / strict-route / auto-detect-interface / congestion-controller 在 meow 里全部被忽略（实证 #12），' +
          '留着只是噪音；注意这是能力差异，不是语法等价。' +
          '另外**必须补 inet6-address**（实证 #22）：dns 段带着 fake-ip-range6，meow 会返回 fake IPv6，' +
          '但没有 inet6-address 时它不建 IPv6 路由，双栈系统优先走 IPv6 就全部超时——' +
          '实测 curl -4 通、curl -6 与默认双栈全部 5 秒超时；补上后 IPv6 路由与流量全部正常',
        marker: /newConfig\['tun'\] = \{\n    enable: true,\n    'auto-route': true,\n    'inet6-address':/,
        op: 'replace',
        anchor: [
          "newConfig['tun'] = {",
          '  enable: true,',
          "  stack: 'mips',",
          "  'auto-route': true,",
          "  'strict-route': true,",
          "  'auto-redirect': true,",
          "  'auto-detect-interface': true,",
          "  'congestion-controller': 'bbr3',",
          "  'dns-hijack': ['any:53', 'tcp://any:53'],",
          '};',
        ],
        text: [
          "  newConfig['tun'] = {",
          '    enable: true,',
          "    'auto-route': true,",
          "    'inet6-address': ['fdfe:dcba:9876::1/126'],",
          "    'dns-hijack': ['any:53', 'tcp://any:53'],",
          '  };',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-keepalive-key',
    title: 'keep-alive-interval 改名 tcp-keepalive-interval',
    only: 'meow',
    patches: [
      {
        id: 'meow-keepalive-rename',
        why: 'meow 忽略旧键并提示改用 tcp-keepalive-interval（实证 #13），改名后才真正生效',
        marker: /newConfig\['tcp-keepalive-interval'\] = 60;/,
        op: 'replace',
        anchor: "newConfig['keep-alive-interval'] = 60;",
        text: "  newConfig['tcp-keepalive-interval'] = 60;",
      },
    ],
  },
  {
    id: 'meow-proxy-type-filter',
    title: '剔除 meow 不支持的协议类型与 trojan+ws 节点',
    only: 'meow',
    patches: [
      {
        id: 'meow-unsupported-types-const',
        why: '在脚本侧提前剔除，避免内核逐个丢节点刷日志、并让「组会不会变空」变得可预判',
        marker: /const meowUnsupportedProxyTypes = new Set\(\[/,
        op: 'insertBefore',
        // 上游 2026-12-29（5c7be15）重写了这段 JSDoc，锚点跟着上游新措辞走。
        anchor: [
          '/**',
          ' * 过滤并标准化节点：剔除缺少有效 name 及 direct/reject/rematch/dns 类型节点，按配置过滤低/高倍率节点与非地区信息节点，去重、修复 dialer-proxy 引用，空列表时抛错',
        ],
        text: [
          '// meow-rs 不支持的协议类型：脚本侧提前剔除（类型清单见 Docs/MeowRS适配方案.md 实证 #18）',
          'const meowUnsupportedProxyTypes = new Set([',
          ...UNSUPPORTED_PROXY_TYPES.map((t) => `  '${t}',`),
          ']);',
          '',
        ].join('\n'),
      },
      {
        id: 'meow-unsupported-types-apply',
        why: '接在现有过滤链上，保持 direct/reject/rematch 的既有语义不变',
        marker: /if \(meowUnsupportedProxyTypes\.has\(type\)\) continue;/,
        op: 'insertAfter',
        // 上游 2026-12-29（5c7be15）把 originalProxies.filter() 改写成 for...of 循环：
        // 剔除动作必须用 continue，用 return false 会直接结束整个 filterAndNormalizeProxies，
        // 把全部订阅节点一起丢掉。
        anchor: [
          "    const type = String(proxy.type ?? '').toLowerCase();",
          "    if (type === 'direct' || type === 'reject' || type === 'rematch' || type === 'dns') continue;",
        ],
        text: [
          '    if (meowUnsupportedProxyTypes.has(type)) continue;',
          '    // meow 的 trojan 适配器只有 TLS+TCP：带 ws 的 trojan 下发后必然连不上（实证 #19）',
          "    if (type === 'trojan' && String(proxy.network ?? '').toLowerCase() === 'ws') continue;",
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-proxy-field-sanitize',
    title: 'hysteria2 去掉 ech-opts、auth 补成 password',
    only: 'meow',
    patches: [
      {
        id: 'meow-hysteria2-no-ech',
        why:
          "meow 的 hysteria2 不支持 'ech-opts'，命中即整条节点丢弃（实证 #11）；" +
          '删字段比丢节点划算，其它协议的 ECH 仍然保留。' +
          '另有 `auth`：部分机场（如本次实测的订阅）用 mihomo 的 `auth` 别名传 hysteria2 密码，' +
          'meow 的 parse_hysteria2 只读 `password`，结果 22 个节点全部 missing password 被丢弃（实证 #27），' +
          '这里把 `auth` 映射成 `password` 再删掉 `auth`',
        marker: /delete proxy\['auth'\];/,
        op: 'insertAfter',
        anchor:
          'const filteredProxies = normalizedProxies.map((proxy) => fixDialerProxy(proxy, renameMap, normalizedProxyNames));',
        text: [
          '',
          '  // meow 的 hysteria2 不支持 ECH：去掉该字段，避免整条节点被内核丢弃；',
          '  // 同时把 mihomo 的 `auth` 别名补成 `password`（meow 只读 password，见实证 #27）',
          '  for (const proxy of filteredProxies) {',
          "    if (String(proxy.type ?? '').toLowerCase() !== 'hysteria2') continue;",
          "    delete proxy['ech-opts'];",
          "    if (proxy['password'] == null && proxy['auth'] != null) {",
          "      proxy['password'] = proxy['auth'];",
          '    }',
          "    delete proxy['auth'];",
          '  }',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-ws-no-early-data',
    title: 'ws 节点关闭 max-early-data（否则整条连接握手失败）',
    only: 'meow',
    patches: [
      {
        id: 'meow-ws-early-data-off',
        why:
          'meow 的 ws 传输把 early data 写进 `Sec-WebSocket-Protocol`（照抄 mihomo 的约定），' +
          '随后又用 tokio-tungstenite 做 RFC 6455 握手校验：请求里带该头即被视为「请求子协议」，' +
          '服务器不回就报 `SubProtocol error: Server sent no subprotocol`（实证 #12，6 节点 12 次全挂）。' +
          '置 0 后不再写该头，代价是每连接多 1 个 RTT',
        marker: /wsOpts\['max-early-data'\] = 0;/,
        op: 'insertAfter',
        anchor:
          'const filteredProxies = normalizedProxies.map((proxy) => fixDialerProxy(proxy, renameMap, normalizedProxyNames));',
        text: [
          '',
          '  // meow 的 ws 握手会把 early data 当子协议校验：关掉，否则服务器不回该头即失败',
          '  for (const proxy of filteredProxies) {',
          "    const wsOpts = proxy['ws-opts'];",
          "    if (wsOpts && Object.prototype.hasOwnProperty.call(wsOpts, 'max-early-data')) {",
          "      wsOpts['max-early-data'] = 0;",
          '    }',
          '  }',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-group-reference-guard',
    title: '产物收口：空组补 REJECT、剔除悬空成员引用',
    only: 'meow',
    patches: [
      {
        id: 'meow-prune-groups-fn',
        why:
          'meow 会丢弃空策略组，且对「引用不存在的组」只告警并跳过（实证 #16）——两者都是静默失效，' +
          '必须在产物上先自洽。补 REJECT 与配置本身的 empty-fallback 语义一致',
        marker: /function pruneUnavailableGroups\(config\) \{/,
        op: 'insertBefore',
        anchor: '// --- 主入口 ---',
        text: [
          '/**',
          ' * meow 版兜底：保证策略组之间、组与节点之间的引用全部有效。',
          ' * 空组补 REJECT（与 empty-fallback: REJECT 同义），悬空成员名直接剔除。',
          ' */',
          'function pruneUnavailableGroups(config) {',
          "  const groups = config['proxy-groups'] || [];",
          '  const available = new Set([',
          '    ...groups.map((g) => g.name),',
          '    ...(config.proxies || []).map((p) => p.name),',
          "    'DIRECT',",
          "    'REJECT',",
          "    'REJECT-DROP',",
          "    'PASS',",
          "    'GLOBAL',",
          "    'COMPATIBLE',",
          '  ]);',
          '',
          '  for (const group of groups) {',
          '    if (!Array.isArray(group.proxies)) continue;',
          '    group.proxies = group.proxies.filter((name) => available.has(name));',
          "    if (group.proxies.length === 0) group.proxies = ['REJECT'];",
          '  }',
          '}',
          '',
        ].join('\n'),
      },
      {
        id: 'meow-prune-groups-call',
        why: '在 main 返回前执行，确保产出即自洽',
        marker: /pruneUnavailableGroups\(newConfig\);/,
        op: 'replace',
        anchor: 'return newConfig;',
        text: ['  pruneUnavailableGroups(newConfig);', '  return newConfig;'].join('\n'),
      },
    ],
  },
  {
    id: 'meow-select-group-no-url',
    title: 'select 组去掉 url（meow 不读，每轮重建刷 33 条告警）',
    only: 'meow',
    patches: [
      {
        id: 'meow-select-url-strip',
        why:
          'meow 的策略组解析对 select 组不看 `url`，每次重建都会刷 ' +
          "`select: 'url' is not used by select groups and will be ignored`（实证 #13：整份产物 99 条告警里它占绝大多数）；" +
          '该字段来自脚本共用模板 groupBaseOption，只在 meow 产物里摘掉，mihomo 版保持原样',
        marker: /group\.type === 'select'\) delete group\.url;/,
        op: 'insertAfter',
        anchor: 'pruneUnavailableGroups(newConfig);',
        text: [
          '',
          '  // meow 的 select 组不读 url：摘掉，避免每轮重建刷告警',
          "  for (const group of newConfig['proxy-groups'] ?? []) {",
          "    if (group.type === 'select') delete group.url;",
          '  }',
        ].join('\n'),
      },
    ],
  },
  {
    id: 'meow-unsupported-fields-strip',
    title: '删掉 meow 静默忽略的字段（减少告警噪音）',
    only: 'meow',
    patches: [
      {
        id: 'meow-node-legacy-fields',
        why:
          'VLESS 的 alterId / cipher 是 mihomo 遗留字段，meow 的 VLESS 键表里没有（实证 #20），' +
          '保留只会让每个节点刷一条 unknown keys 告警；两者对 meow 都无意义',
        marker: /delete proxy\['alterId'\];/,
        op: 'insertAfter',
        anchor:
          'const filteredProxies = normalizedProxies.map((proxy) => fixDialerProxy(proxy, renameMap, normalizedProxyNames));',
        text: [
          '',
          '  // meow 的 VLESS 不认 alterId / cipher：删掉，少一份告警噪音',
          '  for (const proxy of filteredProxies) {',
          "    if (String(proxy.type ?? '').toLowerCase() !== 'vless') continue;",
          "    delete proxy['alterId'];",
          "    delete proxy['cipher'];",
          '  }',
        ].join('\n'),
      },
      {
        id: 'meow-group-tuning-fields',
        why:
          '策略组的 timeout / max-failed-times / empty-fallback / default-selected 在 meow 里都不被读取' +
          '（实证 #20：timeout 归入 unsupported、其余进入 unknown keys），每个组都刷数条告警；' +
          '空组兜底已由 pruneUnavailableGroups 在产物上落实，删字段不改变行为',
        marker: /delete group\['empty-fallback'\];/,
        op: 'insertAfter',
        anchor: 'pruneUnavailableGroups(newConfig);',
        text: [
          '',
          '  // meow 不读这些组级调参：删掉（空组兜底已在 pruneUnavailableGroups 里做过）',
          "  for (const group of newConfig['proxy-groups'] ?? []) {",
          "    delete group['timeout'];",
          "    delete group['max-failed-times'];",
          "    delete group['empty-fallback'];",
          "    delete group['default-selected'];",
          '  }',
        ].join('\n'),
      },
      {
        id: 'meow-dns-unsupported-keys',
        why:
          'dns 的 cache-algorithm / ipv6 在 meow 里不被识别（实证 #20）。ipv6 的开关由顶层 ipv6 决定，' +
          'cache-algorithm 只影响缓存实现，删掉后内核用默认值，行为与「照写但被忽略」等价',
        marker: /delete newConfig\['dns'\]\['cache-algorithm'\];/,
        op: 'insertAfter',
        anchor: "newConfig['dns'] = dns;",
        text: [
          '',
          '  // meow 不认 dns.cache-algorithm / dns.ipv6（顶层 ipv6 才是开关）',
          "  delete newConfig['dns']['cache-algorithm'];",
          "  delete newConfig['dns']['ipv6'];",
        ].join('\n'),
      },
      {
        id: 'meow-tun-dns-hijack',
        why:
          'meow 只劫持 UDP/53，dns-hijack 里的 tcp://any:53 会被忽略并告警（实证 #20）；' +
          '摘掉这一项，保留 any:53，实际劫持行为不变',
        marker: /'dns-hijack': \['any:53'\],/,
        op: 'replace',
        anchor: "'dns-hijack': ['any:53', 'tcp://any:53'],",
        // substring 锚点只换片段、保留原缩进；这里用的是整行锚点，缩进必须写进 text
        text: "    'dns-hijack': ['any:53'],",
      },
      {
        id: 'meow-dns-strip-proxy-server-policy',
        why:
          'proxy-server-nameserver-policy 是上游 2026-11 新增的「节点域名走哪个 DNS」路由表（mihomo 运行时用），' +
          'meow 0.30 会把它当作 nameserver-policy 解析：条目里的加密 DNS 若无法在启动时静态解析出地址，' +
          "就被判 Class A 致命错误（实测：'+.example.com' → https://other-dns.com 无解析 → 整份配置退出）。" +
          'meow 用不到这张表做节点域名解析，直接删掉最安全',
        marker: /delete newConfig\['dns'\]\['proxy-server-nameserver-policy'\];/,
        op: 'insertAfter',
        anchor: "  newConfig['dns'] = dns;",
        text: [
          '',
          '  // meow 0.30 把 proxy-server-nameserver-policy 当 nameserver-policy 解析，DoH 解析不到地址即 Class A 致命；',
          '  // 这张表只对 mihomo 有意义，meow 版直接删除（见 Docs/MeowRS.md）',
          "  delete newConfig['dns']['proxy-server-nameserver-policy'];",
        ].join('\n'),
      },
    ],
  },
];

module.exports = { MEOW_FEATURES, UNSUPPORTED_PROXY_TYPES };
