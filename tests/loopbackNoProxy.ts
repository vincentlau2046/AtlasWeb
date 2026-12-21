// loopback 直连 fetch 测试的禁代理卸载（F4 rider 2026-12-21，W5-b 判定单 §3
// 勘正条实证 + review 回票第二处）。Bun fetch 遵从 ambient 代理（http_proxy
// 等），而 no_proxy 豁免表通常只列 127.0.0.1 不含 127.0.0.2（loopback 族）→
// 对 extraAuthority（127.0.0.2）的直连 fetch 腿经代理收 502 假红——环境翻转
// 因子，不该在 gate 恒红集。调用方 = 对 loopback authority 直连 fetch 的测试
// 文件头部；进程级 delete：spawn 子进程继承 + 本进程 fetch 双面同收（服务端
// seam/gate 测试零出网需求，卸载零副作用）。
const PROXY_KEYS = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'] as const

export function scrubProxyEnv(): void {
  for (const k of PROXY_KEYS) delete process.env[k]
}
