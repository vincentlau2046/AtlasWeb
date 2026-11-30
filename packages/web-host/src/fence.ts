/**
 * Loopback Host/Origin fence (S0 agreement §2 / 格 H).
 *
 * Only loopback Host values are ever allowed; a present Origin must match
 * the loopback request Host exactly (cross-origin browsers are rejected).
 * Absent Origin is permitted for same-host non-browser clients on loopback.
 * Fail-closed: missing Host, non-loopback Host, or any mismatch → false.
 */

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

function isLoopbackHost(host: string): boolean {
  // 去端口：IPv6 [::1]:port / 127.0.0.1:port / localhost:port
  const bare = host.startsWith('[') ? (host.match(/^\[[^\]]+\]/)?.[0] ?? '') : host.split(':')[0] ?? ''
  if (!bare) return false
  return LOOPBACK_HOSTS.has(bare.toLowerCase()) || LOOPBACK_HOSTS.has(bare.toLowerCase().replace(/^\[|\]$/g, '') && `[${bare.toLowerCase().replace(/^\[|\]$/g, '')}]`) || bare.toLowerCase() === 'localhost' || bare.toLowerCase() === '127.0.0.1'
}

export interface FenceRequestHead {
  host: string | undefined
  origin: string | undefined
}

// Host 头归一形（W-USE-1 格 4）：去端口（IPv6 括号感知，复用 ：14 形）+
// 去括号 + 小写——[x] 与 x 双形归一；无括号裸 IPv6 含端口歧义，取首段
// = fail-closed。仅用于 Host 头/Origin authority 形（可能携端口）。
function bareForm(host: string): string {
  const bare = host.startsWith('[') ? (host.match(/^\[[^\]]+\]/)?.[0] ?? '') : host.split(':')[0] ?? ''
  return bare.replace(/^\[|\]$/g, '').toLowerCase()
}

// 字面量归一形（格 4）：args.host 为裸 IP/localhost 字面量（无端口）——
// 只去括号 + 小写，不走 :14 去端口形（split(':') 会剁碎 IPv6 字面量）。
function literalBareForm(literal: string): string {
  return literal.replace(/^\[|\]$/g, '').toLowerCase()
}

// 允许集判定（格 4）：loopback 族恒在集；extraBare（args.host 归一形）显式
// 配置才扩（undefined = 既有 fence 逐字零变）。
function isAllowedHost(host: string, extraBare: string | undefined): boolean {
  if (isLoopbackHost(host)) return true
  if (extraBare === undefined) return false
  return bareForm(host) === extraBare
}

export function isLoopbackRequest(head: FenceRequestHead, allowedExtraHost?: string): boolean {
  if (!head.host) return false
  const extraBare = allowedExtraHost === undefined ? undefined : literalBareForm(allowedExtraHost)
  // ①段：Host 头（host:port）去端口 bare 比较（:14 归一形）↔ 允许集。
  if (!isAllowedHost(head.host, extraBare)) return false
  if (head.origin === undefined) return true
  // ②段：Origin 形如 scheme://authority；必须与请求 Host 全形（authority
  // 含 port）精确一致（:34 既有形零变），且 authority 本身在允许集。
  let originAuthority: string
  try {
    originAuthority = new URL(head.origin).host
  } catch {
    return false
  }
  return originAuthority === head.host && isAllowedHost(originAuthority, extraBare)
}
