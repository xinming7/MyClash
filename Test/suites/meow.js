'use strict';

const { withOptions } = require('../lib/options');

/**
 * meow 版脚本的方言断言。
 *
 * 这些用例锁的是「meow 能吃什么」，不是「mihomo 该是什么」：每条都对应一次实测到的
 * 内核行为（见 Docs/MeowRS适配方案.md 的实证表），所以改这里之前先跑一遍真内核确认。
 *
 * 与 suites/fork.js 分开的理由：fork.js 跑的是 mihomo 两版脚本（含上游语义），
 * 本文件只跑 meow 生成物；混在一起会让 `isFull` 之类的分支判断失控。
 */
function runMeowTests(h, api, ctx = {}) {
  const { fx, scriptFile } = ctx;

  const tags = (list) => (list || []).map((d) => String(d));
  const hasTag = (list) => tags(list).some((d) => /[#?]/.test(d));

  h.section('meow 版 · DNS 方言');

  const build = (extra) =>
    withOptions(api, { VG: true }, () => api.main({ ...fx.typicalSubscription(), ...(extra || {}) }));

  const base = build();

  h.test('default-nameserver 不带任何代理标签（否则内核拒绝加载）', () => {
    h.assert(!hasTag(base.dns['default-nameserver']), `实际：${JSON.stringify(base.dns['default-nameserver'])}`);
  });

  h.test('proxy-server-nameserver 不带任何代理标签', () => {
    h.assert(
      !hasTag(base.dns['proxy-server-nameserver']),
      `实际：${JSON.stringify(base.dns['proxy-server-nameserver'])}`,
    );
  });

  h.test('加密 nameserver 的出口标签用 ?proxy=，不用 #（# 会被当 SNI）', () => {
    for (const ns of tags(base.dns.nameserver)) {
      if (!/^https?:\/\//.test(ns)) continue;
      h.assert(!ns.includes('#'), `仍在使用 #：${ns}`);
    }
  });

  h.test('nameserver-policy 不使用 system（meow 启动即死）', () => {
    for (const [key, value] of Object.entries(base.dns['nameserver-policy'] || {})) {
      const list = Array.isArray(value) ? value : [value];
      h.assert(!list.some((v) => String(v).trim() === 'system'), `nameserver-policy['${key}'] 仍是 system`);
    }
  });

  h.test('nameserver-policy 分流组策略的加密 DNS 用 ?proxy=组名，不与 # 混用（上游 b4311ed）', () => {
    const policy = base.dns['nameserver-policy'] || {};
    const groupNames = new Set((base['proxy-groups'] || []).map((g) => g.name));
    const ruleSetKeys = Object.keys(policy).filter(
      (k) => k.startsWith('rule-set:') && !['rule-set:private', 'rule-set:cn'].includes(k),
    );
    h.assert(ruleSetKeys.length > 0, '未生成分流组 nameserver-policy（上游 b4311ed 起默认生成）');
    for (const key of ruleSetKeys) {
      const entries = tags(policy[key]);
      for (const entry of entries) {
        if (!/^https?:\/\//.test(entry)) continue;
        h.assert(!entry.includes('#'), `加密 DNS 仍带 #：${entry}`);
        const m = /^https:\/\/dns\.google\/dns-query\?proxy=(.+)$/.exec(entry);
        h.assert(m && groupNames.has(m[1]), `出口标签不是有效策略组：${entry}`);
      }
    }
  });

  h.test(
    'proxy-server-nameserver-policy 被生成期删除（meow 会按 nameserver-policy 解析，DoH 解析不到即 Class A 致命）',
    () => {
      // 上游 2026-11 新增的节点域名路由表：夹具里的 +.example.com → other-dns.com 在 meow 0.30 启动时
      // 解析不到地址，被判 Class A 直接退出。meow 版在生成期删除该键（meow-dns-strip-proxy-server-policy）。
      h.assert(!('proxy-server-nameserver-policy' in base.dns), '仍残留 proxy-server-nameserver-policy');
    },
  );

  h.section('meow 版 · 顶层与策略组方言');

  h.test('上游移除负载均衡组后不再生成 load-balance', () => {
    const cfg = withOptions(api, { VG: true, 负载均衡: true }, () => api.main(fx.typicalSubscription()));
    const lb = (cfg['proxy-groups'] || []).filter((g) => g.type === 'load-balance');
    h.assert(lb.length === 0, '负载均衡已由上游移除，不应再生成 load-balance 组');
  });

  h.test('TUN 不含 meow 不支持的字段', () => {
    for (const key of ['stack', 'auto-redirect', 'strict-route', 'auto-detect-interface', 'congestion-controller']) {
      h.assert(!(key in base.tun), `tun.${key} 仍存在`);
    }
    h.assert(base.tun.enable === true, 'tun.enable 应保留');
  });

  h.test('TUN 带 inet6-address（否则 fake-ip-range6 的 AAAA 没有路由，双栈全部超时）', () => {
    // 实证 #22：dns 段带 fake-ip-range6，meow 会返回 fake IPv6；没有 inet6-address 时
    // 它不建 IPv6 路由，系统优先 IPv6 就全挂（curl -4 通、curl -6 与默认双栈 5s 超时）。
    h.assert('inet6-address' in base.tun, 'tun.inet6-address 缺失');
    // 必须是数组：mihomo 的类型是 []netip.Prefix，字符串会直接判配置非法
    const v6 = base.tun['inet6-address'];
    h.assert(Array.isArray(v6), `必须是数组（mihomo 要求 []netip.Prefix）：${JSON.stringify(v6)}`);
    h.assert(v6.length > 0, '数组不能为空');
    h.assert(/^[0-9a-f:]+\/\d+$/i.test(String(v6[0])), `格式异常：${v6[0]}`);
    // 只有 DNS 真的下发 fake-ip-range6 时这个补丁才有意义；两者必须同时存在
    h.assert('fake-ip-range6' in (base.dns || {}), 'dns.fake-ip-range6 应存在（与 inet6-address 配套）');
  });

  h.test('keep-alive-interval 已改名为 tcp-keepalive-interval', () => {
    h.assert(!('keep-alive-interval' in base), '旧键仍存在');
    h.assert('tcp-keepalive-interval' in base, '新键缺失');
  });

  h.test('逻辑规则不再内嵌 RULE-SET（QUIC 屏蔽规则已删除）', () => {
    const nested = (base.rules || []).filter((r) => /^(AND|OR|NOT),/.test(r) && r.includes('RULE-SET,'));
    h.assert(nested.length === 0, `仍有 ${nested.length} 条`);
  });

  h.section('meow 版 · trojan+ws 与静默忽略字段');

  // meow v0.30.0 的 TROJAN_NODE_KEYS 不含 network/ws-opts（源码 validation.rs），
  // 带 ws 的 trojan 会被当成纯 TLS trojan 连接，实测 73/73 全失败、mihomo 侧同节点 59/73 正常。
  const withTrojanWs = build({
    proxies: [
      ...fx.typicalSubscription().proxies,
      {
        name: '🇺🇸 美国-TROJAN-WS-01',
        type: 'trojan',
        server: 'tw.example.com',
        port: 443,
        password: 'x',
        sni: 'tw.example.com',
        network: 'ws',
        'ws-opts': { path: '/answer', headers: { Host: 'tw.example.com' } },
      },
      {
        name: '🇺🇸 美国-TROJAN-TCP-01',
        type: 'trojan',
        server: 'tt.example.com',
        port: 443,
        password: 'x',
        sni: 'tt.example.com',
      },
    ],
  });

  h.test('trojan+ws 节点在脚本侧被剔除（meow 的 trojan 只有 TLS+TCP）', () => {
    const left = (withTrojanWs.proxies || []).filter((p) => p.type === 'trojan' && p.network === 'ws');
    h.assert(left.length === 0, `仍有 ${left.length} 个 trojan+ws 节点`);
    h.assert(!(withTrojanWs.proxies || []).some((p) => p.name === '🇺🇸 美国-TROJAN-WS-01'), 'WS 节点未被剔除');
  });

  h.test('纯 TCP 的 trojan 节点不受影响', () => {
    const tcp = (withTrojanWs.proxies || []).find((p) => p.name === '🇺🇸 美国-TROJAN-TCP-01');
    h.assert(tcp, 'trojan+TCP 节点不应被误删');
  });

  h.test('剔除 trojan+ws 后仍无空策略组、引用仍完整', () => {
    const groups = withTrojanWs['proxy-groups'] || [];
    const empty = groups.filter((g) => (g.proxies || []).length === 0).map((g) => g.name);
    h.assert(empty.length === 0, `空组：${empty.join(', ')}`);
    const known = new Set([
      ...groups.map((g) => g.name),
      ...(withTrojanWs.proxies || []).map((p) => p.name),
      'DIRECT',
      'REJECT',
      'REJECT-DROP',
      'PASS',
      'GLOBAL',
      'COMPATIBLE',
    ]);
    for (const g of groups) {
      for (const m of g.proxies || []) h.assert(known.has(m), `组 ${g.name} 引用了不存在的 ${m}`);
    }
  });

  h.test('VLESS 的 alterId / cipher 被删除（meow 键表里没有这两个）', () => {
    const vless = (base.proxies || []).filter((p) => String(p.type).toLowerCase() === 'vless');
    const bad = vless.filter((p) => 'alterId' in p || 'cipher' in p);
    h.assert(bad.length === 0, `仍有 ${bad.length} 个 VLESS 节点带遗留字段`);
  });

  h.test('策略组不残留 timeout / max-failed-times / empty-fallback / default-selected', () => {
    const keys = ['timeout', 'max-failed-times', 'empty-fallback', 'default-selected'];
    const bad = [];
    for (const g of base['proxy-groups'] || []) {
      for (const k of keys) if (k in g) bad.push(`${g.name}.${k}`);
    }
    h.assert(bad.length === 0, `残留：${bad.slice(0, 6).join(', ')}`);
  });

  h.test('dns 不含 cache-algorithm / ipv6（meow 只认顶层 ipv6）', () => {
    h.assert(!('cache-algorithm' in base.dns), 'dns.cache-algorithm 仍存在');
    h.assert(!('ipv6' in base.dns), 'dns.ipv6 仍存在');
    h.assertEqual(base.ipv6, true, '顶层 ipv6 应保留');
  });

  h.test('tun.dns-hijack 只保留 any:53（meow 只劫持 UDP/53）', () => {
    h.assertDeep(base.tun['dns-hijack'], ['any:53'], 'dns-hijack 未收窄');
  });

  h.section('meow 版 · 节点过滤与引用完整性');

  // 夹具追加 meow 不支持的协议类型：openvpn（实测整类不支持）
  const withUnsupported = build({
    proxies: [
      ...fx.typicalSubscription().proxies,
      { name: '🏠 HK-家宽-01', type: 'openvpn', server: 'o.example.com', port: 1194 },
      { name: '🇯🇵 日本 家宽 02', type: 'openvpn', server: 'o2.example.com', port: 1194 },
    ],
  });

  h.test('openvpn 节点在脚本侧被剔除', () => {
    const left = (withUnsupported.proxies || []).filter((p) => String(p.type).toLowerCase() === 'openvpn');
    h.assert(left.length === 0, `仍有 ${left.length} 个 openvpn 节点`);
  });

  h.test('剔除后不产生空策略组', () => {
    const empty = (withUnsupported['proxy-groups'] || []).filter((g) => (g.proxies || []).length === 0);
    h.assert(empty.length === 0, `空组：${empty.map((g) => g.name).join(', ')}`);
  });

  h.test('所有策略组与规则的引用都指向存在的对象', () => {
    const groups = withUnsupported['proxy-groups'] || [];
    const known = new Set([
      ...groups.map((g) => g.name),
      ...(withUnsupported.proxies || []).map((p) => p.name),
      'DIRECT',
      'REJECT',
      'REJECT-DROP',
      'PASS',
      'GLOBAL',
      'COMPATIBLE',
    ]);
    for (const g of groups) {
      for (const m of g.proxies || []) h.assert(known.has(m), `组 ${g.name} 引用了不存在的 ${m}`);
    }
    for (const r of withUnsupported.rules || []) {
      const core = String(r)
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s !== 'no-resolve' && s !== 'src');
      const target = core[0] === 'MATCH' ? core[1] : /^(AND|OR|NOT)$/.test(core[0]) ? core[core.length - 1] : core[2];
      h.assert(known.has(target), `规则指向不存在的策略 ${target}：${r}`);
    }
  });

  // hysteria2 + ech-opts：meow 会整条丢弃，脚本侧删字段保住节点
  const withEch = build({
    proxies: [
      ...fx.typicalSubscription().proxies,
      {
        name: '🇯🇵 日本-HY2-01',
        type: 'hysteria2',
        server: 'h.example.com',
        port: 443,
        password: 'x',
        up: '30 Mbps',
        down: '100 Mbps',
        'ech-opts': { enable: true, 'query-server-name': 'cloudflare-ech.com' },
      },
    ],
  });

  h.test('hysteria2 的 ech-opts 被删除，节点本身保留', () => {
    const hy = (withEch.proxies || []).find((p) => p.name === '🇯🇵 日本-HY2-01');
    h.assert(hy, '节点不应被丢弃');
    h.assert(!('ech-opts' in hy), 'ech-opts 仍存在');
  });

  // 实证 #27：订阅里用 mihomo 的 `auth` 别名传 hysteria2 密码，
  // meow 的 parse_hysteria2 只读 `password`，否则整条节点 missing password 被丢。
  const withAuth = build({
    proxies: [
      ...fx.typicalSubscription().proxies,
      {
        name: '🇯🇵 日本-HY2-AUTH',
        type: 'hysteria2',
        server: 'h2a.example.com',
        port: 443,
        auth: 'auth-secret-uuid',
        'up-speed': '500',
        'down-speed': '500',
        'ech-opts': { enable: true, 'query-server-name': 'cloudflare-ech.com' },
      },
      {
        name: '🇯🇵 日本-HY2-BOTH',
        type: 'hysteria2',
        server: 'h2b.example.com',
        port: 443,
        password: 'real-password',
        auth: 'should-not-win',
      },
    ],
  });

  h.test('hysteria2 的 auth 被映射成 password 并删除 auth（否则节点被丢弃）', () => {
    const hy = (withAuth.proxies || []).find((p) => p.name === '🇯🇵 日本-HY2-AUTH');
    h.assert(hy, '带 auth 的节点不应被丢弃');
    h.assertEqual(hy.password, 'auth-secret-uuid', 'auth 未映射为 password');
    h.assert(!('auth' in hy), 'auth 应已删除');
  });

  h.test('已有 password 时不会被 auth 覆盖', () => {
    const hy = (withAuth.proxies || []).find((p) => p.name === '🇯🇵 日本-HY2-BOTH');
    h.assert(hy, '节点不应被丢弃');
    h.assertEqual(hy.password, 'real-password', 'password 不应被 auth 覆盖');
    h.assert(!('auth' in hy), 'auth 应已删除');
  });

  h.test('auth 映射后节点数与策略组引用仍完整', () => {
    const groups = withAuth['proxy-groups'] || [];
    const empty = groups.filter((g) => (g.proxies || []).length === 0).map((g) => g.name);
    h.assert(empty.length === 0, `空组：${empty.join(', ')}`);
    const known = new Set([
      ...groups.map((g) => g.name),
      ...(withAuth.proxies || []).map((p) => p.name),
      'DIRECT',
      'REJECT',
      'REJECT-DROP',
      'PASS',
      'GLOBAL',
      'COMPATIBLE',
    ]);
    for (const g of groups) {
      for (const m of g.proxies || []) h.assert(known.has(m), `组 ${g.name} 引用了不存在的 ${m}`);
    }
  });

  // ws + max-early-data：meow 会把它当子协议校验，服务器不回就整条连接失败
  const withWsEarly = build({
    proxies: [
      ...fx.typicalSubscription().proxies,
      {
        name: '🇯🇵 日本-WS-01',
        type: 'vless',
        server: 'w.example.com',
        port: 443,
        uuid: 'b831381d-6324-4d53-ad4f-8cda48b30811',
        tls: true,
        network: 'ws',
        'ws-opts': {
          path: '/',
          headers: { Host: 'w.example.com' },
          'early-data-header-name': 'Sec-WebSocket-Protocol',
          'max-early-data': 2048,
        },
      },
      {
        name: '🇯🇵 日本-WS-02',
        type: 'vless',
        server: 'w2.example.com',
        port: 443,
        uuid: 'b831381d-6324-4d53-ad4f-8cda48b30811',
        tls: true,
        network: 'ws',
        'ws-opts': { path: '/', headers: { Host: 'w2.example.com' } },
      },
    ],
  });

  h.test('ws 节点的 max-early-data 被置 0，header 名保留', () => {
    const ws = (withWsEarly.proxies || []).find((p) => p.name === '🇯🇵 日本-WS-01');
    h.assert(ws, '节点不应被丢弃');
    h.assertEqual(ws['ws-opts']['max-early-data'], 0, 'max-early-data 未归零');
    h.assertEqual(ws['ws-opts']['early-data-header-name'], 'Sec-WebSocket-Protocol', 'header 名应保留，便于回退');
  });

  h.test('未声明 max-early-data 的 ws 节点不会被塞进该字段', () => {
    const ws = (withWsEarly.proxies || []).find((p) => p.name === '🇯🇵 日本-WS-02');
    h.assert(ws, '节点不应被丢弃');
    h.assert(!('max-early-data' in ws['ws-opts']), '不应凭空添加 max-early-data');
  });

  h.test('select 组不带 url（meow 每轮重建都会为它刷告警）', () => {
    const sels = (base['proxy-groups'] || []).filter((g) => g.type === 'select');
    h.assert(sels.length > 0, '产物里应有 select 组');
    const bad = sels.filter((g) => 'url' in g).map((g) => g.name);
    h.assert(bad.length === 0, `仍有 select 组带 url：${bad.slice(0, 5).join(', ')}`);
  });

  h.test('非 select 组的 url 不被误删', () => {
    const others = (base['proxy-groups'] || []).filter((g) => g.type !== 'select');
    const missing = others.filter((g) => !('url' in g)).map((g) => g.name);
    h.assert(missing.length === 0, `这些组丢了 url：${missing.slice(0, 5).join(', ')}`);
  });

  h.test('追加不支持的节点不会改变产物节点数（说明它们在脚本侧被剔除而非下发给内核）', () => {
    h.assertEqual(
      (withUnsupported.proxies || []).length,
      (base.proxies || []).length,
      '追加 2 个 openvpn 后节点数应保持不变',
    );
    h.assert(scriptFile && scriptFile.includes('meow'), '本用例只对 meow 版有意义');
  });
}

module.exports = { runMeowTests };
