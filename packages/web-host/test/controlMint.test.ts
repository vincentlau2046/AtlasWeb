import { describe, expect, test } from 'bun:test'

// W-WEB-1 AW-T1（工单 v1.2 @efeb238 §1/§2 + v1.1 必改 2/建议 1）：POST
// /auth/launch-token——持 controlToken 者可铸一次性登录 token（CLI /webui
// 复用运行中 host 的钥匙面）。
//
// 带位钉（v1.1 必改 2）：fence 之后、auth（cookie 鉴权）之前——/auth/redeem
// 同带。判定面：无 cookie + 正确 controlToken → 200（若落 auth 后恒 401 =
// 复用链整链死）。等长前置（v1.1 建议 1）：先长度判定再 timingSafeEqual，
// 坏形头（超长/超短/多字节同串长）一律 401 无 RangeError→500。
// 三义合一：缺头 | 错值 | 缺 control 面 → 401 {error:'unauthorized'} 无差分。
const HOST = '127.0.0.1'
const PORT = 8931
const TOKEN = 'q3tJm2fJ8kE5nR7wP9yU2aB4cD6eF0gH1iK3lM5nO7Q' // 32B base64url 形（测试字面）

async function startServer(withControlToken: boolean) {
  const { createHttpHost } = await import('../src/httpHost')
  const { createSessionHost } = await import('../src/sessionHost')
  const { createLaunchAuth } = await import('../src/auth')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'atlasweb-mint-'))
  const sessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
  const auth = createLaunchAuth({ secret: 'mint-test-secret-32-bytes!!!!!!!' })
  const server = createHttpHost({
    sessionHost,
    auth,
    ...(withControlToken ? { controlToken: TOKEN } : {}),
  })
  await new Promise<void>(resolve => server.listen(PORT, HOST, resolve))
  await sessionHost.start()
  return {
    base: `http://${HOST}:${PORT}`,
    async stop() {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await sessionHost.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

const mint = async (base: string, header?: string): Promise<Response> =>
  fetch(`${base}/auth/launch-token`, {
    method: 'POST',
    headers: { host: `${HOST}:${PORT}`, ...(header !== undefined ? { 'x-atlasweb-control': header } : {}) },
  })

describe('POST /auth/launch-token（W-WEB-1 AW-T1）', () => {
  test('正确 controlToken 无 cookie → 200 {token}（带位钉直证）+ token 单次可兑', async () => {
    const ctx = await startServer(true)
    try {
      const res = await mint(ctx.base, TOKEN)
      expect(res.status, 'fence 后 auth 前 = 无 cookie 200（落 auth 后恒 401）').toBe(200)
      const body = (await res.json()) as { token?: unknown }
      expect(typeof body.token, '200 形 = {token}').toBe('string')
      const token = body.token as string
      // 铸出 token 走既有 redeem-exactly-once 面。
      const redeem = await fetch(`${ctx.base}/auth/redeem?token=${encodeURIComponent(token)}`, { headers: { host: `${HOST}:${PORT}` } })
      expect(redeem.status).toBe(200)
      const replay = await fetch(`${ctx.base}/auth/redeem?token=${encodeURIComponent(token)}`, { headers: { host: `${HOST}:${PORT}` } })
      expect(replay.status, '单次兑换').toBe(401)
    } finally {
      await ctx.stop()
    }
  })

  test('再铸 → 新 token 且仍单次', async () => {
    const ctx = await startServer(true)
    try {
      const first = (await (await mint(ctx.base, TOKEN)).json()) as { token: string }
      const second = (await (await mint(ctx.base, TOKEN)).json()) as { token: string }
      expect(second.token, '每次 mint 独立 token').not.toBe(first.token)
      const redeem = await fetch(`${ctx.base}/auth/redeem?token=${encodeURIComponent(second.token)}`, { headers: { host: `${HOST}:${PORT}` } })
      expect(redeem.status).toBe(200)
    } finally {
      await ctx.stop()
    }
  })

  test('缺头 → 401 {error:unauthorized}（三义合一）', async () => {
    const ctx = await startServer(true)
    try {
      const res = await mint(ctx.base)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'unauthorized' })
    } finally {
      await ctx.stop()
    }
  })

  test('错值 → 401 同形', async () => {
    const ctx = await startServer(true)
    try {
      const res = await mint(ctx.base, 'w'.repeat(TOKEN.length))
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'unauthorized' })
    } finally {
      await ctx.stop()
    }
  })

  test('超长/超短头 → 401 无 500（等长前置，RangeError 防）', async () => {
    const ctx = await startServer(true)
    try {
      const long = await mint(ctx.base, TOKEN + 'x')
      expect(long.status, '超长 401 非 500').toBe(401)
      const short = await mint(ctx.base, TOKEN.slice(1))
      expect(short.status, '超短 401 非 500').toBe(401)
    } finally {
      await ctx.stop()
    }
  })

  test('多字节同串长头 → 401 无 RangeError（byte 长度前置）', async () => {
    const ctx = await startServer(true)
    try {
      // 43 个 é：UTF-16 串长 = TOKEN 串长，UTF-8 byte 长翻倍——等长判定须
      // 在 byte 域收口，否则 timingSafeEqual 抛 RangeError → 500。
      const multibyte = 'é'.repeat(TOKEN.length)
      const res = await mint(ctx.base, multibyte)
      expect(res.status, 'byte 长度不等 → 401（无 500）').toBe(401)
    } finally {
      await ctx.stop()
    }
  })

  test('controlToken 未配置 → 401（缺 control 面，三义合一）', async () => {
    const ctx = await startServer(false)
    try {
      const res = await mint(ctx.base, TOKEN)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'unauthorized' })
    } finally {
      await ctx.stop()
    }
  })

  test('fence 全局罩沿用：mint + 非 loopback Host → 403（非 401）', async () => {
    const ctx = await startServer(true)
    try {
      const res = await fetch(`${ctx.base}/auth/launch-token`, {
        method: 'POST',
        headers: { host: 'evil.example.com', 'x-atlasweb-control': TOKEN },
      })
      expect(res.status, 'fence 先于 mint（403 非 401 = 带位在 fence 后）').toBe(403)
    } finally {
      await ctx.stop()
    }
  })
})
