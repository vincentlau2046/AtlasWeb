import type { PermissionCapabilities } from '../src/execution/permissionMode'
import { describe, test, expect, afterAll } from 'bun:test'
import { createHash } from 'node:crypto'
import { createExecutionRoutes, errorStatus } from '../src/execution/executionRoutes'
import { createExecutionUpstream } from '../src/execution/upstream'
import { createWorkspaceAuthorizer } from '../src/execution/workspaceAuth'
import { createHttpHost } from '../src/httpHost'
import { createLaunchAuth } from '../src/auth'
import { createSessionHost, type SessionHost } from '../src/sessionHost'
import { PermissionStateStore } from '../src/execution/permissionState'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir as osTmpdir } from 'node:os'

// Route fixtures have no project on disk. Resolve a model deterministically
// instead of consulting the developer's CLI and personal credentials.
function fixtureUpstream(options: Parameters<typeof createExecutionUpstream>[0]) {
  const upstream = createExecutionUpstream(options)
  upstream.queryModels = async () => ({
    state: 'ready', choices: [],
    effectiveDefault: { status: 'resolved', ref: 'fixture/model', source: 'user' },
  })
  return upstream
}

function makeEnv() {
  const auth0 = createWorkspaceAuthorizer()
  auth0.grantWorkspace('ws1', '/tmp/ws1')
  const upstream = fixtureUpstream({
    actorId: () => 'conn-1',
    workspaceDir: (id) => auth0.workspaceDir(id),
    runTurn: async () => 'completed',
  })
  return { workspaceAuth: auth0, upstream, routes: createExecutionRoutes({ upstream, workspaceAuth: auth0 }), bareUpstream: (): ReturnType<typeof createExecutionUpstream> => createExecutionUpstream({ actorId: () => 'conn-1', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' }) }
}

const submit = { v: 0, type: 'turn.submit', bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: '' }, payload: { submitId: 's1', text: 'hi' } }

describe('executionRoutes · E1/E2 host 侧预校验', () => {
  test('未授权 workspaceId → 403 workspaceNotGranted 且 upstream 零触达（E1）', async () => {
    const { routes } = makeEnv()
    const r = await routes.dispatch({ ...submit, bind: { workspaceId: 'nope', sessionId: 's', turnId: '' } } as never)
    expect(r.status).toBe(403)
    expect((r.body as { code?: string }).code).toBe('workspaceNotGranted')
  })

  test('bind 形态（空 sessionId / 缺 bind）→ 400 invalidBind 零触达（E2）', async () => {
    const { routes } = makeEnv()
    const r1 = await routes.dispatch({ ...submit, bind: { workspaceId: 'ws1', sessionId: '', turnId: '' } } as never)
    expect(r1.status).toBe(400)
    expect((r1.body as { code?: string }).code).toBe('invalidBind')
    const r2 = await routes.dispatch({ ...submit, bind: undefined } as never)
    expect(r2.status).toBe(400)
  })

  test('未知命令型 → 400 invalidCommand', async () => {
    const { routes } = makeEnv()
    const r = await routes.dispatch({ ...submit, type: 'evil.command' } as never)
    expect(r.status).toBe(400)
    expect((r.body as { code?: string }).code).toBe('invalidCommand')
  })

  test('授权命令 → 200 事件；errorStatus 映射表', async () => {
    const { routes } = makeEnv()
    const r = await routes.dispatch(submit as never)
    expect(r.status).toBe(200)
    expect((r.body as { type?: string }).type).toBe('turn.accepted')
    expect(errorStatus('invalidBind')).toBe(400)
    expect(errorStatus('notFound')).toBe(404)
    expect(errorStatus('approvalBindMismatch')).toBe(403)
    expect(errorStatus('alreadySettled')).toBe(409)
    expect(errorStatus('queueFull')).toBe(429)
    expect(errorStatus('resourceLimit')).toBe(429)
    expect(errorStatus('notImplemented')).toBe(501)
  })

  test('同一 upstream 注入第二 route set → 硬错（§7）', () => {
    const { bareUpstream } = makeEnv()
    const upstream = bareUpstream()
    createExecutionRoutes({ upstream, workspaceAuth: createWorkspaceAuthorizer() })
    expect(() => createExecutionRoutes({ upstream, workspaceAuth: createWorkspaceAuthorizer() })).toThrow(/already mounted/)
  })

  test('缺 workspaceAuth → 硬错', () => {
    const { bareUpstream } = makeEnv()
    expect(() => createExecutionRoutes({ upstream: bareUpstream(), workspaceAuth: undefined as never })).toThrow(/workspaceAuth authorizer is required/)
  })
})

// HTTP 面（E1 引擎零启动 + probe 连接级鉴权 + fence 生效）——真 server 腿。
function makeHttpHost(execution: boolean, opts?: {
  mcpPanel?: NonNullable<Parameters<typeof createHttpHost>[0]["execution"]>["mcpPanel"]
  cliGateway?: NonNullable<Parameters<typeof createHttpHost>[0]["execution"]>["cliGateway"]
  sessionCreator?: (input: { workspaceId: string; text: string; forkFromSessionId?: string }) => Promise<string>
  forkTargetInDomain?: (workspaceId: string, sessionId: string) => boolean | Promise<boolean>
  taskExecutionLaunch?: { setIntent: (sessionId: string, taskId: string, expectedRevision: number) => void }
  providerSettings?: NonNullable<Parameters<typeof createHttpHost>[0]["execution"]>["providerSettings"]
}) {
  const sessionHost: SessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/does-not-matter' }] })
  const auth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
  let executionOpt: Parameters<typeof createHttpHost>[0]['execution']
  if (execution) {
    const ws = createWorkspaceAuthorizer()
    ws.grantWorkspace('ws1', '/tmp/ws1')
    if (opts?.mcpPanel) ws.grantWorkspace('main', '/tmp/main')
    if (opts?.cliGateway) ws.grantWorkspace('main', '/tmp/main')
    const upstream = fixtureUpstream({
      actorId: () => 'conn-1',
      workspaceDir: (id) => ws.workspaceDir(id),
      runTurn: async () => 'completed',
      ...(opts?.sessionCreator !== undefined ? { sessionCreator: opts.sessionCreator } : {}),
    })
    executionOpt = {
      upstream,
      workspaceAuth: ws,
      ...(opts?.mcpPanel ? { mcpPanel: opts.mcpPanel } : {}),
      ...(opts?.cliGateway ? { cliGateway: opts.cliGateway } : {}),
      ...(opts?.forkTargetInDomain !== undefined ? { forkTargetInDomain: opts.forkTargetInDomain } : {}),
      ...(opts?.taskExecutionLaunch !== undefined ? { taskExecutionLaunch: opts.taskExecutionLaunch } : {}),
      ...(opts?.providerSettings !== undefined ? { providerSettings: opts.providerSettings } : {}),
    }
  }
  const server = createHttpHost({ sessionHost, auth, personal: !!opts?.mcpPanel, ...(executionOpt !== undefined ? { execution: executionOpt } : {}) })
  return new Promise<{ server: typeof server; port: number; cookie: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0
      const token = auth.issueLaunchToken()
      void fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } }).then(async (r) => {
        const setCookie = r.headers.get('set-cookie') ?? ''
        resolve({ server, port, cookie: setCookie.split(';')[0] ?? '' })
      })
    })
  })
}

const hosts: Array<{ close: () => void }> = []
afterAll(() => { hosts.forEach((h) => h.close()) })

describe('httpHost × execution（POST /execution/*）', () => {
  test('E1：未启用 → POST 全 404（零 upstream 构造面）', async () => {
    const { server, port, cookie } = await makeHttpHost(false)
    hosts.push({ close: () => server.close() })
    const r = await fetch(`http://127.0.0.1:${port}/execution/turn.submit`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(submit),
    })
    expect(r.status).toBe(404)
  })

  test('启用：probe 200 {enabled:true}；fence 仍全局（无 cookie → 401）', async () => {
    const { server, port, cookie } = await makeHttpHost(true)
    hosts.push({ close: () => server.close() })
    const base = `http://127.0.0.1:${port}`
    const probe = await fetch(`${base}/execution/probe`, { method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie } })
    expect(probe.status).toBe(200)
    expect(await probe.json()).toEqual({ enabled: true, supportedV: 0 })
    const noAuth = await fetch(`${base}/execution/probe`, { method: 'POST', headers: { host: `127.0.0.1:${port}` } })
    expect(noAuth.status).toBe(401)
  })

  test('启用：turn.submit 授权工作区 → 200 turn.accepted（全链穿通）', async () => {
    const { server, port, cookie } = await makeHttpHost(true)
    hosts.push({ close: () => server.close() })
    const r = await fetch(`http://127.0.0.1:${port}/execution/turn.submit`, {
      method: 'POST',
      headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ ...submit, payload: { submitId: 'e2e-leg-1', text: 'hi' } }),
    })
    expect(r.status).toBe(200)
    expect(((await r.json()) as { type?: string }).type).toBe('turn.accepted')
  })
})

// W-DLV-1 T1 v1.2/v1.3 类型钉（工单 @7139bce/@f37d283 折入）：/execution/sessions
// 拆包面 fail-closed——原语 JSON body → 400（'in' TypeError → 500 禁形）；
// forkFromSessionId 键在场裸值透传（非 string 静默降 undefined = 200 假新
// 会话缺口）→ route 类型钉 400。
describe('格 5 v1.3: /execution/sessions 拆包 fail-closed', () => {
  const postSessions = async (body: unknown) => {
    let creatorTouches = 0
    const { server, port, cookie } = await makeHttpHost(true, {
      sessionCreator: async () => { creatorTouches += 1; return 'made-1' },
      forkTargetInDomain: () => true,
    })
    hosts.push({ close: () => server.close() })
    const r = await fetch(`http://127.0.0.1:${port}/execution/sessions`, {
      method: 'POST',
      headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
    return { status: r.status, json: (await r.json()) as { code?: string; sessionId?: string }, touches: () => creatorTouches }
  }

  test('原语 body（字符串/数值 JSON）→ 400 invalidRequest（plain-object guard）', async () => {
    const s = await postSessions('"just a string"')
    expect(s.status).toBe(400)
    expect(s.json.code).toBe('invalidRequest')
    const n = await postSessions('42')
    expect(n.status).toBe(400)
    expect(n.json.code).toBe('invalidRequest')
  })

  test('forkFromSessionId 键在场非 string（number）→ 400 零触达（非 string 静默降 undefined 禁形）', async () => {
    const r = await postSessions({ workspaceId: 'ws1', text: 'hi', forkFromSessionId: 42 })
    expect(r.status).toBe(400)
    expect(r.json.code).toBe('invalidRequest')
    expect(r.touches()).toBe(0)
  })

  test('W2-T3 POST /execution/permission-mode：cookie 凭据 actor 确认 200 + store 落盘（端点接线）', async () => {
    const dir = mkdtempSync(join(osTmpdir(), 'w2-endpoint-'))
    try {
      const store = new PermissionStateStore(dir)
      // 经 makeHttpHost 接线端点（executionOpt 组装含 store——组合根同形）
      const ws = createWorkspaceAuthorizer()
      ws.grantWorkspace('ws1', '/tmp/ws1')
      const upstream = fixtureUpstream({ actorId: () => 'conn-1', workspaceDir: (id) => ws.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.bypassAvailable = async () => true
      upstream.permissionCapabilities = async (workspaceId): Promise<PermissionCapabilities> => ({ workspaceId, auto: true, bypass: true, model: 'm1', rules: false })
      const auth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
      const host = createHttpHost({ sessionHost: createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/does-not-matter' }] }), auth, execution: { upstream, workspaceAuth: ws, permissionState: store } })
      hosts.push(host)
      const port = await new Promise<number>((resolve) => {
        host.listen(0, '127.0.0.1', () => {
          const addr = host.address()
          resolve(typeof addr === 'object' && addr !== null ? addr.port : 0)
        })
      })
      const token = auth.issueLaunchToken()
      const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
      const cookie = (redeem.headers.get('set-cookie') ?? '').split(';')[0]
      const origin = `http://127.0.0.1:${port}`
      const post = async (body: unknown, withCookie = true) => fetch(`${origin}/execution/permission-mode`, {
        method: 'POST', headers: { host: `127.0.0.1:${port}`, ...(withCookie ? { cookie } : {}), 'content-type': 'application/json', origin },
        body: JSON.stringify(body),
      })
      const ok = await post({ workspaceId: 'ws1', sessionKey: 'draft-1', mode: 'bypassPermissions', confirmed: true })
      expect(ok.status).toBe(200)
      const okBody = await ok.json() as { mode?: string; revision?: number; bypassAuthorized?: boolean }
      expect(okBody.mode).toBe('bypassPermissions')
      expect(okBody.revision).toBeGreaterThanOrEqual(1)
      // store 落盘以 cookie 凭据指纹为 actor（端点派生 = credentialActor 同源）
      const keys = Object.keys(JSON.parse(readFileSync(join(dir, 'permission-state.json'), 'utf8')))
      expect(keys.length).toBe(1)
      expect(keys[0].startsWith('["'), '键 = JSON 数组编码（actor 在首元）').toBe(true)
      // 无 cookie → 401（auth fence 前置 fail-closed；有效凭据非本机 origin
      // = 端点内 403 localConfirmationRequired 同向）。
      const anon = await post({ workspaceId: 'ws1', sessionKey: 'draft-1', mode: 'bypassPermissions', confirmed: true }, false)
      expect([401, 403]).toContain(anon.status)
      rmSync(dir, { recursive: true, force: true })
    } finally { /* hosts 清理由 afterAll */ }
  })

  test('W2-T7 GET /execution/permission-mode echo：宿主授权态字段（revision/bypassAuthorized）随 store 在场', async () => {
    const dir = mkdtempSync(join(osTmpdir(), 'w2-echo-'))
    try {
      const store = new PermissionStateStore(dir)
      const ws = createWorkspaceAuthorizer()
      ws.grantWorkspace('ws1', '/tmp/ws1')
      const upstream = fixtureUpstream({ actorId: () => 'conn-1', workspaceDir: (id) => ws.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.bypassAvailable = async () => true
      upstream.permissionCapabilities = async (workspaceId): Promise<PermissionCapabilities> => ({ workspaceId, auto: true, bypass: true, model: 'm1', rules: false })
      const auth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
      const host = createHttpHost({ sessionHost: createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/does-not-matter' }] }), auth, execution: { upstream, workspaceAuth: ws, permissionState: store } })
      hosts.push(host)
      const port = await new Promise<number>((resolve) => {
        host.listen(0, '127.0.0.1', () => {
          const addr = host.address()
          resolve(typeof addr === 'object' && addr !== null ? addr.port : 0)
        })
      })
      const token = auth.issueLaunchToken()
      const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
      const cookie = (redeem.headers.get('set-cookie') ?? '').split(';')[0]
      const origin = `http://127.0.0.1:${port}`
      const confirm = await fetch(`${origin}/execution/permission-mode`, {
        method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin },
        body: JSON.stringify({ workspaceId: 'ws1', sessionKey: 'sess-1', mode: 'bypassPermissions', confirmed: true }),
      })
      expect(confirm.status).toBe(200)
      const get = async (sessionId: string) => fetch(`${origin}/execution/permission-mode?workspaceId=ws1&sessionId=${encodeURIComponent(sessionId)}`,
        { headers: { host: `127.0.0.1:${port}`, cookie } })
      // 确认过的会话：echo 在场 revision + bypassAuthorized（客户端 hydrate
      // 版本柄——刷新续接后 bypass 提交仍携版本；revision 非密钥，提交门仍
      // 逐命令对表 409 兜底）。
      const bound = await (await get('sess-1')).json() as { revision?: number; bypassAuthorized?: boolean }
      expect(typeof bound.revision, '确认后 echo 在场 revision（hydrate 版本柄）').toBe('number')
      expect(bound.bypassAuthorized).toBe(true)
      // 零授权态会话：revision 字段缺席（零杜撰）+ bypassAuthorized false。
      const stranger = await (await get('sess-none')).json() as { revision?: unknown; bypassAuthorized?: unknown }
      expect(stranger.revision, '零授权态 → revision 缺席').toBeUndefined()
      expect(stranger.bypassAuthorized).toBe(false)
      rmSync(dir, { recursive: true, force: true })
    } finally { /* hosts 清理由 afterAll */ }
  })

  test('W2-T7 POST /execution/sessions：draftKey/authorizationRevision 拆包 + 请求 actor 同源（cookie 全链）', async () => {
    const dir = mkdtempSync(join(osTmpdir(), 'w2-chain-'))
    try {
      const store = new PermissionStateStore(dir)
      const ws = createWorkspaceAuthorizer()
      ws.grantWorkspace('ws1', '/tmp/ws1')
      const upstream = fixtureUpstream({ actorId: () => 'conn-1', workspaceDir: (id) => ws.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.bypassAvailable = async () => true
      upstream.permissionCapabilities = async (workspaceId): Promise<PermissionCapabilities> => ({ workspaceId, auto: true, bypass: true, model: 'm1', rules: false })
      upstream.createSession = async () => ({ sessionId: 'made-' + Math.random().toString(36).slice(2, 8) })
      const auth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
      const host = createHttpHost({ sessionHost: createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/does-not-matter' }] }), auth, execution: { upstream, workspaceAuth: ws, permissionState: store } })
      hosts.push(host)
      const port = await new Promise<number>((resolve) => {
        host.listen(0, '127.0.0.1', () => {
          const addr = host.address()
          resolve(typeof addr === 'object' && addr !== null ? addr.port : 0)
        })
      })
      const token = auth.issueLaunchToken()
      const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
      const cookie = (redeem.headers.get('set-cookie') ?? '').split(';')[0]
      const origin = `http://127.0.0.1:${port}`
      const headers = { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin }
      const confirm = await fetch(`${origin}/execution/permission-mode`, {
        method: 'POST', headers, body: JSON.stringify({ workspaceId: 'ws1', sessionKey: 'draft-9', mode: 'bypassPermissions', confirmed: true }),
      })
      expect(confirm.status).toBe(200)
      const rev = ((await confirm.json()) as { revision: number }).revision
      // settle 窗全链：createSession 携草稿引用 + 版本 → 端点拆包透传 +
      // 请求 actor（cookie 凭据指纹）对表 → 引擎以 bypass 启动（非 default）。
      const create = await fetch(`${origin}/execution/sessions`, {
        method: 'POST', headers, body: JSON.stringify({ workspaceId: 'ws1', text: 'hi', permissionMode: 'bypassPermissions', bypassConfirmed: true, draftKey: 'draft-9', authorizationRevision: rev }),
      })
      expect(create.status).toBe(200)
      expect(((await create.json()) as { permission?: { applied?: string } }).permission?.applied,
        '端点拆包 draftKey/revision + 请求 actor 同源 → bypass 启动').toBe('bypassPermissions')
      const storeJson = JSON.parse(readFileSync(join(dir, 'permission-state.json'), 'utf8')) as Record<string, { bypassAuthorized?: boolean }>
      const draftEntry = Object.entries(storeJson).find(([k]) => k.endsWith(',"draft-9"]'))
      expect(draftEntry?.[1]?.bypassAuthorized, '草稿键单次转移消费（bypass 授权清零）').toBe(false)
      // 零草稿引用形 → fail-closed default（照开 + 明示）。
      const plain = await fetch(`${origin}/execution/sessions`, {
        method: 'POST', headers, body: JSON.stringify({ workspaceId: 'ws1', text: 'hi', permissionMode: 'bypassPermissions', bypassConfirmed: true }),
      })
      expect(plain.status).toBe(200)
      expect(((await plain.json()) as { permission?: { applied?: string } }).permission?.applied).toBe('default')
      rmSync(dir, { recursive: true, force: true })
    } finally { /* hosts 清理由 afterAll */ }
  })

  test('forkFromSessionId 合法 string 仍 200 {sessionId, permission}（修形 A 0.1.158：kernel 预派 uuid 形）', async () => {
    const r = await postSessions({ workspaceId: 'ws1', text: 'hi', forkFromSessionId: 'parent-ok' })
    expect(r.status).toBe(200)
    const body = r.json as { sessionId?: string; permission?: { applied?: string } }
    expect(body.permission).toEqual({ applied: 'default' })
    expect(body.sessionId, 'kernel 预派 uuid 形（startSession 全链）').toMatch(/^[0-9a-f-]{36}$/)
  })

  test('d1-fix A 形复用：fork 首轮走 startSession（kernel runTurn 全链）——upstream.startSession 携 forkFrom 调用 + 200 {sessionId}', async () => {
    const calls: Array<{ ws: string; text: string; mode: string; fork?: string }> = []
    const auth0 = createWorkspaceAuthorizer()
    auth0.grantWorkspace('ws1', '/tmp/ws1')
    const upstream = fixtureUpstream({ actorId: () => 'conn-1', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
    upstream.startSession = async (workspaceId, text, _model, mode, forkFromSessionId) => {
      calls.push({ ws: workspaceId, text, mode: mode ?? 'default', fork: forkFromSessionId })
      return { sessionId: 'fork-made-1' }
    }
    const routes = createExecutionRoutes({ upstream, workspaceAuth: auth0, forkTargetInDomain: () => true })
    const r = await routes.createSession('ws1', 'hi', 'parent-ok', undefined, false, undefined, undefined, undefined, undefined, false)
    expect(r.status).toBe(200)
    expect((r.body as { sessionId?: string }).sessionId).toBe('fork-made-1')
    expect(calls, 'fork 分支走 startSession（kernel 全链——审批卡接通）').toEqual([
      { ws: 'ws1', text: 'hi', mode: 'default', fork: 'parent-ok' },
    ])
  })

})

// W-USE-1 格 5（④ 新建会话）：POST /execution/sessions 新会话创建路由。
// host 侧预校验同族（workspace 授权对表 + text 非空）；execution off = 404
// 同族（工单字面）；成功 → 200 {sessionId}（result JSON session_id 回读形）。
describe('格 5: routes.createSession（POST /execution/sessions）', () => {
  const makeEnvG5 = (creator?: (input: { workspaceId: string; text: string }) => Promise<string>) => {
    const auth0 = createWorkspaceAuthorizer()
    auth0.grantWorkspace('ws1', '/tmp/ws1')
    const upstream = fixtureUpstream({
      actorId: () => 'conn-1',
      workspaceDir: (id) => auth0.workspaceDir(id),
      runTurn: async () => 'completed',
      ...(creator !== undefined ? { sessionCreator: creator } : {}),
    })
    return { workspaceAuth: auth0, upstream, routes: createExecutionRoutes({ upstream, workspaceAuth: auth0 }) }
  }

  test('未授权 workspace → 403 workspaceNotGranted 且 upstream 零触达（E1 同族）', async () => {
    let touched = false
    const { routes } = makeEnvG5(async () => { touched = true; return 'x' })
    const r = await routes.createSession('nope', 'hi')
    expect(r.status).toBe(403)
    expect((r.body as { code?: string }).code).toBe('workspaceNotGranted')
    expect(touched).toBe(false)
  })

  test('text 空/非字符串 → 400 invalidPayload（首发 turn 必携文本）', async () => {
    let touched = false
    const { routes } = makeEnvG5(async () => { touched = true; return 'x' })
    const r1 = await routes.createSession('ws1', '')
    expect(r1.status).toBe(400)
    expect((r1.body as { code?: string }).code).toBe('invalidPayload')
    const r2 = await routes.createSession('ws1', '   ')
    expect(r2.status).toBe(400)
    const r3 = await routes.createSession('ws1', undefined as never)
    expect(r3.status).toBe(400)
    expect(touched).toBe(false)
  })

  test('成功 → 200 {sessionId}（sessionCreator 回读形）', async () => {
    const { routes } = makeEnvG5(async (input) => `made-${input.text}`)
    const r = await routes.createSession('ws1', 'hi')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ sessionId: 'made-hi', permission: { requested: undefined, applied: 'default' } })
  })

  test('upstream.createSession 抛（引擎失败）→ 502 engineSessionCreateFailed（消息透传）', async () => {
    const { routes } = makeEnvG5(async () => { throw new Error('engine session creation failed: exit 1') })
    const r = await routes.createSession('ws1', 'hi')
    expect(r.status).toBe(502)
    expect((r.body as { code?: string }).code).toBe('engineSessionCreateFailed')
    expect((r.body as { message?: string }).message).toContain('exit 1')
  })
})

describe('格 5: httpHost × POST /execution/sessions 路由面', () => {
  test('execution off → POST /execution/sessions 404（404 同族，零 upstream 构造）', async () => {
    const { server, port, cookie } = await makeHttpHost(false)
    hosts.push({ close: () => server.close() })
    const r = await fetch(`http://127.0.0.1:${port}/execution/sessions`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ workspaceId: 'ws1', text: 'hi' }),
    })
    expect(r.status).toBe(404)
  })

  test('on：授权 ws + text → 200 {sessionId}；未授权 ws → 403；空 text → 400', async () => {
    const sessionHost: SessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/does-not-matter' }] })
    const auth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
    const ws = createWorkspaceAuthorizer()
    ws.grantWorkspace('ws1', '/tmp/ws1')
    const upstream = fixtureUpstream({
      actorId: () => 'conn-1',
      workspaceDir: (id) => ws.workspaceDir(id),
      runTurn: async () => 'completed',
      sessionCreator: async (input) => `made-${input.text}`,
    })
    const server = createHttpHost({ sessionHost, auth, execution: { upstream, workspaceAuth: ws } })
    hosts.push({ close: () => server.close() })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const addr = server.address()
    const port = typeof addr === 'object' && addr !== null ? addr.port : 0
    const token = auth.issueLaunchToken()
    const redeem = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
    const cookie = (redeem.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const base = `http://127.0.0.1:${port}`
    const post = (body: unknown): Promise<Response> => fetch(`${base}/execution/sessions`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const ok = await post({ workspaceId: 'ws1', text: '首发' })
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ sessionId: 'made-首发', permission: { requested: undefined, applied: 'default' } })
    const denied = await post({ workspaceId: 'nope', text: 'hi' })
    expect(denied.status).toBe(403)
    const bad = await post({ workspaceId: 'ws1', text: '' })
    expect(bad.status).toBe(400)
  })
})


test('MCP inventory and explicit probe use distinct, workspace-authorized routes', async () => {
  const calls: unknown[][] = []
  const { server, cookie, port } = await makeHttpHost(true, { mcpPanel: {
    async inventory(cwd) {
      calls.push(['inventory', cwd])
      return [{ id: 'one', name: 'Fixture', revision: 'rev1', scope: 'project', transport: 'stdio', enabled: true }]
    },
    async probe(cwd, id, revision) {
      calls.push(['probe', cwd, id, revision])
      return { status: 'connected', tools: ['fixture_tool'] }
    },
  } })
  hosts.push(server)
  const origin = 'http://127.0.0.1:' + port
  const post = (route: string, body: object, authorizedOrigin = true) => fetch(origin + '/execution/' + route, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json', ...(authorizedOrigin ? { origin } : {}) },
    body: JSON.stringify(body),
  })
  const inventory = await post('mcp-inventory', { workspaceId: 'main' })
  expect(inventory.status).toBe(200)
  expect(await inventory.json()).toMatchObject({ canProbe: true })
  expect(calls).toEqual([['inventory', '/tmp/main']])
  const target = { workspaceId: 'main', id: 'one', revision: 'rev1' }
  expect((await post('mcp-probe', target)).status).toBe(400)
  expect((await post('mcp-probe', { ...target, confirmed: true }, false)).status).toBe(403)
  expect((await post('mcp-probe', { ...target, workspaceId: 'unknown', confirmed: true })).status).toBe(403)
  expect((await post('mcp-probe', { ...target, id: '--flag', confirmed: true })).status).toBe(400)
  expect(calls).toHaveLength(1)
  const probe = await post('mcp-probe', { ...target, confirmed: true })
  expect(probe.status).toBe(200)
  expect(await probe.json()).toEqual({ status: 'connected', tools: ['fixture_tool'] })
  expect(calls).toEqual([['inventory', '/tmp/main'], ['probe', '/tmp/main', 'one', 'rev1']])
})

test('不可核验的命令无法经旧客户端批准，仍可拒绝', async () => {
  const workspaceAuth = createWorkspaceAuthorizer()
  workspaceAuth.grantWorkspace('ws1', '/tmp/ws1')
  const upstream = fixtureUpstream({
    actorId: () => 'conn-1',
    workspaceDir: id => workspaceAuth.workspaceDir(id),
    runTurn: async deps => {
      await deps.requestApproval({ toolName: 'Bash', actionDigest: {} })
      return 'completed'
    },
  })
  const routes = createExecutionRoutes({ upstream, workspaceAuth })
  await routes.dispatch(submit as never)
  const event = routes.pendingSnapshot('ws1', 'sess1')[0]
  if (event?.type !== 'approval.requested') throw Error('missing approval')
  const decide = (decision: string) => routes.dispatch({
    v: 0, type: 'approval.decide', bind: event.bind,
    payload: { approvalId: event.payload.approvalId, decision },
  } as never)
  expect((await decide('approved')).status).toBe(403)
  expect(routes.pendingSnapshot('ws1', 'sess1')).toHaveLength(1)
  expect((await decide('denied')).status).toBe(200)
  expect(routes.pendingSnapshot('ws1', 'sess1')).toHaveLength(0)
})

test('完整预览按当前待批的工作区、会话和回合读取，结算后删除访问', async () => {
  const workspaceAuth = createWorkspaceAuthorizer()
  workspaceAuth.grantWorkspace('ws1', '/tmp/ws1')
  const upstream = fixtureUpstream({
    actorId: () => 'conn-1',
    workspaceDir: id => workspaceAuth.workspaceDir(id),
    runTurn: async deps => {
      await deps.requestApproval({ toolName: 'Bash', actionDigest: { previewRef: 'ref' } })
      return 'completed'
    },
  })
  upstream.pendingPreview = (ws, session, _turn, ref) =>
    ws === 'ws1' && session === 'sess1' && ref === 'ref' ? { command: 'echo preview-fixture', canApprove: true } : undefined
  const routes = createExecutionRoutes({ upstream, workspaceAuth })
  await routes.dispatch(submit as never)
  const event = routes.pendingSnapshot('ws1', 'sess1')[0]
  if (event?.type !== 'approval.requested') throw Error('missing approval')
  const id = event.payload.approvalId
  expect(JSON.stringify(event)).not.toContain('echo preview-fixture')
  expect(routes.approvalPreview('ws1', 'sess1', id)?.command).toBe('echo preview-fixture')
  expect(routes.approvalPreview('ws1', 'another-session', id)).toBeUndefined()
  expect(routes.approvalPreview('ws1', 'sess1', id, 'another-turn')).toBeUndefined()
  expect((await routes.dispatch({ v: 0, type: 'approval.decide', bind: event.bind,
    payload: { approvalId: id, decision: 'approved' } } as never)).status).toBe(200)
  expect(routes.approvalPreview('ws1', 'sess1', id)).toBeUndefined()
})

test('权限选项由宿主验证，非本机、未确认和不支持的模式不入队', async () => {
  const workspaceAuth = createWorkspaceAuthorizer()
  workspaceAuth.grantWorkspace('ws1', '/tmp/ws1')
  const upstream = fixtureUpstream({
    actorId: () => 'conn-1',
    workspaceDir: id => workspaceAuth.workspaceDir(id),
    runTurn: async () => 'completed',
  })
  upstream.bypassAvailable = async () => true
  const modes: string[] = []
  const dispatch = upstream.handleSubmit!
  upstream.handleSubmit = (command, mode) => {
    modes.push(mode)
    expect(command.payload).not.toHaveProperty('permissionMode')
    expect(command.payload).not.toHaveProperty('bypassConfirmed')
    return dispatch(command, mode)
  }
  const routes = createExecutionRoutes({ workspaceAuth, upstream })
  const push = (permissionMode: string, bypassConfirmed: boolean, local: boolean) =>
    routes.dispatch({ ...submit, payload: { ...submit.payload, permissionMode, bypassConfirmed } } as never, local)
  expect((await push('auto', true, true)).status).toBe(400)
  expect((await push('bypassPermissions', true, false)).status).toBe(400)
  expect((await push('bypassPermissions', false, true)).status).toBe(400)
  // W2-T2 fail-closed（安全复审 2026-12-21）：store 未接线 = bypass 一律拒
  //（客户端单一布尔值不能授予持续 Bypass——旧 T06-B 过渡形退役）。
  expect((await push('bypassPermissions', true, true)).status).toBe(400)
  expect(((await push('bypassPermissions', true, true)).body as { message?: string }).message).toContain('未接线')
  // W2 契约形：store 接线 + 宿主确认 + 授权版本随提交 → 200。
  const cfgDir = mkdtempSync(join(osTmpdir(), 'w2-routes-'))
  const store = new PermissionStateStore(cfgDir)
  const upstream2 = createExecutionUpstream({ actorId: () => 'conn-1', workspaceDir: id => workspaceAuth.workspaceDir(id), runTurn: async () => 'completed' })
  upstream2.bypassAvailable = async () => true
  upstream2.queryModels = async () => ({ state: 'ready', choices: [], effectiveDefault: { status: 'resolved', ref: 'fixture/model', source: 'user' } })
  upstream2.permissionCapabilities = async (workspaceId): Promise<PermissionCapabilities> => ({ workspaceId, auto: true, bypass: true, model: 'm1', rules: false })
  const handleSubmit2 = upstream2.handleSubmit!
  upstream2.handleSubmit = (command, mode) => { modes.push(mode); return handleSubmit2(command, mode) }
  const w2Routes = createExecutionRoutes({ workspaceAuth, upstream: upstream2, permissionState: store, actorId: () => 'conn-1' })
  const confirm = await w2Routes.confirmPermissionMode('conn-1', 'ws1', 'sess1', 'bypassPermissions', true)
  expect(confirm.status).toBe(200)
  const revision = (confirm.body as { revision: number }).revision
  const w2Push = (authorizationRevision: number) =>
    w2Routes.dispatch({ ...submit, payload: { ...submit.payload, permissionMode: 'bypassPermissions', bypassConfirmed: true, authorizationRevision } } as never, true)
  expect((await w2Push(revision)).status).toBe(200)
  expect(modes).toEqual(['bypassPermissions'])
  rmSync(cfgDir, { recursive: true, force: true })
  routes.dispose()
  w2Routes.dispose()
})

// ---- W43b planArm 投影（approval-preview 同守卫链复用）-----------------------
describe('W43b planArm：同守卫链复用（卡 2）', () => {
  const sha256hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex')

  test('计划视图按活动绑定取回（session/turn/结算域）+ 非计划臂 undefined + ordinary 面零回归', async () => {
    const workspaceAuth = createWorkspaceAuthorizer()
    workspaceAuth.grantWorkspace('ws1', '/tmp/ws1')
    const content = 'W43 路由计划正文'
    const view = { kind: 'plan', digestState: 'complete', contentState: 'complete', content, version: sha256hex(content), canApprove: true } as const
    const previews: Record<string, unknown> = {
      'ref-plan': { reason: 'ordinary_ask', plan: view, canApprove: true },
      'ref-cmd': { command: 'echo cmd-preview', canApprove: true },
    }
    const refs = ['ref-plan', 'ref-cmd']
    let i = 0
    const upstream = fixtureUpstream({
      actorId: () => 'conn-1',
      workspaceDir: id => workspaceAuth.workspaceDir(id),
      runTurn: async deps => {
        await deps.requestApproval({ toolName: 'ExitPlanMode', actionDigest: { previewRef: refs[i++] } })
        return 'completed'
      },
    })
    upstream.pendingPreview = (_ws, _session, _turn, ref) => previews[ref] as never
    const routes = createExecutionRoutes({ upstream, workspaceAuth })
    // turn 1：计划臂 pending
    await routes.dispatch(submit as never)
    const ev1 = routes.pendingSnapshot('ws1', 'sess1')[0]
    if (ev1?.type !== 'approval.requested') throw Error('missing plan approval')
    const id1 = (ev1.payload as { approvalId: string }).approvalId
    expect(routes.planArm('ws1', 'sess1', id1)).toEqual(view)
    expect(routes.planArm('ws1', 'another-session', id1)).toBeUndefined() // 会话绑定
    expect(routes.planArm('ws1', 'sess1', id1, 'another-turn')).toBeUndefined() // 回合绑定
    expect(routes.planArm('nope', 'sess1', id1)).toBeUndefined() // 未授权域
    // 结算 → 活动校验失效（正文取回随 pending 亡）
    await routes.dispatch({ v: 0, type: 'approval.decide', bind: ev1.bind, payload: { approvalId: id1, decision: 'approved' } } as never)
    expect(routes.planArm('ws1', 'sess1', id1)).toBeUndefined()
    // turn 2：非计划臂（command 形）→ planArm undefined，ordinary preview 零回归
    await routes.dispatch({ ...submit, payload: { submitId: 's2', text: 'x' } } as never)
    const ev2 = routes.pendingSnapshot('ws1', 'sess1')[0]
    if (ev2?.type !== 'approval.requested') throw Error('missing cmd approval')
    const id2 = (ev2.payload as { approvalId: string }).approvalId
    expect(routes.planArm('ws1', 'sess1', id2)).toBeUndefined()
    expect(routes.approvalPreview('ws1', 'sess1', id2)?.command).toBe('echo cmd-preview')
  })
})

// —— W-0144 CE2 卡 4 前置：任务执行意图登记面（POST /execution/
// task-execution-launch——组合根写面闭包注入；形校验 + 域检 + 直证）。
describe('W-0144 CE2: POST /execution/task-execution-launch 意图面', () => {
  async function makeWithLaunchSpy() {
    const seen: Array<Record<string, unknown>> = []
    const { server, port, cookie } = await makeHttpHost(true, {
      taskExecutionLaunch: {
        setIntent: (sessionId: string, taskId: string, expectedRevision: number) => { seen.push({ sessionId, taskId, expectedRevision }) },
      },
    })
    hosts.push({ close: () => server.close() })
    return { server, port, cookie, seen }
  }

  test('形校验：sessionId/taskId 缺失或 expectedRevision 非负整数 → 400 invalidRequest（零写面触达）', async () => {
    const { port, cookie, seen } = await makeWithLaunchSpy()
    const origin = `http://127.0.0.1:${port}`
    const base = `${origin}/execution/task-execution-launch`
    // 域检先于形校验（approval-save 先例形）——形腿带授权 ws。
    for (const body of [{ workspaceId: 'ws1' }, { workspaceId: 'ws1', sessionId: 's1' }, { workspaceId: 'ws1', sessionId: 's1', taskId: '' }, { workspaceId: 'ws1', sessionId: 's1', taskId: '7', expectedRevision: -1 }, { workspaceId: 'ws1', sessionId: 's1', taskId: '7', expectedRevision: 1.5 }]) {
      const r = await fetch(base, { method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin }, body: JSON.stringify(body) })
      expect(r.status).toBe(400)
    }
    expect(seen).toEqual([])
  })

  test('域检：未授权工作区 → 403 workspaceNotGranted（写面零触达）', async () => {
    const { port, cookie, seen } = await makeWithLaunchSpy()
    const origin = `http://127.0.0.1:${port}`
    const r = await fetch(`${origin}/execution/task-execution-launch`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin },
      body: JSON.stringify({ workspaceId: 'ws-unknown', sessionId: 's1', taskId: '7', expectedRevision: 2 }),
    })
    expect(r.status).toBe(403)
    expect(seen).toEqual([])
  })

  test('合法形 → 200 {ok:true} + 写面直证（sessionId/taskId/expectedRevision 逐字）', async () => {
    const { port, cookie, seen } = await makeWithLaunchSpy()
    const origin = `http://127.0.0.1:${port}`
    const r = await fetch(`${origin}/execution/task-execution-launch`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin },
      body: JSON.stringify({ workspaceId: 'ws1', sessionId: 'sess-1', taskId: '7', expectedRevision: 2 }),
    })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true })
    expect(seen).toEqual([{ sessionId: 'sess-1', taskId: '7', expectedRevision: 2 }])
  })
})

describe('W45 卡 1 CS1: POST /execution/provider-read view 透传 + 整面失败业务形', () => {
  test('整面失败 → 200 {status:"unavailable"}（消费分立态非基础设施故障——裁 A；写面仍 503）', async () => {
    const reject: NonNullable<Parameters<typeof createHttpHost>[0]["execution"]>["providerSettings"] = async (action) => {
      if (action === 'read') throw new Error('Provider settings unavailable')
      throw new Error('Provider settings unavailable')
    }
    const { server, port, cookie } = await makeHttpHost(true, { providerSettings: reject })
    hosts.push({ close: () => server.close() })
    const origin = `http://127.0.0.1:${port}`
    const r = await fetch(`${origin}/execution/provider-read`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin },
      body: JSON.stringify({ workspaceId: 'ws1' }),
    })
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ status: 'unavailable' })
    const w = await fetch(`${origin}/execution/provider-update`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin },
      body: JSON.stringify({ workspaceId: 'ws1', input: { revision: 'r1', provider: { id: 'p' } } }),
    })
    expect(w.status).toBe(403) // harness editable 门先行（project 态缺席）——写面 503 形属 editable=true 真件域；本 leg 钉 read(200 业务形)≠write 分立不对称
  })

  test('view 成功透传（含 view 字段 + editable）——基座守恒', async () => {
    const stub: NonNullable<Parameters<typeof createHttpHost>[0]["execution"]>["providerSettings"] = async () => ({
      status: 'ok', revision: 'r1', providers: [], roles: [],
      view: { cwd_realpath: '/tmp/ws1', default_model_ref: null, default_model_source: null, providers: [], settings_file_errors: [{ source: 'user', code: 'corrupt' }] },
    })
    const { server, port, cookie } = await makeHttpHost(true, { providerSettings: stub })
    hosts.push({ close: () => server.close() })
    const origin = `http://127.0.0.1:${port}`
    const r = await fetch(`${origin}/execution/provider-read`, {
      method: 'POST', headers: { host: `127.0.0.1:${port}`, cookie, 'content-type': 'application/json', origin },
      body: JSON.stringify({ workspaceId: 'ws1' }),
    })
    expect(r.status).toBe(200)
    const j = await r.json() as Record<string, unknown>
    expect(j.editable).toBe(false) // harness project 态缺席——editable 透传面由 spread 恒保证，真值腿属 UI 域
    expect(j.status).toBe('ok')
    expect(j.view).toEqual({ cwd_realpath: '/tmp/ws1', default_model_ref: null, default_model_source: null, providers: [], settings_file_errors: [{ source: 'user', code: 'corrupt' }] })
  })
})

test('W47 T1 projcli 网关路由：workspace 门/变更 origin 门/outcome 映射/零旁路', async () => {
  const calls: unknown[][] = []
  const { server, cookie, port } = await makeHttpHost(true, { cliGateway: {
    async call(req) {
      calls.push([req.domain, req.verb, req.cwd])
      if (req.domain === 'changes') return { kind: 'business-error', value: { v: 1, error: 'not_git_repo' } }
      if (req.domain === 'context') return { kind: 'cli-error', retryable: true, message: 'CLI unavailable' }
      if (req.domain === 'goal') return { kind: 'cli-error', retryable: false, message: 'unsupported' }
      if (req.domain === 'memory') return { kind: 'invalid-request', message: 'bad input' }
      return { kind: 'ok', value: { v: 1, items: [] } }
    },
  } })
  hosts.push(server)
  const origin = 'http://127.0.0.1:' + port
  const post = (body: object, authorizedOrigin = true): Promise<Response> => fetch(origin + '/execution/projcli', {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json', ...(authorizedOrigin ? { origin } : {}) },
    body: JSON.stringify(body),
  })
  // 未授权 workspace → 403 零触达
  expect((await post({ workspaceId: 'nope', domain: 'changes', verb: 'list' })).status).toBe(403)
  expect(calls).toHaveLength(0)
  // 读面 ok → 200 透传
  const ok = await post({ workspaceId: 'main', domain: 'checkpoints', verb: 'list' })
  expect(ok.status).toBe(200)
  expect(await ok.json()).toEqual({ v: 1, items: [] })
  // 业务错误（rc0 error 字段）→ 200 结构化（D6 业务形）
  const biz = await post({ workspaceId: 'main', domain: 'changes', verb: 'list' })
  expect(biz.status).toBe(200)
  expect(await biz.json()).toEqual({ v: 1, error: 'not_git_repo' })
  // rc1 → 503 retryable；rc2 → 400 硬错
  expect((await post({ workspaceId: 'main', domain: 'context', verb: 'read' })).status).toBe(503)
  expect((await post({ workspaceId: 'main', domain: 'goal', verb: 'read', sessionId: '11111111-1111-4111-8111-111111111111' })).status).toBe(400)
  // invalid-request → 400
  expect((await post({ workspaceId: 'main', domain: 'memory', verb: 'create', scope: 'project' })).status).toBe(400)
  // 变更族（restore/memory mutate）origin 门：非 loopback origin → 403 零触达
  const before = calls.length
  expect((await post({ workspaceId: 'main', domain: 'checkpoints', verb: 'restore', checkpointId: '11111111-1111-4111-8111-111111111111', input: { confirmed: true, expected_current_sha256: {} } }, false)).status).toBe(403)
  expect((await post({ workspaceId: 'main', domain: 'memory', verb: 'create', scope: 'project', input: { path: 'a.md', content: 'x', confirmed: true } }, false)).status).toBe(403)
  expect(calls.length).toBe(before)
  // 变更族 loopback 内 → 触达
  expect((await post({ workspaceId: 'main', domain: 'memory', verb: 'create', scope: 'project', input: { path: 'a.md', content: 'x', confirmed: true } })).status).toBe(400)
  expect(calls.length).toBe(before + 1)
})
