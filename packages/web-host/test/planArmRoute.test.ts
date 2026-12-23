import { describe, expect, test, afterAll } from 'bun:test'
import { createHash } from 'node:crypto'
import { randomUUID } from 'node:crypto'

// W-0143 卡 2（W43b）：GET /execution/plan-arm 独立只读投影 + 旧 approval-preview
// 响应零扩大（plan 视图不随旧面上 wire——正文按需取回走新投影，同授权链复用：
// cookie auth + workspace 域检 + pending 活动校验 + 结算删除）。禁缓存 = no-store。
// 泄漏腿：approval.requested 事件载荷零正文（previewRef 不透明引用）。

const sha256hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex')
const PLAN_TEXT = 'W43b 取回计划正文——完整原文用于渲染 HEAD-MARKER'
const PLAN_VIEW = {
  kind: 'plan',
  digestState: 'complete',
  contentState: 'complete',
  content: PLAN_TEXT,
  version: sha256hex(PLAN_TEXT),
  canApprove: true,
}
const PLAN_PREVIEW = { reason: 'ordinary_ask', plan: PLAN_VIEW, canApprove: true }

describe('httpHost plan-arm 投影（W-0143 W43b）', () => {
  async function host() {
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const { createHttpHost } = await import('../src/httpHost')
    const { createLaunchAuth } = await import('../src/auth')
    const { createSessionHost } = await import('../src/sessionHost')
    const { createExecutionUpstream } = await import('../src/execution/upstream')
    const auth0 = createWorkspaceAuthorizer()
    auth0.grantWorkspace('ws1', '/tmp/ws1')
    const upstream = createExecutionUpstream({
      actorId: () => 'conn-1',
      workspaceDir: (id) => auth0.workspaceDir(id),
      now: () => 1_700_000_000_000,
      queryModels: async () => ({ state: 'legacy' as const }), // 单测自持（executionQueueApprovals 同注）
      runTurn: async deps => {
        await deps.requestApproval({ toolName: 'ExitPlanMode', actionDigest: { previewRef: 'ref-plan' } })
        return 'completed'
      },
    })
    upstream.pendingPreview = (_ws, _session, _turn, ref) => (ref === 'ref-plan' ? PLAN_PREVIEW as never : undefined)
    const sessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/aw143-pa' }] })
    const launchAuth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
    const server = createHttpHost({ sessionHost, auth: launchAuth, execution: { upstream, workspaceAuth: auth0 } })
    const port = await new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => {
      const a = server.address()
      resolve(typeof a === 'object' && a !== null ? a.port : 0)
    }))
    const token = launchAuth.issueLaunchToken()
    const r = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const headers = { host: `127.0.0.1:${port}`, cookie }
    const base = `http://127.0.0.1:${port}`
    return { server, base, headers, cookie, port }
  }

  const hosts: Array<{ close: () => void }> = []
  afterAll(() => { hosts.forEach(h => h.close()) })

  async function pendingPlanApproval(h: Awaited<ReturnType<typeof host>>): Promise<{ approvalId: string; turnId: string; eventsFrameJson: string }> {
    const sub = await fetch(`${h.base}/execution/turn.submit`, {
      method: 'POST', headers: { ...h.headers, 'content-type': 'application/json' },
      body: JSON.stringify({ v: 0, type: 'turn.submit', id: randomUUID(), ts: Date.now(), bind: { workspaceId: 'ws1', sessionId: 's1', turnId: '' }, payload: { submitId: randomUUID(), text: 'hi' } }),
    })
    expect(sub.status).toBe(200)
    const accepted = await sub.json() as { bind: { turnId: string }; cursor: string }
    const ac = new AbortController()
    const stream = await fetch(`${h.base}/execution/events?workspaceId=ws1&sessionId=s1&cursor=${encodeURIComponent(accepted.cursor)}`, { headers: h.headers, signal: ac.signal })
    expect(stream.status).toBe(200)
    const reader = stream.body!.getReader()
    const decoder = new TextDecoder()
    const frames: Array<Record<string, unknown>> = []
    const deadline = Date.now() + 3000
    while (Date.now() < deadline && !frames.some(f => typeof f.headCursor === 'string')) {
      const { value, done } = await reader.read()
      if (done) break
      for (const block of decoder.decode(value).split('\n\n')) {
        const line = block.trim()
        if (line.startsWith('data: ')) frames.push(JSON.parse(line.slice(6)) as never)
      }
    }
    const replay = frames.find(f => typeof f.headCursor === 'string') as { events: Array<{ type: string; payload: { approvalId?: string } }> }
    const requested = replay.events.find(e => e.type === 'approval.requested')!
    const approvalId = requested.payload.approvalId!
    ac.abort()
    await reader.cancel().catch(() => {})
    return { approvalId, turnId: accepted.bind.turnId, eventsFrameJson: JSON.stringify(frames) }
  }

  test('旧 approval-preview 响应零扩大（零 plan 键）+ plan-arm 独立投影带正文 + 双面 no-store + 事件面零正文', async () => {
    const h = await host()
    hosts.push({ close: () => h.server.close() })
    const { approvalId, eventsFrameJson } = await pendingPlanApproval(h)
    // 泄漏腿：approval.requested 事件载荷零正文（previewRef 不透明引用）
    expect(eventsFrameJson).not.toContain(PLAN_TEXT)
    // 旧响应零扩大：键闭集 = 既有形（零 plan 键——正文不随旧面上 wire）
    const legacy = await fetch(`${h.base}/execution/approval-preview?workspaceId=ws1&sessionId=s1&approvalId=${approvalId}`, { headers: h.headers })
    expect(legacy.status).toBe(200)
    expect(legacy.headers.get('cache-control')).toBe('no-store')
    const legacyBody = await legacy.json() as Record<string, unknown>
    expect(Object.keys(legacyBody).sort()).toEqual(['canApprove', 'reason'])
    expect(legacyBody.canApprove).toBe(true)
    expect(JSON.stringify(legacyBody)).not.toContain(PLAN_TEXT)
    // 独立只读投影：同授权链（cookie + 域检 + 活动）——ready 形带完整正文
    // （W43 卡 3 F4 裁定①：响应携 approvalChannel 通道声明对象——判据显文源）
    const projection = await fetch(`${h.base}/execution/plan-arm?workspaceId=ws1&sessionId=s1&approvalId=${approvalId}`, { headers: h.headers })
    expect(projection.status).toBe(200)
    expect(projection.headers.get('cache-control')).toBe('no-store')
    const projectionBody = await projection.json() as Record<string, unknown>
    expect(projectionBody.approvalChannel).toEqual({ kind: 'stream-json' })
    const { approvalChannel: _channel, ...view } = projectionBody
    expect(view).toEqual(PLAN_VIEW)
  })

  test('活动校验复用：未知 approvalId → 404；结算后 → 404（正文取回随 pending 亡）', async () => {
    const h = await host()
    hosts.push({ close: () => h.server.close() })
    const { approvalId, turnId } = await pendingPlanApproval(h)
    const missing = await fetch(`${h.base}/execution/plan-arm?workspaceId=ws1&sessionId=s1&approvalId=nope`, { headers: h.headers })
    expect(missing.status).toBe(404)
    const decide = await fetch(`${h.base}/execution/approval.decide`, {
      method: 'POST', headers: { ...h.headers, 'content-type': 'application/json' },
      body: JSON.stringify({ v: 0, type: 'approval.decide', id: randomUUID(), ts: Date.now(), bind: { workspaceId: 'ws1', sessionId: 's1', turnId }, payload: { approvalId, decision: 'approved' } }),
    })
    expect(decide.status).toBe(200)
    const after = await fetch(`${h.base}/execution/plan-arm?workspaceId=ws1&sessionId=s1&approvalId=${approvalId}`, { headers: h.headers })
    expect(after.status).toBe(404)
  })

  test('未授权 workspace → 403（同 approval-preview 守卫块——域检先行）', async () => {
    const h = await host()
    hosts.push({ close: () => h.server.close() })
    const r = await fetch(`${h.base}/execution/plan-arm?workspaceId=nope&sessionId=s1&approvalId=x`, { headers: h.headers })
    expect(r.status).toBe(403)
  })
})
