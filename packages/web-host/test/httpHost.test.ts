import { describe, expect, test } from 'bun:test'

// G2 真实 controller 路由判据（格 D + H）：
// 1. 无 cookie → 401；坏 fence（非 loopback Host/跨源 Origin）→ 403；
// 2. 合法 cookie → GET /sessions = 真实 list；GET /sessions/:id/replay = 真实投影；
// 3. 未知路由 404；未知 scope → 403 scopeDenied；未知 session → 404；
// 4. 零真实 HOME 触碰（seeded temp dir）。
const HOST = '127.0.0.1'
const PORT = 8917

async function startServer() {
  const { createHttpHost } = await import('../src/httpHost')
  const { createSessionHost } = await import('../src/sessionHost')
  const { createLaunchAuth } = await import('../src/auth')
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'atlasweb-http-'))
  writeFileSync(join(dir, 'sess-1.jsonl'), [
    JSON.stringify({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-16T08:00:00.000Z', message: { role: 'user', content: 'hi' } }),
    JSON.stringify({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-16T08:00:01.000Z', message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] } }),
  ].join('\n') + '\n')
  const sessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
  const auth = createLaunchAuth({ secret: 'http-test-secret-32-bytes!!!!!!!' })
  const server = createHttpHost({ sessionHost, auth })
  await new Promise<void>(resolve => server.listen(PORT, HOST, resolve))
  await sessionHost.start()
  const cookie = auth.redeemLaunchToken(auth.issueLaunchToken())!
  const base = `http://${HOST}:${PORT}`
  return {
    base, cookie, dir,
    /** W-USE-2 T2：关服不删目录（重启落盘验证腿用）。 */
    async closeSoft() {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await sessionHost.close()
    },
    async stop() {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await sessionHost.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

describe('httpHost loopback routes', () => {
  test('auth + fence + real four-face routes on seeded data', async () => {
    const ctx = await startServer()
    try {
      // 1. 无 cookie → 401
      const noAuth = await fetch(`${ctx.base}/sessions`, { headers: { host: `${HOST}:${PORT}` } })
      expect(noAuth.status).toBe(401)
      // 2. 非 loopback Host → 403（fence 先于 auth 判 401 与否均可，但须拒）
      // W-FC-5：TS1117 重复键消除——原字面量双 headers 运行时后者恒胜（last-wins），语义不变
      const evil = await fetch(`${ctx.base}/sessions`, { headers: { host: 'evil.example.com' } })
      expect([403, 401]).toContain(evil.status)
      const cookieHeader = `atlas_session=${ctx.cookie}`
      // 3. 真实 list
      const list = await fetch(`${ctx.base}/sessions`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(list.status).toBe(200)
      const listBody = await list.json() as { sessions: Array<{ sessionId: string }> }
      expect(listBody.sessions).toHaveLength(1)
      expect(listBody.sessions[0]!.sessionId).toBe('sess-1')
      // 4. 真实 replay 投影
      const replay = await fetch(`${ctx.base}/sessions/sess-1/replay`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(replay.status).toBe(200)
      const replayBody = await replay.json() as { projection: { semantics: string; messages: unknown[] } }
      expect(replayBody.projection.semantics).toBe('persisted-effective-conversation')
      // 5. 未知 session → 404
      const missing = await fetch(`${ctx.base}/sessions/nope/replay`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(missing.status).toBe(404)
      // 6. 未知路由 → 404
      const unknown = await fetch(`${ctx.base}/nope`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(unknown.status).toBe(404)
      // 7. 跨源 Origin → 403
      const cross = await fetch(`${ctx.base}/sessions`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader, origin: 'http://evil.example.com' } })
      expect(cross.status).toBe(403)
    } finally {
      await ctx.stop()
    }
  })
})

// —— W-USE-2 T2（S2/S3）：DELETE /sessions/:id（tombstone）+ PATCH
// /sessions/:id（titles override）。信封响应族同 GET /sessions；数据主权 =
// 引擎转录零触碰（sessionHost 层判据，此处路由语义面）；重启后标题仍在
// （落盘验证，S3 验收）。
describe('httpHost delete/rename routes (W-USE-2 T2)', () => {
  test('DELETE → 200 envelope + list/search 即时消失 + replay 仍 200；未知 scope 403', async () => {
    const ctx = await startServer()
    try {
      const cookieHeader = `atlas_session=${ctx.cookie}`
      const del = await fetch(`${ctx.base}/sessions/sess-1`, { method: 'DELETE', headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(del.status).toBe(200)
      const delBody = await del.json() as { kind: string; of: string; sessionId?: string }
      expect(delBody.kind).toBe('response')
      expect(delBody.of).toBe('deleteSession')
      const list = await fetch(`${ctx.base}/sessions`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      const listBody = await list.json() as { sessions: Array<{ sessionId: string }> }
      expect(listBody.sessions).toHaveLength(0)
      const search = await fetch(`${ctx.base}/sessions/search?q=hello`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      const searchBody = await search.json() as { results: unknown[] }
      expect(searchBody.results).toHaveLength(0)
      // 数据在：直接 replay 已删 id 仍 200（仅列表隐）。
      const replay = await fetch(`${ctx.base}/sessions/sess-1/replay`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(replay.status).toBe(200)
      // 幂等：再删仍 200。
      const again = await fetch(`${ctx.base}/sessions/sess-1`, { method: 'DELETE', headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(again.status).toBe(200)
    } finally {
      await ctx.stop()
    }
  })

  test('PATCH → 200 + list 返回新标题；重启 host（同 scope 目录重建）后仍在', async () => {
    const { createHttpHost } = await import('../src/httpHost')
    const { createSessionHost } = await import('../src/sessionHost')
    const { createLaunchAuth } = await import('../src/auth')
    const ctx = await startServer()
    try {
      const cookieHeader = `atlas_session=${ctx.cookie}`
      const patch = await fetch(`${ctx.base}/sessions/sess-1`, {
        method: 'PATCH',
        headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader, 'content-type': 'application/json' },
        body: JSON.stringify({ title: '重启后仍在' }),
      })
      expect(patch.status).toBe(200)
      const patchBody = await patch.json() as { kind: string; of: string }
      expect(patchBody.kind).toBe('response')
      expect(patchBody.of).toBe('renameSession')
      const list = await fetch(`${ctx.base}/sessions`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      const listBody = await list.json() as { sessions: Array<{ sessionId: string; title: string | null }> }
      expect(listBody.sessions[0]!.title).toBe('重启后仍在')
      // 关服不删目录（closeSoft）→ 同 scope 目录重建 sessionHost（落盘验证
      // ——sidecar 跨纪元生效，S3「重启 host 后仍在」）。
      await ctx.closeSoft()
      const sessionHost2 = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: ctx.dir }] })
      const auth2 = createLaunchAuth({ secret: 'http-test-secret-32-bytes!!!!!!!' })
      const server2 = createHttpHost({ sessionHost: sessionHost2, auth: auth2 })
      await new Promise<void>(resolve => server2.listen(PORT + 1, HOST, resolve))
      await sessionHost2.start()
      try {
        const cookie2 = auth2.redeemLaunchToken(auth2.issueLaunchToken())!
        const list2 = await fetch(`http://${HOST}:${PORT + 1}/sessions`, { headers: { host: `${HOST}:${PORT + 1}`, cookie: `atlas_session=${cookie2}` } })
        const list2Body = await list2.json() as { sessions: Array<{ sessionId: string; title: string | null }> }
        expect(list2Body.sessions[0]!.title).toBe('重启后仍在')
      } finally {
        await new Promise<void>(resolve => server2.close(() => resolve()))
        await sessionHost2.close()
      }
    } finally {
      await ctx.stop().catch(() => {})
    }
  })

  test('PATCH fail-closed：缺 title / 空 title / 非 JSON 体 → 400 invalidRequest', async () => {
    const ctx = await startServer()
    try {
      const cookieHeader = `atlas_session=${ctx.cookie}`
      const cases: Array<string | undefined> = [JSON.stringify({}), JSON.stringify({ title: '' }), JSON.stringify({ title: '   ' }), 'not json']
      for (const body of cases) {
        const res = await fetch(`${ctx.base}/sessions/sess-1`, {
          method: 'PATCH',
          headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader, 'content-type': 'application/json' },
          ...(body !== undefined ? { body } : {}),
        })
        expect(res.status).toBe(400)
        const err = await res.json() as { kind: string; error: { code: string } }
        expect(err.kind).toBe('error')
        expect(err.error.code).toBe('invalidRequest')
      }
    } finally {
      await ctx.stop()
    }
  })
})

// —— W-SIDE-1 T1：GET /ui/sidebar + PUT /sessions/:id/pin 路由面。同 auth
// fence（401 归既有面）；envelope op 名逐条钉（sidebarState/pinSession）；
// body 拆包前置 plain-object guard（原语 body → 400，v1.3 判例）；?scopeId=
// 显式透传（缺省 main）；scopeDenied → 403。
describe('httpHost sidebar routes (W-SIDE-1 T1)', () => {
  test('GET /ui/sidebar：401 未授 / 200 envelope of=sidebarState（pins/groups 形）', async () => {
    const ctx = await startServer()
    try {
      const noAuth = await fetch(`${ctx.base}/ui/sidebar`, { headers: { host: `${HOST}:${PORT}` } })
      expect(noAuth.status).toBe(401)
      const cookieHeader = `atlas_session=${ctx.cookie}`
      const ok = await fetch(`${ctx.base}/ui/sidebar`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(ok.status).toBe(200)
      const body = await ok.json() as { kind: string; of: string; pins: unknown[]; groups: unknown[] }
      expect(body.kind).toBe('response')
      expect(body.of).toBe('sidebarState')
      expect(body.pins).toEqual([])
      expect(body.groups).toEqual([])
    } finally {
      await ctx.stop()
    }
  })

  test('PUT /sessions/:id/pin：{pinned:true} → 200 of=pinSession → GET /ui/sidebar 在列；非布尔/原语 body/缺体 → 400', async () => {
    const ctx = await startServer()
    try {
      const cookieHeader = `atlas_session=${ctx.cookie}`
      const headers = { host: `${HOST}:${PORT}`, cookie: cookieHeader, 'content-type': 'application/json' }
      const put = await fetch(`${ctx.base}/sessions/sess-1/pin`, { method: 'PUT', headers, body: JSON.stringify({ pinned: true }) })
      expect(put.status).toBe(200)
      const putBody = await put.json() as { kind: string; of: string }
      expect(putBody.of).toBe('pinSession')
      const state = await fetch(`${ctx.base}/ui/sidebar`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      const stateBody = await state.json() as { pins: Array<{ sessionId: string }> }
      expect(stateBody.pins.map(p => p.sessionId)).toEqual(['sess-1'])
      for (const bad of [JSON.stringify({ pinned: 'yes' }), JSON.stringify(123), '', JSON.stringify({})]) {
        const res = await fetch(`${ctx.base}/sessions/sess-1/pin`, { method: 'PUT', headers, body: bad })
        expect(res.status, `非布尔/原语/缺体 → 400（body=${bad || '<empty>'}）`).toBe(400)
      }
    } finally {
      await ctx.stop()
    }
  })

  test('未知 scope → 403 scopeDenied（GET/PUT 双面）', async () => {
    const ctx = await startServer()
    try {
      const cookieHeader = `atlas_session=${ctx.cookie}`
      const get = await fetch(`${ctx.base}/ui/sidebar?scopeId=nope`, { headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader } })
      expect(get.status).toBe(403)
      const put = await fetch(`${ctx.base}/sessions/sess-1/pin?scopeId=nope`, {
        method: 'PUT',
        headers: { host: `${HOST}:${PORT}`, cookie: cookieHeader, 'content-type': 'application/json' },
        body: JSON.stringify({ pinned: true }),
      })
      expect(put.status).toBe(403)
    } finally {
      await ctx.stop()
    }
  })
})

// —— W-SIDE-1 T2：分组路由族（POST/PATCH/DELETE /ui/groups + PUT
// /sessions/:id/group）。envelope op 名逐条钉；DELETE 缺组恒 200 幂等（v1.1
// 必改 1）；PATCH 缺组 400；body 类型守卫原语 → 400。
describe('httpHost group routes (W-SIDE-1 T2)', () => {
  test('POST /ui/groups：{title} → 200 of=createSessionGroup {groupId,title}；原语/缺体 → 400', async () => {
    const ctx = await startServer()
    try {
      const headers = { host: `${HOST}:${PORT}`, cookie: `atlas_session=${ctx.cookie}`, 'content-type': 'application/json' }
      const post = await fetch(`${ctx.base}/ui/groups`, { method: 'POST', headers, body: JSON.stringify({ title: '项目' }) })
      expect(post.status).toBe(200)
      const body = await post.json() as { of: string; groupId: string; title: string }
      expect(body.of).toBe('createSessionGroup')
      expect(body.groupId).toMatch(/^g-\d+-[a-z0-9]{6}$/)
      expect(body.title).toBe('项目')
      for (const bad of ['"项目"', '123', '', '{}', JSON.stringify({ title: 42 })]) {
        const res = await fetch(`${ctx.base}/ui/groups`, { method: 'POST', headers, body: bad })
        expect(res.status, `原语/缺体/非串 → 400（body=${bad || '<empty>'}）`).toBe(400)
      }
    } finally {
      await ctx.stop()
    }
  })

  test('PATCH /ui/groups/:gid：rename → 200 of=renameSessionGroup；缺组 400；DELETE 缺组恒 200 幂等（v1.1 必改 1）', async () => {
    const ctx = await startServer()
    try {
      const headers = { host: `${HOST}:${PORT}`, cookie: `atlas_session=${ctx.cookie}`, 'content-type': 'application/json' }
      const post = await fetch(`${ctx.base}/ui/groups`, { method: 'POST', headers, body: JSON.stringify({ title: '组' }) })
      const { groupId } = await post.json() as { groupId: string }
      const patch = await fetch(`${ctx.base}/ui/groups/${groupId}`, { method: 'PATCH', headers, body: JSON.stringify({ title: '新组' }) })
      expect(patch.status).toBe(200)
      expect(((await patch.json()) as { of: string }).of).toBe('renameSessionGroup')
      const patchMissing = await fetch(`${ctx.base}/ui/groups/g-missing-000001`, { method: 'PATCH', headers, body: JSON.stringify({ title: 'x' }) })
      expect(patchMissing.status).toBe(400)
      const del = await fetch(`${ctx.base}/ui/groups/${groupId}`, { method: 'DELETE', headers })
      expect(del.status).toBe(200)
      expect(((await del.json()) as { of: string }).of).toBe('deleteSessionGroup')
      const delAgain = await fetch(`${ctx.base}/ui/groups/${groupId}`, { method: 'DELETE', headers })
      expect(delAgain.status, '缺组 DELETE 幂等重放恒 200').toBe(200)
      const delNever = await fetch(`${ctx.base}/ui/groups/g-missing-000001`, { method: 'DELETE', headers })
      expect(delNever.status).toBe(200)
    } finally {
      await ctx.stop()
    }
  })

  test('PUT /sessions/:id/group：{groupId} → 200 of=setSessionGroup → /ui/sidebar 在列；null 移出；缺键/类型错 → 400', async () => {
    const ctx = await startServer()
    try {
      const headers = { host: `${HOST}:${PORT}`, cookie: `atlas_session=${ctx.cookie}`, 'content-type': 'application/json' }
      const post = await fetch(`${ctx.base}/ui/groups`, { method: 'POST', headers, body: JSON.stringify({ title: '组' }) })
      const { groupId } = await post.json() as { groupId: string }
      const put = await fetch(`${ctx.base}/sessions/sess-1/group`, { method: 'PUT', headers, body: JSON.stringify({ groupId }) })
      expect(put.status).toBe(200)
      expect(((await put.json()) as { of: string }).of).toBe('setSessionGroup')
      const state = await fetch(`${ctx.base}/ui/sidebar`, { headers: { host: `${HOST}:${PORT}`, cookie: `atlas_session=${ctx.cookie}` } })
      const stateBody = await state.json() as { groups: Array<{ members: string[] }> }
      expect(stateBody.groups[0]!.members).toEqual(['sess-1'])
      const out = await fetch(`${ctx.base}/sessions/sess-1/group`, { method: 'PUT', headers, body: JSON.stringify({ groupId: null }) })
      expect(out.status).toBe(200)
      for (const bad of ['{}', JSON.stringify({ groupId: 42 }), JSON.stringify({ nope: 1 }), '123', '']) {
        const res = await fetch(`${ctx.base}/sessions/sess-1/group`, { method: 'PUT', headers, body: bad })
        expect(res.status, `缺键/类型错/原语 → 400（body=${bad || '<empty>'}）`).toBe(400)
      }
      const putMissing = await fetch(`${ctx.base}/sessions/sess-1/group`, { method: 'PUT', headers, body: JSON.stringify({ groupId: 'g-missing-000001' }) })
      expect(putMissing.status).toBe(400)
    } finally {
      await ctx.stop()
    }
  })

  test('未知 scope → 403（POST/PATCH/DELETE/PUT 四面抽查）；未授 → 401', async () => {
    const ctx = await startServer()
    try {
      const headers = { host: `${HOST}:${PORT}`, cookie: `atlas_session=${ctx.cookie}`, 'content-type': 'application/json' }
      const noAuth = await fetch(`${ctx.base}/ui/groups`, { method: 'POST', headers: { host: `${HOST}:${PORT}`, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'x' }) })
      expect(noAuth.status).toBe(401)
      const denied = await fetch(`${ctx.base}/ui/groups?scopeId=nope`, { method: 'POST', headers, body: JSON.stringify({ title: 'x' }) })
      expect(denied.status).toBe(403)
      const deniedPut = await fetch(`${ctx.base}/sessions/sess-1/group?scopeId=nope`, { method: 'PUT', headers, body: JSON.stringify({ groupId: null }) })
      expect(deniedPut.status).toBe(403)
      const deniedDel = await fetch(`${ctx.base}/ui/groups/g-x?scopeId=nope`, { method: 'DELETE', headers })
      expect(deniedDel.status).toBe(403)
    } finally {
      await ctx.stop()
    }
  })
})
