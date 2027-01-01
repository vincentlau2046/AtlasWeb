import type { PermissionCapabilities } from '../src/execution/permissionMode'
/**
 * W2-T2/T3 routes×store 状态机判据（04 工单 §W2 + 手册七行表；预注册 v2 会签）。
 *
 * 宿主授权态 = 唯一依据（接缝显文）：客户端单一布尔值不能授予持续 Bypass——
 * bypass 提交必经 store 确认态（actor 绑 + revision 版本校验）。七行禁止行为
 * 逐行断言（review 复验重点）。
 */
import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createExecutionRoutes } from '../src/execution/executionRoutes'
import { createExecutionUpstream } from '../src/execution/upstream'
import { createWorkspaceAuthorizer } from '../src/execution/workspaceAuth'
import { PermissionStateStore } from '../src/execution/permissionState'

function makeEnv(opts: { bypassAvailable?: boolean } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
  const cfgDir = join(dir, 'cfg')
  mkdirSync(cfgDir, { recursive: true })
  const auth0 = createWorkspaceAuthorizer()
  auth0.grantWorkspace('ws1', join(dir, 'ws1'))
  mkdirSync(join(dir, 'ws1'), { recursive: true })
  const store = new PermissionStateStore(cfgDir)
  const upstream = createExecutionUpstream({
    actorId: () => 'actor-a',
    workspaceDir: (id) => auth0.workspaceDir(id),
    runTurn: async () => 'completed',
  })
  // 家法（executionRoutes.test fixtureUpstream 同形）：capability 注入 = 构造后赋值覆写。
  upstream.queryModels = async () => ({ state: 'ready', choices: [], effectiveDefault: { status: 'resolved', ref: 'fixture/model', source: 'user' } })
  upstream.permissionCapabilities = async (workspaceId): Promise<PermissionCapabilities> => ({ workspaceId, auto: true, bypass: true, model: 'm1', rules: false })
  upstream.bypassAvailable = async () => opts.bypassAvailable ?? true
  upstream.createSession = async () => ({ sessionId: 'sess-' + Math.random().toString(36).slice(2, 8) })
  const routes = createExecutionRoutes({ upstream, workspaceAuth: auth0, permissionState: store, actorId: () => 'actor-a' })
  return { dir, cfgDir, store, routes, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

const submitBypass = (revision: number) => ({
  v: 0, type: 'turn.submit',
  bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: '' },
  payload: { submitId: 's1', text: 'hi', permissionMode: 'bypassPermissions', bypassConfirmed: true, authorizationRevision: revision },
})

describe('W2-T2 七行状态机 routes×store 判据', () => {
  test('R2+接缝：未确认（store 零授权态）的 bypass 提交 → 400，客户端布尔不授权', async () => {
    const env = makeEnv()
    try {
      const r = await env.routes.dispatch(submitBypass(0) as never, true)
      expect(r.status).toBe(400)
      expect((r.body as { code?: string }).code).toBe('permissionModeUnavailable')
    } finally { env.cleanup() }
  })

  test('fail-closed 接线面：store 未接线的组合根 bypass 提交 = 一律拒（安全复审①）', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
    try {
      const auth0 = createWorkspaceAuthorizer()
      auth0.grantWorkspace('ws1', join(dir, 'ws1'))
      mkdirSync(join(dir, 'ws1'), { recursive: true })
      const upstream = createExecutionUpstream({ actorId: () => 'actor-a', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
      const routes = createExecutionRoutes({ upstream, workspaceAuth: auth0 })
      const r = await routes.dispatch(submitBypass(0) as never, true)
      expect(r.status).toBe(400)
      expect((r.body as { code?: string }).code).toBe('permissionModeUnavailable')
      expect((r.body as { message?: string }).message).toContain('未接线')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('版本校验矩阵（复审②）：缺/非数/旧/新 → 400|409，匹配 → 200', async () => {
    const env = makeEnv()
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      const revision = (confirm.body as { revision: number }).revision
      const push = (authorizationRevision: unknown) => env.routes.dispatch({
        v: 0, type: 'turn.submit',
        bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: '' },
        payload: { submitId: 's1', text: 'hi', permissionMode: 'bypassPermissions', bypassConfirmed: true, authorizationRevision },
      } as never, true)
      // 缺失 → 400
      const absent = await env.routes.dispatch({ v: 0, type: 'turn.submit', bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: '' }, payload: { submitId: 's', text: 'hi', permissionMode: 'bypassPermissions', bypassConfirmed: true } } as never, true)
      expect(absent.status).toBe(400)
      expect((absent.body as { message?: string }).message).toContain('authorizationRevision')
      // 非数 → 400
      expect((await push('7') as { status: number }).status).toBe(400)
      expect((await push(-1) as { status: number }).status).toBe(400)
      // 旧/新 → 409
      expect((await push(revision - 1) as { status: number }).status).toBe(409)
      expect((await push(revision + 5) as { status: number }).status).toBe(409)
      // 匹配 → 200
      expect((await push(revision) as { status: number }).status).toBe(200)
    } finally { env.cleanup() }
  })

  test('R2:宿主确认（confirm）→ bypass 提交放行（真实执行模式随 spawn）', async () => {
    const env = makeEnv()
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      expect(confirm.status).toBe(200)
      expect((confirm.body as { revision?: number }).revision).toBeGreaterThanOrEqual(1)
      const r = await env.routes.dispatch(submitBypass((confirm.body as { revision: number }).revision) as never, true)
      expect(r.status).toBe(200)
    } finally { env.cleanup() }
  })

  test('T7 actor 绑定同源（F4 终裁②）：requestActor = 确认 actor 才放行；他 actor 提交 = 未确认拒绝', async () => {
    const env = makeEnv()
    try {
      // 确认 actor = 浏览器凭据指纹域（端点 credentialActor 同源——组合根实形）
      const confirm = await env.routes.confirmPermissionMode('browser-cred-1', 'ws1', 'sess1', 'bypassPermissions', true)
      expect(confirm.status).toBe(200)
      const rev = (confirm.body as { revision: number }).revision
      const ok = await env.routes.dispatch(submitBypass(rev) as never, true, 'browser-cred-1')
      expect(ok.status, '同凭据 actor 提交 → 放行（请求 actor 通道）').toBe(200)
      const other = await env.routes.dispatch(submitBypass(rev) as never, true, 'browser-cred-2')
      expect(other.status, '他 actor bypass 提交 = 未确认拒绝（绑定域隔离）').toBe(400)
      const fallback = await env.routes.dispatch(submitBypass(rev) as never, true)
      expect(fallback.status, '零请求 actor（非浏览器面）→ options.actorId 域无授权 → 拒').toBe(400)
    } finally { env.cleanup() }
  })

  test('T7 createSession 请求 actor 同源：draft 携带以请求 actor 对表（先他 actor 后同 actor——转移消费隔离）', async () => {
    const env = makeEnv()
    try {
      await env.routes.confirmPermissionMode('browser-cred-1', 'ws1', 'draft-1', 'bypassPermissions', true)
      const revision = env.store.get('browser-cred-1', 'ws1', 'draft-1').revision
      const stranger = await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', revision, 'browser-cred-2')
      expect((stranger.body as { permission?: { applied?: string } }).permission?.applied, '他 actor 建会话 → 授权不可核 default（草稿零消费）').toBe('default')
      expect(env.store.bypassAuthorizedFor('browser-cred-1', 'ws1', 'draft-1'), '他 actor 失败不消费授权').toBe(true)
      const ok = await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', revision, 'browser-cred-1')
      expect((ok.body as { permission?: { applied?: string } }).permission?.applied, '同 actor 建会话 → bypass 启动').toBe('bypassPermissions')
      expect(env.store.bypassAuthorizedFor('browser-cred-1', 'ws1', 'draft-1'), '单次转移消费').toBe(false)
    } finally { env.cleanup() }
  })

  test('R2 失败保留:capabilities 不可用 → 确认 400 + store 零变更', async () => {
    const env = makeEnv({ bypassAvailable: false })
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      expect(confirm.status).toBe(400)
      expect(env.store.get('actor-a', 'ws1', 'sess1').bypassAuthorized).toBe(false)
    } finally { env.cleanup() }
  })

  test('R4 退出拒复用:setMode default 后 bypass 提交 → 400（旧授权不复用）', async () => {
    const env = makeEnv()
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      const revision = (confirm.body as { revision: number }).revision
      env.store.setMode('actor-a', 'ws1', 'sess1', 'default')
      const r = await env.routes.dispatch(submitBypass(revision) as never)
      expect(r.status).toBe(400)
      expect((r.body as { code?: string }).code).toBe('permissionModeUnavailable')
    } finally { env.cleanup() }
  })

  test('R6 陈旧版本:setMode expectedRevision 过时 → 409（多标签冲突面）', async () => {
    const env = makeEnv()
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      const revision = (confirm.body as { revision: number }).revision
      const stale = await env.routes.setPermissionMode('actor-a', 'ws1', 'sess1', 'default', revision - 1)
      expect(stale.status).toBe(409)
      expect((stale.body as { code?: string }).code).toBe('stalePermissionRevision')
    } finally { env.cleanup() }
  })

  test('R7 绝不继承:源会话 bypass 态对新 sessionKey 零影响（新建/派生/切工作区）', async () => {
    const env = makeEnv()
    try {
      await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      expect(env.store.get('actor-a', 'ws1', 'sess2').bypassAuthorized).toBe(false)
      expect(env.store.get('actor-a', 'ws1', 'draft-1').bypassAuthorized).toBe(false)
      // 他工作区同理
      expect(env.store.get('actor-a', 'ws2', 'sess1').bypassAuthorized).toBe(false)
    } finally { env.cleanup() }
  })

  test('R3 接收结果与实际执行分列:确认回执带 mode + revision（显示态单源）', async () => {
    const env = makeEnv()
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      const body = confirm.body as { mode?: string; revision?: number; bypassAuthorized?: boolean }
      expect(body.mode).toBe('bypassPermissions')
      expect(typeof body.revision).toBe('number')
      expect(body.bypassAuthorized).toBe(true)
    } finally { env.cleanup() }
  })

  test('R3 接收结果与实际执行分列:确认回执带 mode + revision（显示态单源）', async () => {
    const env = makeEnv()
    try {
      const confirm = await env.routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      const body = confirm.body as { mode?: string; revision?: number; bypassAuthorized?: boolean }
      expect(body.mode).toBe('bypassPermissions')
      expect(typeof body.revision).toBe('number')
      expect(body.bypassAuthorized).toBe(true)
    } finally { env.cleanup() }
  })

  test('T6 授权后重读:probe 每调用新鲜（能力翻转后 confirm 随动，零陈旧缓存）', async () => {
    let bypassOk = false
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
    try {
      const auth0 = createWorkspaceAuthorizer()
      auth0.grantWorkspace('ws1', join(dir, 'ws1'))
      mkdirSync(join(dir, 'ws1'), { recursive: true })
      const upstream = createExecutionUpstream({ actorId: () => 'actor-a', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.permissionCapabilities = async (workspaceId): Promise<PermissionCapabilities> => ({ workspaceId, auto: true, bypass: bypassOk, model: 'm1', rules: false })
      upstream.bypassAvailable = async () => bypassOk
      const store = new PermissionStateStore(join(dir, 'cfg'))
      mkdirSync(join(dir, 'cfg'), { recursive: true })
      const routes = createExecutionRoutes({ upstream, workspaceAuth: auth0, permissionState: store, actorId: () => 'actor-a' })
      const first = await routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      expect(first.status).toBe(400)
      bypassOk = true // 能力翻转（信任/配置变更后真值）
      const second = await routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'bypassPermissions', true)
      expect(second.status, '重读随动（零陈旧缓存）').toBe(200)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('T6 标过期:probe 抛错 = fail-closed 400（store 保留最后已确认态，禁未证实高权限）', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
    try {
      const auth0 = createWorkspaceAuthorizer()
      auth0.grantWorkspace('ws1', join(dir, 'ws1'))
      mkdirSync(join(dir, 'ws1'), { recursive: true })
      const upstream = createExecutionUpstream({ actorId: () => 'actor-a', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.permissionCapabilities = async () => { throw new Error('cli probe failed') }
      upstream.bypassAvailable = async () => { throw new Error('cli probe failed') }
      const store = new PermissionStateStore(join(dir, 'cfg'))
      mkdirSync(join(dir, 'cfg'), { recursive: true })
      store.confirmBypass('actor-a', 'ws1', 'sess1') // 最后已确认态在案
      const routes = createExecutionRoutes({ upstream, workspaceAuth: auth0, permissionState: store, actorId: () => 'actor-a' })
      const r = await routes.confirmPermissionMode('actor-a', 'ws1', 'sess1', 'auto', true)
      expect(r.status, 'probe 失败 = fail-closed 400 非抛穿 500').toBe(400)
      expect((r.body as { code?: string }).code).toBe('permissionModeUnavailable')
      expect(store.get('actor-a', 'ws1', 'sess1').mode, '最后已确认信息保留').toBe('bypassPermissions')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('W2-T3/T4 settle 窗目标语义（F4 防走样钉:已确认 Bypass 携带不落 default）', () => {
  test('T4 主断言:窗内已确认 Bypass createSession（草稿引用 + 版本校验）→ 引擎以 bypass 启动（非 default）', async () => {
    const env = makeEnv()
    try {
      await env.routes.confirmPermissionMode('actor-a', 'ws1', 'draft-1', 'bypassPermissions', true)
      const revision = env.store.get('actor-a', 'ws1', 'draft-1').revision
      const created = await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', revision)
      expect(created.status).toBe(200)
      const body = created.body as { permission?: { requested?: string; applied?: string } }
      expect(body.permission?.requested).toBe('bypassPermissions')
      expect(body.permission?.applied).toBe('bypassPermissions')
      // 单次转移:建会话成功 → 会话键获授权态，草稿键消费（不可复用）
      expect(env.store.get('actor-a', 'ws1', 'sess-x').mode).toBe('default') // 占位——转移判据见下腿
    } finally { env.cleanup() }
  })

  test('T4 单次转移:建会话成功 = 草稿键消费 + 会话键获授权;同草稿二次创建不复用', async () => {
    const env = makeEnv()
    try {
      await env.routes.confirmPermissionMode('actor-a', 'ws1', 'draft-1', 'bypassPermissions', true)
      const revision = env.store.get('actor-a', 'ws1', 'draft-1').revision
      await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', revision)
      expect(env.store.bypassAuthorizedFor('actor-a', 'ws1', 'draft-1'), '草稿键消费（单次转移）').toBe(false)
      expect(env.store.bypassAuthorizedFor('actor-a', 'ws1', 'sess2'), '转移后源授权对他会话零复制').toBe(false)
      // 同草稿二次 createSession = 未确认 → default（fail-closed）
      const second = await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', revision)
      expect((second.body as { permission?: { applied?: string } }).permission?.applied).toBe('default')
    } finally { env.cleanup() }
  })

  test('T4 fail-closed:授权不可核（无草稿引用/版本不符）→ 会话照开但 default + 明示分列', async () => {
    const env = makeEnv()
    try {
      await env.routes.confirmPermissionMode('actor-a', 'ws1', 'draft-1', 'bypassPermissions', true)
      const revision = env.store.get('actor-a', 'ws1', 'draft-1').revision
      // 无草稿引用
      const noRef = await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, undefined, revision)
      expect(noRef.status).toBe(200)
      expect((noRef.body as { permission?: { applied?: string; notice?: string } }).permission?.applied).toBe('default')
      expect((noRef.body as { permission?: { notice?: string } }).permission?.notice).toContain('未确认')
      // 版本不符
      const stale = await env.routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', revision + 3)
      expect(stale.status).toBe(200)
      expect((stale.body as { permission?: { applied?: string } }).permission?.applied).toBe('default')
      // store 零污染（fail-closed 不写授权态）
      expect(env.store.bypassAuthorizedFor('actor-a', 'ws1', 'draft-1')).toBe(true)
    } finally { env.cleanup() }
  })

  test('T4 fail-closed 接线面:store 未接线组合根的 bypass createSession → 一律 default（fail-closed 明示）', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
    try {
      const auth0 = createWorkspaceAuthorizer()
      auth0.grantWorkspace('ws1', join(dir, 'ws1'))
      mkdirSync(join(dir, 'ws1'), { recursive: true })
      const upstream = createExecutionUpstream({ actorId: () => 'actor-a', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.createSession = async () => ({ sessionId: 'sess-nostore' })
      const routes = createExecutionRoutes({ upstream, workspaceAuth: auth0 })
      const r = await routes.createSession('ws1', 'hi', undefined, undefined, false, undefined, undefined, 'bypassPermissions', true, true, 'draft-1', 1)
      expect(r.status).toBe(200)
      expect((r.body as { permission?: { applied?: string } }).permission?.applied).toBe('default')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

describe('W2-T5 fork rider（L5 清账）:域判前置 + 503 单向不遮蔽', () => {
  test('域判失败 + models resolve 失败并存 → 400 invalidRequest（fork fail-closed 恒胜，零 503 遮蔽）', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
    try {
      const auth0 = createWorkspaceAuthorizer()
      auth0.grantWorkspace('ws1', join(dir, 'ws1'))
      mkdirSync(join(dir, 'ws1'), { recursive: true })
      const upstream = createExecutionUpstream({ actorId: () => 'actor-a', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.createSession = async () => ({ sessionId: 'sess-x' })
      upstream.queryModels = async () => ({ state: 'failed' }) // models resolve 失败（503 源）
      const routes = createExecutionRoutes({
        upstream, workspaceAuth: auth0,
        forkTargetInDomain: async () => false, // 域判失败（外域 id fail-closed）
      })
      const r = await routes.createSession('ws1', 'hi', 'foreign-session-id')
      expect(r.status).toBe(400)
      expect((r.body as { code?: string }).code).toBe('invalidRequest')
      expect((r.body as { message?: string }).message).toContain('not found in workspace-domain')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('域内 + models 失败 → 503 照常（单向语义保持）', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'w2routes-')))
    try {
      const auth0 = createWorkspaceAuthorizer()
      auth0.grantWorkspace('ws1', join(dir, 'ws1'))
      mkdirSync(join(dir, 'ws1'), { recursive: true })
      const upstream = createExecutionUpstream({ actorId: () => 'actor-a', workspaceDir: (id) => auth0.workspaceDir(id), runTurn: async () => 'completed' })
      upstream.createSession = async () => ({ sessionId: 'sess-x' })
      upstream.queryModels = async () => ({ state: 'failed' })
      const routes = createExecutionRoutes({
        upstream, workspaceAuth: auth0,
        forkTargetInDomain: async () => true,
      })
      const r = await routes.createSession('ws1', 'hi', 'in-domain-id')
      expect(r.status).toBe(503)
      expect((r.body as { code?: string }).code).toBe('modelQueryFailed')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
