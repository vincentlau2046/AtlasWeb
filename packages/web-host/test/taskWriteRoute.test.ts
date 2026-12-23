import { describe, expect, test } from 'bun:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// W-0142 卡 1（W42b）：POST /execution/tasks-create|tasks-update —— 项目任务
// 写 face 路由（真适配器 + spawn seam 集成形；workspaceAuth 域检 + origin/
// loopback 同源 fence——写形 belt；宿主前置拒绝 400 零写外呼；失败体
// {state:'error', code, currentRevision?} 统一形）。

describe('httpHost tasks-write 路由（W-0142 W42b）', () => {
  async function host(spawnImpl: (args: readonly string[], cwd: string) => Promise<{ stdout: string; stderr: string; code: number }>, withWrite = true) {
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const { createHttpHost } = await import('../src/httpHost')
    const { createLaunchAuth } = await import('../src/auth')
    const { createSessionHost } = await import('../src/sessionHost')
    const { createTask, updateTask } = await import('../src/execution/taskWriteProbe')
    const wsDir = mkdtempSync(join(realpathSync(tmpdir()), 'w142-route-'))
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', wsDir)
    const spawnCalls: Array<{ args: readonly string[]; cwd: string }> = []
    const spawn = async (args: readonly string[], cwd: string) => { spawnCalls.push({ args, cwd }); return spawnImpl(args, cwd) }
    const upstream = {
      onEvent: () => () => {},
      handleCommand: async () => ({ type: 'turn.failed', v: 0, id: 'x', ts: 0, cursor: 'x', bind: {}, payload: {} }),
    } as never
    const sessionHost: import('../src/sessionHost').SessionHost = createSessionHost({
      productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/aw42-tw' }],
      engine: { loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }), buildConversationChain: () => [] } as never,
    })
    const launchAuth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
    const server = createHttpHost({
      sessionHost, auth: launchAuth,
      execution: { upstream, workspaceAuth: auth },
      ...(withWrite ? {
        taskWrite: {
          createTask: (dir: string, input: unknown) => createTask('atlas', dir, input as never, { spawn }),
          updateTask: (dir: string, input: unknown) => updateTask('atlas', dir, input as never, { spawn }),
        },
      } : {}),
    })
    const port = await new Promise<number>(resolve => server.listen(0, '127.0.0.1', () => {
      const a = server.address()
      resolve(typeof a === 'object' && a !== null ? a.port : 0)
    }))
    const token = launchAuth.issueLaunchToken()
    const r = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    return {
      spawnCalls,
      wsDir,
      post: (verb: 'tasks-create' | 'tasks-update', body: unknown, origin?: string) => fetch(`http://127.0.0.1:${port}/execution/${verb}`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json', ...(origin !== undefined ? { origin } : { origin: `http://127.0.0.1:${port}` }) },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
      close: () => { server.close(); rmSync(wsDir, { recursive: true, force: true }) },
    }
  }

  const createOk = '{"v":1,"task_id":"7","revision":4,"status":"pending","subject":"s","description":"","blocks":[],"blockedBy":[]}'
  const updateOk = '{"v":1,"task_id":"7","revision":5,"result":"updated"}'

  test('create 成功 → 200 {state:"accepted",taskId,revision} + no-store + spawn 收 realpath 绑定根（argv 单参数族）', async () => {
    const h = await host(async () => ({ stdout: createOk, stderr: '', code: 0 }))
    try {
      const res = await h.post('tasks-create', { workspaceId: 'ws1', expectedRevision: 0, subject: '补充空态' })
      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      expect(await res.json()).toEqual({ state: 'accepted', taskId: '7', revision: 4 })
      expect(h.spawnCalls).toHaveLength(1)
      expect(h.spawnCalls[0]!.cwd).toBe(realpathSync(h.wsDir)) // 服务端绑定项目根 realpath（body cwd 零涉）
      expect(h.spawnCalls[0]!.args).toEqual([
        'tasks', 'create', '--json', '--version-contract', '1',
        '--cwd', realpathSync(h.wsDir), '--expected-revision', '0', '--subject=补充空态',
      ])
    } finally { h.close() }
  })

  test('update 成功 → 200 accepted 形（--task-id= 等号形 + patch 闭集映射）', async () => {
    const h = await host(async () => ({ stdout: updateOk, stderr: '', code: 0 }))
    try {
      const res = await h.post('tasks-update', { workspaceId: 'ws1', expectedRevision: 4, taskId: '7', patch: { status: 'completed' } })
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ state: 'accepted', taskId: '7', revision: 5 })
      expect(h.spawnCalls[0]!.args.filter(a => a.startsWith('--task-id=') || a.startsWith('--status='))).toEqual(['--task-id=7', '--status=completed'])
    } finally { h.close() }
  })

  test('未授权工作区 → 403（域检零写外呼——篡改 cwd 等请求零写）', async () => {
    const h = await host(async () => ({ stdout: createOk, stderr: '', code: 0 }))
    try {
      const res = await h.post('tasks-create', { workspaceId: 'ws-x', expectedRevision: 0, subject: 'x' })
      expect(res.status).toBe(403)
      expect(h.spawnCalls).toHaveLength(0) // 域检先行——写 CLI 零外呼
    } finally { h.close() }
  })

  test('body 白名单违形 → 400 invalid_request（真适配器前置拒绝零写外呼）', async () => {
    const h = await host(async () => ({ stdout: createOk, stderr: '', code: 0 }))
    try {
      for (const body of [
        { workspaceId: 'ws1', expectedRevision: 0, subject: 'x', status: 'pending' }, // create 禁传 status
        { workspaceId: 'ws1', subject: 'x' }, // expectedRevision 缺失
        { workspaceId: 'ws1', expectedRevision: 0 }, // subject 缺失
        { workspaceId: 'ws1', expectedRevision: 0, subject: 'x', extra: 1 }, // 未知键
        { workspaceId: 'ws1', expectedRevision: 0, subject: '' }, // 空 subject
      ]) {
        const res = await h.post('tasks-create', body)
        expect(res.status, JSON.stringify(body)).toBe(400)
        expect(((await res.json()) as { state?: string; code?: string }).code).toBe('invalid_request')
      }
      expect(h.spawnCalls).toHaveLength(0) // 前置拒绝零外呼
    } finally { h.close() }
  })

  test('body 非 JSON → 400 invalid_request', async () => {
    const h = await host(async () => ({ stdout: createOk, stderr: '', code: 0 }))
    try {
      const res = await h.post('tasks-create', '{not json')
      expect(res.status).toBe(400)
    } finally { h.close() }
  })

  test('跨源 origin → 403（同源 fence——写形 belt）', async () => {
    const h = await host(async () => ({ stdout: createOk, stderr: '', code: 0 }))
    try {
      const res = await h.post('tasks-create', { workspaceId: 'ws1', expectedRevision: 0, subject: 'x' }, 'http://evil.example')
      expect(res.status).toBe(403)
      expect(h.spawnCalls).toHaveLength(0)
    } finally { h.close() }
  })

  test('失败体分态映射（409 三形 / 404 / 403 / 503 / 502 + currentRevision 透传）', async () => {
    for (const [stdout, code, status, currentRevision] of [
      ['{"v":1,"error":"revision_conflict","current_revision":9}', 'revision_conflict', 409, 9],
      ['{"v":1,"error":"hook_rejected","message":"blocked"}', 'hook_rejected', 409, undefined],
      ['{"v":1,"error":"task_not_found"}', 'task_not_found', 404, undefined],
      ['{"v":1,"error":"scope_denied"}', 'scope_denied', 403, undefined],
      ['{"v":1,"error":"storage_error"}', 'storage_error', 503, undefined],
      ['', 'outcome_unknown', 502, undefined], // rc1 内部异常 = 已发起未知
      ['usage', 'invalid_request', 400, undefined], // rc2 参数失败
    ] as Array<[string, string, number, number | undefined]>) {
      const rc = code === 'outcome_unknown' ? 1 : code === 'invalid_request' && stdout === 'usage' ? 2 : 0
      const h = await host(async () => ({ stdout, stderr: '', code: rc }))
      try {
        const res = await h.post('tasks-update', { workspaceId: 'ws1', expectedRevision: 4, taskId: '7', patch: { status: 'completed' } })
        expect(res.status, code).toBe(status)
        const body = await res.json() as { state?: string; code?: string; currentRevision?: number }
        expect(body.state).toBe('error')
        expect(body.code).toBe(code)
        if (currentRevision !== undefined) expect(body.currentRevision).toBe(currentRevision) // 409 三值显文载荷
      } finally { h.close() }
    }
  })

  test('taskWrite 未挂载（0.1.41 宿主形）→ 503 unavailable（未发起分立）', async () => {
    const h = await host(async () => ({ stdout: createOk, stderr: '', code: 0 }), false)
    try {
      const res = await h.post('tasks-create', { workspaceId: 'ws1', expectedRevision: 0, subject: 'x' })
      expect(res.status).toBe(503)
      expect(((await res.json()) as { state?: string; code?: string }).code).toBe('unavailable')
      expect(h.spawnCalls).toHaveLength(0)
    } finally { h.close() }
  })
})
