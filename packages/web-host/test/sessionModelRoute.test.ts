import { describe, expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// W-0139 卡 2 + 修形（F4 裁 A）：sessionHost.sessionModel 委派 + httpHost
// GET /sessions/:id/model 路由面。G2 会话持久态只读投影消费（0.1.159 起）；
// 跨域并入 session_not_found → 404（防存在性探针，零 scope_denied 泄漏面——
// 跨域 id 与无记录 id 同形应答）。修形：臂 cwd = 会话本属工作区（定位真体
// 扫 configDir/projects 转录首行 cwd）——fixture cfg 同构（条件③env 域贯通）。

const UUID_OK = '11111111-1111-4111-8111-111111111111'
const UUID_GONE = '22222222-2222-4222-8222-222222222222'

function makeFixtureCfg(dir: string): string {
  const cfg = join(dir, 'cfg')
  const enc = join(cfg, 'projects', '-tmp-fixture-ws')
  const { mkdirSync } = require('node:fs') as typeof import('node:fs')
  mkdirSync(enc, { recursive: true })
  // 转录 cwd = dir（真存在目录——spawn cwd 落点须可达，ENOENT → unavailable）。
  writeFileSync(join(enc, `${UUID_OK}.jsonl`), JSON.stringify({ type: 'user', cwd: dir }) + '\n')
  // read_failed 形须定位命中（有转录）→ spawn → 引擎 read_failed → 503；
  // 定位 miss（UUID_GONE 无转录）→ 404——两因同形不并存（存在性语义分形）。
  writeFileSync(join(enc, '33333333-3333-4333-8333-333333333333.jsonl'), JSON.stringify({ type: 'user', cwd: dir }) + '\n')
  return cfg
}

function makeFixtureCli(dir: string): string {
  const fake = join(dir, 'atlas-fixture')
  writeFileSync(fake, `#!/usr/bin/env node
const i = process.argv.indexOf('--session-id');
const id = process.argv[i + 1];
if (id === '${UUID_OK}') {
  process.stdout.write(JSON.stringify({ v: 1, session: { model: { status: 'resolved', ref: 'fixture-model', source: 'user' }, permission_mode: null } }));
  process.exit(0);
}
if (id === '${UUID_GONE}') {
  process.stdout.write(JSON.stringify({ v: 1, error: 'session_not_found' }));
  process.exit(0);
}
if (id === '33333333-3333-4333-8333-333333333333') {
  process.stdout.write(JSON.stringify({ v: 1, error: 'read_failed' }));
  process.exit(0);
}
process.exit(2);
`, { mode: 0o700 })
  chmodSync(fake, 0o700)
  return fake
}

describe('sessionHost.sessionModel（G2 消费委派）', () => {
  test('委派 querySessionModel（定位工作区 cwd；ready / session_not_found 分态透传）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aw39-host-'))
    try {
      const { createSessionHost } = await import('../src/sessionHost')
      const host = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'main', storageDir: dir }],
        engine: { loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }), buildConversationChain: () => [] } as never,
        sessionModel: { cliPath: makeFixtureCli(dir), configDir: makeFixtureCfg(dir) },
      })
      await host.start()
      const ready = await host.sessionModel({ scopeId: 'main', sessionId: UUID_OK })
      expect(ready).toMatchObject({ state: 'ready', model: { status: 'resolved', ref: 'fixture-model', source: 'user' } })
      const gone = await host.sessionModel({ scopeId: 'main', sessionId: UUID_GONE })
      expect(gone).toMatchObject({ state: 'session_not_found' })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('fail-closed：未知 scope → scopeDenied throw；坏 uuid → invalidRequest（零 spawn）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aw39-host2-'))
    try {
      const { createSessionHost } = await import('../src/sessionHost')
      const host = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'main', storageDir: dir }],
        engine: { loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }), buildConversationChain: () => [] } as never,
      })
      await host.start()
      let threw = false
      try { await host.sessionModel({ scopeId: 'other', sessionId: UUID_OK }) } catch (e) { threw = (e as { code?: string }).code === 'scopeDenied' }
      expect(threw).toBe(true)
      const bad = await host.sessionModel({ scopeId: 'main', sessionId: 'not-a-uuid' })
      expect(bad).toMatchObject({ state: 'invalidRequest' })
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('httpHost GET /sessions/:id/model（信封族 + 错误映射）', () => {
  test('ready → 200 envelope；session_not_found → 404；read_failed → 503；坏 uuid → 400；未知 scope → 403', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'aw39-route-'))
    try {
      const { createSessionHost } = await import('../src/sessionHost')
      const { createHttpHost } = await import('../src/httpHost')
      const { createLaunchAuth } = await import('../src/auth')
      const sessionHost: import('../src/sessionHost').SessionHost = createSessionHost({
        productId: 'atlascode',
        scopes: [{ scopeId: 'main', storageDir: dir }],
        engine: { loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }), buildConversationChain: () => [] } as never,
        sessionModel: { cliPath: makeFixtureCli(dir), configDir: makeFixtureCfg(dir) },
      })
      await sessionHost.start()
      const auth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
      const server = createHttpHost({ sessionHost, auth })
      const port = await new Promise<number>(resolve => {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address()
          resolve(typeof addr === 'object' && addr !== null ? addr.port : 0)
        })
      })
      const token = auth.issueLaunchToken()
      const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
      const cookie = (redeem.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
      const get = async (id: string, scopeId = 'main') =>
        fetch(`http://127.0.0.1:${port}/sessions/${encodeURIComponent(id)}/model?scopeId=${scopeId}`, { headers: { cookie } })

      const ok = await get(UUID_OK)
      expect(ok.status).toBe(200)
      const okBody = await ok.json() as { of?: string; state?: string; model?: { ref?: string } }
      expect(okBody.of).toBe('sessionModel')
      expect(okBody).toMatchObject({ state: 'ready', model: { ref: 'fixture-model' } })

      expect((await get(UUID_GONE)).status).toBe(404)
      expect((await get('33333333-3333-4333-8333-333333333333')).status).toBe(503)
      expect((await get('not-a-uuid')).status).toBe(400)
      expect((await get(UUID_OK, 'other')).status).toBe(403)
      server.close()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
