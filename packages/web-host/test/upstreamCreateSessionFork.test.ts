// W-DLV-1 T1（§3 RED 腿名单）：派生新建 fork 全链——creator spawn args 逐字
// + route 预验注入拒。§2 钉：args 序 `['-p', text, '--resume', fork,
// '--fork-session', '--output-format', 'stream-json', '--verbose',
// '--approval-channel', 'stream-json']`（fork 时）；fork 缺省零 resume 面
// （格 5 现状形零回归）；fork 时 result 行 session_id = 新会话 id（引擎
// restore.ts:145 语义，host 只回读）。route 预验：forkFromSessionId 在场
// → 非空 string ∧ /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/（首字符禁 '-' =
// flag 注入钉）→ 违 400 {code:'invalidRequest'} 且 engine 零触达。
import { describe, expect, test } from 'bun:test'
import { createWorkspaceAuthorizer } from '../src/execution/workspaceAuth'
import { createExecutionUpstream, type SpawnSeam } from '../src/execution/upstream'
import { createExecutionRoutes } from '../src/execution/executionRoutes'

const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

function fakeSpawn(lines: string[], exitCode: number): {
  seam: SpawnSeam
  calls: Array<{ command: string; args: string[]; cwd: string }>
} {
  type Listener = (chunk: Buffer) => void
  const stdoutListeners: Listener[] = []
  const closeListeners: Array<(code: number | null) => void> = []
  const calls: Array<{ command: string; args: string[]; cwd: string }> = []
  const child = {
    stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
    stderr: { on: () => {} },
    stdin: { write: () => true, end: () => {}, on: () => {} },
    on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
    kill: () => { closeListeners.forEach((l) => l(null)) },
  }
  const seam: SpawnSeam = (command, args, options) => {
    calls.push({ command, args: [...args], cwd: options.cwd })
    queueMicrotask(() => {
      stdoutListeners.forEach((l) => l(Buffer.from(lines.join(''))))
      closeListeners.forEach((l) => l(exitCode))
    })
    return child as never
  }
  return { seam, calls }
}

describe('W-DLV-1 T1: createSpawnCliSessionCreator fork 面派生', () => {
  test('fork args 逐字：-p, text, --resume, fork, --fork-session, 其余旗序不变', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success', session_id: 'child-1' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam, pdeathsig: 'off' }) // W-MAINT-1 T5：本腿钉引擎 argv 契约原形（off 臂）；auto setpriv 包装面由 upstreamPdeathsig.test.ts 钉
    await creator({ workspaceId: 'ws1', text: '派生首发', forkFromSessionId: 'parent-abc' })
    expect(f.calls.length).toBe(1)
    expect(f.calls[0]!.args).toEqual([
      '-p', '派生首发',
      '--resume', 'parent-abc', '--fork-session',
      '--output-format', 'stream-json', '--verbose', '--approval-channel', 'stream-json',
    ])
  })

  test('fork 缺省（guard：现状形零回归）——args 零 --resume/--fork-session', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', session_id: 'new-1' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    await creator({ workspaceId: 'ws1', text: 'hi' })
    expect(f.calls[0]!.args).not.toContain('--resume')
    expect(f.calls[0]!.args).not.toContain('--fork-session')
  })

  test('fork 时 result 行 id 回读（guard：回读语义与 fork 无关，新 id = 引擎侧产物）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success', session_id: 'child-fresh' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const out = await creator({ workspaceId: 'ws1', text: 'hi', forkFromSessionId: 'parent-abc' })
    expect(out).toBe('child-fresh')
  })
})

describe('W-DLV-1 T1: routes.createSession forkFromSessionId host 预验', () => {
  const makeEnv = (overrides?: { forkTargetInDomain?: (workspaceId: string, sessionId: string) => boolean | Promise<boolean>; omitOracle?: boolean }) => {
    const auth0 = createWorkspaceAuthorizer()
    auth0.grantWorkspace('ws1', '/tmp/ws1')
    let creatorTouches = 0
    const upstream = createExecutionUpstream({
      actorId: () => 'conn-1',
      workspaceDir: (id) => auth0.workspaceDir(id),
      runTurn: async () => 'completed',
      queryModels: async () => ({ state: 'legacy' as const }), // 单测自持：不依赖宿主全局 atlas 版本窗（0.1.158 起 legacy 判变 → 503）
      sessionCreator: async (input) => {
        creatorTouches += 1
        return input.forkFromSessionId === undefined ? 'made-plain' : `made-fork-${input.forkFromSessionId}`
      },
    })
    const routes = createExecutionRoutes({
      upstream,
      workspaceAuth: auth0,
      ...(overrides?.omitOracle === true ? {} : { forkTargetInDomain: overrides?.forkTargetInDomain ?? (() => true) }),
    })
    return { routes, touches: () => creatorTouches }
  }

  test("首字符 '-' 注入 → 400 invalidRequest 且 engine 零触达（flag 夹带钉）", async () => {
    const { routes, touches } = makeEnv()
    const r = await routes.createSession('ws1', 'hi', '--evil-flag')
    expect(r.status).toBe(400)
    expect((r.body as { code?: string }).code).toBe('invalidRequest')
    expect(touches()).toBe(0)
  })

  test('d1-fix A 形复用：合法 fork id 走 kernel startSession（uuid 预派形）；非 fork 仍 creator', async () => {
    const { routes } = makeEnv()
    const ok = await routes.createSession('ws1', 'hi', 'parent-abc.123')
    expect(ok.status).toBe(200)
    const body = ok.body as { sessionId?: string; permission?: { applied?: string } }
    expect(body.permission).toEqual({ applied: 'default' })
    expect(body.sessionId, 'kernel 预派 uuid 形（startSession 全链）').toMatch(/^[0-9a-f-]{36}$/)

    const plain = await routes.createSession('ws1', 'hi')
    expect(plain.status).toBe(200)
    expect(plain.body).toEqual({ sessionId: 'made-plain', permission: { requested: undefined, applied: 'default' } })

  })

  test('预验 regex 面：空串/非字符串/超长/非法字符 → 400 零触达', async () => {
    const { routes, touches } = makeEnv()
    for (const bad of ['', 'a'.repeat(129), 'has space', 'has/slash', 'has@at']) {
      const r = await routes.createSession('ws1', 'hi', bad)
      expect(r.status).toBe(400)
      expect((r.body as { code?: string }).code).toBe('invalidRequest')
    }
    expect(touches()).toBe(0)
  })

  // L8 裁定腿（2026-12-06 实勘）：引擎 `-p --resume <miss> --fork-session`
  // 容忍 miss → 降级全新会话（200 假派生，零继承上下文）——工单前提「引擎
  // cwd 工程目录键天然设界」为假。fence 收 host 侧：W-MAINT-1 T3 起
  // forkTargetInDomain 域判探针（v1.4 @8a8c9a2——workspaceId 入判）。
  test('store-miss forkFrom → 400 invalidRequest 零触达（引擎 cwd 键设界的 host 侧执行）', async () => {
    const { routes, touches } = makeEnv({ forkTargetInDomain: (_wsId, id) => id === 'present-1' })
    const r = await routes.createSession('ws1', 'hi', 'foreign-ws-session-01')
    expect(r.status).toBe(400)
    expect((r.body as { code?: string }).code).toBe('invalidRequest')
    expect(touches()).toBe(0)
  })

  test('store-hit forkFrom 走 kernel startSession（oracle 命中形；creator 零 fork 触达）', async () => {
    const { routes, touches } = makeEnv({ forkTargetInDomain: (_wsId, id) => id === 'present-1' })
    const ok = await routes.createSession('ws1', 'hi', 'present-1')
    expect(ok.status).toBe(200)
    const body = ok.body as { sessionId?: string }
    expect(body.sessionId, 'kernel 预派 uuid 形').toMatch(/^[0-9a-f-]{36}$/)

    expect(touches(), 'creator 零 fork 触达（fork 改走 kernel runTurn 全链）').toBe(0)
  })

  test('oracle 缺省 → fail-closed 400 零触达（禁静默放宽缺省形）', async () => {
    const { routes, touches } = makeEnv({ omitOracle: true })
    const r = await routes.createSession('ws1', 'hi', 'present-1')
    expect(r.status).toBe(400)
    expect((r.body as { code?: string }).code).toBe('invalidRequest')
    expect(touches()).toBe(0)
    // 无 forkFrom 的创建不经 oracle（现状形零回归）。
    const plain = await routes.createSession('ws1', 'hi')
    expect(plain.status).toBe(200)
    expect(plain.body).toEqual({ sessionId: 'made-plain', permission: { requested: undefined, applied: 'default' } })

  })

  // v1.2/v1.3 类型钉（工单 @7139bce/@f37d283 折入）：键在场但非 string
  // （number/object/array/bool/null）→ 400 零触达——静默降 undefined =
  // 200 假新会话（用户意图派生却得全新会话，违 fail-closed）。
  test('非 string forkFrom → 400 invalidRequest 零触达（类型钉）', async () => {
    const { routes, touches } = makeEnv({ forkTargetInDomain: () => true })
    for (const bad of [42, {}, [], true, null]) {
      const r = await routes.createSession('ws1', 'hi', bad as unknown as string)
      expect(r.status, `non-string ${JSON.stringify(bad)} → 400`).toBe(400)
      expect((r.body as { code?: string }).code).toBe('invalidRequest')
    }
    expect(touches()).toBe(0)
  })
})
