import { describe, expect, test } from 'bun:test'

// G2 安全腿判据（总约 §4 / 工单 §6 格 H）：
// 1. launch token → 签名 cookie 往返；篡改/过期/错 key 一律拒；
// 2. token 单次兑换（ redeemed token 不再发 cookie）；
// 3. fence 仅放行 loopback Host/Origin，其余 fail-closed；
// 4. 常数时间比较路径（实现在 sign/verify 内部，测试以行为面覆盖）。
describe('launch token / signed cookie auth', () => {
  test('roundtrip: valid token redeems a verifiable session cookie', async () => {
    const { createLaunchAuth } = await import('../src/auth')
    const auth = createLaunchAuth({ secret: 'test-secret-32-bytes-long!!!!!!' })
    const token = auth.issueLaunchToken()
    const cookie = auth.redeemLaunchToken(token)
    expect(cookie).toBeTruthy()
    expect(auth.verifySessionCookie(cookie!)).toBe(true)
  })

  test('rejects: tampered cookie, wrong key, garbage', async () => {
    const { createLaunchAuth } = await import('../src/auth')
    const auth = createLaunchAuth({ secret: 'test-secret-32-bytes-long!!!!!!' })
    const token = auth.issueLaunchToken()
    const cookie = auth.redeemLaunchToken(token)!
    const forged = cookie.slice(0, -4) + 'beef'
    expect(auth.verifySessionCookie(forged)).toBe(false)
    expect(auth.verifySessionCookie('not-a-cookie')).toBe(false)
    expect(auth.verifySessionCookie('')).toBe(false)
    const other = createLaunchAuth({ secret: 'another-secret-32-bytes-long!!!!!' })
    const otherCookie = other.redeemLaunchToken(other.issueLaunchToken())!
    expect(auth.verifySessionCookie(otherCookie)).toBe(false)
  })

  test('launch token redeems exactly once', async () => {
    const { createLaunchAuth } = await import('../src/auth')
    const auth = createLaunchAuth({ secret: 'test-secret-32-bytes-long!!!!!!' })
    const token = auth.issueLaunchToken()
    expect(auth.redeemLaunchToken(token)).toBeTruthy()
    expect(auth.redeemLaunchToken(token)).toBe(null)
    expect(auth.redeemLaunchToken('bogus-token')).toBe(null)
  })

  test('session cookie expires per ttl', async () => {
    const { createLaunchAuth } = await import('../src/auth')
    const auth = createLaunchAuth({ secret: 'test-secret-32-bytes-long!!!!!!', sessionTtlMs: -1 })
    const cookie = auth.redeemLaunchToken(auth.issueLaunchToken())!
    // ttl<0 → 已过期
    expect(auth.verifySessionCookie(cookie)).toBe(false)
  })
})

describe('loopback Host/Origin fence', () => {
  test('allows loopback Host and same-origin/absent Origin; rejects others', async () => {
    const { isLoopbackRequest } = await import('../src/fence')
    // 允许：127.0.0.1 / localhost / [::1]，无 Origin（非浏览器客户端或同源 GET）
    expect(isLoopbackRequest({ host: '127.0.0.1:8917', origin: undefined })).toBe(true)
    expect(isLoopbackRequest({ host: 'localhost:8917', origin: 'http://localhost:8917' })).toBe(true)
    expect(isLoopbackRequest({ host: '[::1]:8917', origin: undefined })).toBe(true)
    // 同 loopback 不同 authority（localhost vs 127.0.0.1）仍按跨源拒绝
    expect(isLoopbackRequest({ host: 'localhost:8917', origin: 'http://127.0.0.1:8917' })).toBe(false)
    // 拒绝：非 loopback Host、跨源 Origin、恶意 Host 形
    expect(isLoopbackRequest({ host: 'evil.example.com', origin: undefined })).toBe(false)
    expect(isLoopbackRequest({ host: '127.0.0.1:8917', origin: 'http://evil.example.com' })).toBe(false)
    expect(isLoopbackRequest({ host: '169.254.169.254', origin: undefined })).toBe(false)
    expect(isLoopbackRequest({ host: undefined, origin: undefined })).toBe(false)
  })
})

// W-USE-1 格 4（① --host，工单 §1-V2）：fence 允许 Host 集合 = {loopback 族,
// args.host 精确值}——显式配置才扩（第二参 allowedExtraHost），未配置既有形
// 逐字零变。比较口径双段钉：① args.host（裸形）↔ Host 头（host:port）去端口
// bare 比较（:14 归一形复用）；② Origin ↔ Host authority 全形含 port 精确
// 一致（:34 既有形零变）。IPv6 字面归一（[x]/x 双形）显文。
describe('W-USE-1 格 4：--host fence 扩展（双段比较 + IPv6 双形归一）', () => {
  // 载体：127.0.0.2 = loopback /8 内字面量且不在 LOOPBACK_HOSTS 集。
  const E = '127.0.0.2'

  test('未配置 extraHost：既有形逐字零变（127.0.0.2 仍拒、loopback 族仍通）', async () => {
    const { isLoopbackRequest } = await import('../src/fence')
    expect(isLoopbackRequest({ host: `${E}:8080`, origin: undefined })).toBe(false)
    expect(isLoopbackRequest({ host: '127.0.0.1:8080', origin: undefined })).toBe(true)
  })

  test('①段：extraHost ↔ Host 头去端口 bare 比较（集内通/集外拒/loopback 族恒通）', async () => {
    const { isLoopbackRequest } = await import('../src/fence')
    expect(isLoopbackRequest({ host: `${E}:8080`, origin: undefined }, E)).toBe(true)
    expect(isLoopbackRequest({ host: E, origin: undefined }, E)).toBe(true)
    expect(isLoopbackRequest({ host: '192.0.2.9:8080', origin: undefined }, E)).toBe(false)
    expect(isLoopbackRequest({ host: '127.0.0.1:8080', origin: undefined }, E)).toBe(true)
  })

  test('②段：Origin ↔ Host authority 全形精确（同形通/错端口拒/异源拒/跨名拒）', async () => {
    const { isLoopbackRequest } = await import('../src/fence')
    expect(isLoopbackRequest({ host: `${E}:8080`, origin: `http://${E}:8080` }, E)).toBe(true)
    expect(isLoopbackRequest({ host: `${E}:8080`, origin: `http://${E}:9999` }, E)).toBe(false)
    expect(isLoopbackRequest({ host: `${E}:8080`, origin: 'http://evil.example' }, E)).toBe(false)
    expect(isLoopbackRequest({ host: 'localhost:8917', origin: `http://${E}:8917` }, E)).toBe(false)
  })

  test('IPv6 双形归一：extraHost [x] ≡ x；Host [x]:port 去端口归一；无括号 v6 Host fail-closed', async () => {
    const { isLoopbackRequest } = await import('../src/fence')
    expect(isLoopbackRequest({ host: '[2001:db8::5]:8080', origin: undefined }, '2001:db8::5')).toBe(true)
    expect(isLoopbackRequest({ host: '[2001:db8::5]:8080', origin: undefined }, '[2001:db8::5]')).toBe(true)
    expect(isLoopbackRequest({ host: '2001:db8::5:8080', origin: undefined }, '2001:db8::5')).toBe(false)
  })

  test('缺 Host / 恶意形一律拒（扩展与否同形）', async () => {
    const { isLoopbackRequest } = await import('../src/fence')
    expect(isLoopbackRequest({ host: undefined, origin: undefined }, E)).toBe(false)
    expect(isLoopbackRequest({ host: '[??]:8080', origin: undefined }, E)).toBe(false)
  })
})
