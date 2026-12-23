import { describe, expect, test } from 'bun:test'

// W-0141 卡 1：GET /execution/tasks-list?workspaceId=… —— 项目列读 face 路由
// （readTaskList 探针产出透传；workspaceAuth 域检 + workspaceDir 归一 cwd；
// scope_denied/unavailable 原样透传——呈现侧 fail-closed 镜像）。

describe('httpHost tasks-list 路由（W-0141）', () => {
  async function host(impl: (args: readonly string[]) => { stdout: string; stderr: string; code: number }) {
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const { createHttpHost } = await import('../src/httpHost')
    const { createLaunchAuth } = await import('../src/auth')
    const { createSessionHost } = await import('../src/sessionHost')
    const { readTaskList } = await import('../src/execution/taskListProbe')
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', '/tmp/ws1')
    const calls: Array<{ cli: string; cwd: string }> = []
    const upstream = {
      onEvent: () => () => {},
      handleCommand: async () => ({ type: 'turn.failed', v: 0, id: 'x', ts: 0, cursor: 'x', bind: {}, payload: {} }),
    } as never
    const sessionHost: import('../src/sessionHost').SessionHost = createSessionHost({
      productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/aw41-tl' }],
      engine: { loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }), buildConversationChain: () => [] } as never,
    })
    const launchAuth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
    const server = createHttpHost({
      sessionHost, auth: launchAuth,
      execution: { upstream, workspaceAuth: auth },
      taskListProbe: { readTaskList: (cwd: string) => { calls.push({ cli: 'atlas', cwd }); return readTaskList('atlas', cwd, { exec: impl }) } },
    })
    const port = await new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => {
      const a = server.address()
      resolve(typeof a === 'object' && a !== null ? a.port : 0)
    }))
    const token = launchAuth.issueLaunchToken()
    const r = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    return {
      calls,
      get: (ws: string) => fetch(`http://127.0.0.1:${port}/execution/tasks-list?workspaceId=${ws}`, { headers: { cookie } }),
      close: () => server.close(),
    }
  }

  test('ready 形透传 + --cwd = workspaceDir（canonical 来源）+ Cache-Control no-store', async () => {
    const h = await host(() => ({ stdout: JSON.stringify({ v: 1, revision: 2, tasks: [{ task_id: 'p1', subject: 's', status: 'pending', owner: null, description: null, blocks: [], blockedBy: [] }] }), stderr: '', code: 0 }))
    try {
      const res = await h.get('ws1')
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const body = await res.json() as { state?: string; revision?: number; tasks?: unknown[] }
      expect(body.state).toBe('ready')
      expect(body.revision).toBe(2)
      expect(body.tasks).toHaveLength(1)
      expect(h.calls).toHaveLength(1)
      expect(h.calls[0]!.cwd).toBe('/tmp/ws1')
    } finally { h.close() }
  })

  test('scope_denied 原样透传（呈现侧 fail-closed 镜像）', async () => {
    const h = await host(() => ({ stdout: JSON.stringify({ v: 1, error: 'scope_denied' }), stderr: '', code: 0 }))
    try {
      const res = await h.get('ws1')
      expect(res.status).toBe(200)
      expect(((await res.json()) as { state?: string }).state).toBe('scope_denied')
    } finally { h.close() }
  })

  test('未授权工作区 → 403（域检零探针外呼）', async () => {
    const h = await host(() => ({ stdout: '', stderr: '', code: 1 }))
    try {
      const res = await h.get('ws-x')
      expect(res.status).toBe(403)
      expect(h.calls).toHaveLength(0) // 域检先行——探针零外呼
    } finally { h.close() }
  })

  test('坏配置读面透传（W-0142a 锁定 + CT-06 分族对表）：rc0 error:"unavailable" → 200 {state:"unavailable"}（trust 基础设施故障读面零 storage_error 值）', async () => {
    const h = await host(() => ({ stdout: JSON.stringify({ v: 1, error: 'unavailable' }), stderr: '', code: 0 }))
    try {
      const res = await h.get('ws1')
      expect(res.status).toBe(200)
      expect(((await res.json()) as { state?: string }).state).toBe('unavailable')
    } finally { h.close() }
  })
})
