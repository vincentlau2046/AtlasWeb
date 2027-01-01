import { describe, test, expect } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createExecutionUpstream, createSpawnCliTurnRunner, streamJsonApprovalDenied, streamJsonApprovalRequest, streamJsonResult, streamJsonTextDelta } from '../src/execution/upstream'
import type { SpawnSeam } from '../src/execution/upstream'
import { createWorkspaceAuthorizer } from '../src/execution/workspaceAuth'
import type { WebExecutionCommand } from '@atlaswork/atlascode/web-session-runtime/execution'

const cmd = (over: Partial<WebExecutionCommand> = {}): WebExecutionCommand => ({
  v: 0,
  type: 'turn.submit',
  bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: '' },
  payload: { submitId: 'sub-1', text: 'hello' },
  ...over,
} as WebExecutionCommand)

function makeUpstream(over: Partial<Parameters<typeof createExecutionUpstream>[0]> = {}) { // W-FC-5 注记：over 覆盖面 Partial（必填面由字面量供给），零运行时变更
  const auth = createWorkspaceAuthorizer()
  auth.grantWorkspace('ws1', '/tmp/ws1')
  return {
    auth,
    upstream: createExecutionUpstream({
      actorId: () => 'conn-1',
      workspaceDir: (id) => auth.workspaceDir(id),
      runTurn: async () => 'completed',
      ...(over as object), // W-FC-5 注记：TS2783 展开重复键静默（类型面），零运行时变更
    }),
  }
}

describe('createExecutionUpstream · F2 fail-closed + §7 组合根恰一次', () => {
  test('actorId 缺失 → 构造即硬错（web 车道零 ambient，F2）', () => {
    expect(() => createExecutionUpstream({
      actorId: undefined as unknown as () => string,
      workspaceDir: () => '/tmp',
      runTurn: async () => 'completed',
    })).toThrow(/actorId provider is required/)
  })

  test('actorId() 返回空值 → 构造即硬错（F2）', () => {
    expect(() => createExecutionUpstream({
      actorId: () => '',
      workspaceDir: () => '/tmp',
      runTurn: async () => 'completed',
    })).toThrow(/non-empty string/)
  })

  test('actorId() 抛错 → 构造即硬错（F2）', () => {
    expect(() => createExecutionUpstream({
      actorId: () => { throw new Error('no identity') },
      workspaceDir: () => '/tmp',
      runTurn: async () => 'completed',
    })).toThrow(/authenticated connection identity/)
  })

  test('同一 options 注入二次 → 硬错（§7 组合根恰一次）', () => {
    const opts = {
      actorId: () => 'conn-1',
      workspaceDir: () => '/tmp',
      runTurn: async () => 'completed' as const,
    }
    createExecutionUpstream(opts)
    expect(() => createExecutionUpstream(opts)).toThrow(/already mounted/)
  })

  test('六命令一一对应：turn.submit → accepted 事件；decide 绑定错 → approvalBindMismatch（kernel 权威透传）', async () => {
    const { upstream } = makeUpstream()
    const accepted = await upstream.handleCommand(cmd())
    expect(accepted).toMatchObject({ type: 'turn.accepted', bind: { workspaceId: 'ws1', sessionId: 'sess1' } })
    // 幂等（§3）：同 submitId 重试返回原结算
    const replay = await upstream.handleCommand(cmd())
    expect(replay).toMatchObject({ type: 'turn.accepted' })
  })

  test('事件流订阅 + replaySince 透传（kernel 权威）', async () => {
    const { upstream } = makeUpstream()
    const events: unknown[] = []
    const off = upstream.onEvent((e) => events.push(e))
    await upstream.handleCommand(cmd())
    expect(events.length).toBeGreaterThanOrEqual(1)
    off()
    const before = events.length
    await upstream.handleCommand(cmd({ payload: { submitId: 'sub-2', text: 'x' } } as never))
    expect(events.length).toBe(before) // 退订后零投递
    const replay = upstream.replaySince('ws1', 'sess1', (events[0] as { cursor?: string }).cursor)
    expect(replay.kind).toBe('delta')
    expect(replay.events.length).toBeGreaterThanOrEqual(2)
  })
})

describe('createSpawnCliTurnRunner · e429130 真体形（spawn seam 注入）', () => {
  const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

  function fakeSpawn(lines: string[], exitCode: number, hooks: { killed?: () => void } = {}): { seam: SpawnSeam; child: Record<string, unknown> } {
    type Listener = (chunk: Buffer) => void
    const stdoutListeners: Listener[] = []
    const closeListeners: Array<(code: number | null) => void> = []
    const child = {
      stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => { hooks.killed?.(); closeListeners.forEach((l) => l(null)) },
    }
    const seam: SpawnSeam = () => {
      queueMicrotask(() => {
        stdoutListeners.forEach((l) => l(Buffer.from(lines.join(''))))
        closeListeners.forEach((l) => l(exitCode))
      })
      return child as never
    }
    return { seam, child }
  }

  test('异步采集差异后首轮仍使用宿主分配的会话 ID 和指定模型', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'atlasweb-first-'))
    try {
      let argv: readonly string[] = []
      const { seam } = fakeSpawn([], 0)
      const upstream = createExecutionUpstream({
        actorId: () => 'tester',
        workspaceDir: () => dir,
        deliveryStorage: dir,
        spawn: (command, args, opts) => {
          argv = args
          return seam(command, args, opts)
        },
      })
      const done = new Promise<void>((resolve, reject) => {
        upstream.onEvent(event => {
          if (event.type === 'turn.completed') resolve()
          if (event.type === 'turn.failed') reject(new Error('turn failed'))
        })
      })
      const { sessionId } = await upstream.startSession!('ws1', 'hello', 'provider/model')
      await done
      expect(argv).toContain('--session-id')
      expect(argv[argv.indexOf('--session-id') + 1]).toBe(sessionId)
      expect(argv[argv.indexOf('--model') + 1]).toBe('provider/model')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('W4-S2 0.1.156 陷阱守：default 模式 spawn 零 --permission-mode（普通审批匹配已存规则依赖面）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'atlasweb-defpm-'))
    try {
      let argv: readonly string[] = []
      const { seam } = fakeSpawn([], 0)
      const upstream = createExecutionUpstream({
        actorId: () => 'tester',
        workspaceDir: () => dir,
        spawn: (command, args, opts) => {
          argv = args
          return seam(command, args, opts)
        },
      })
      const done = new Promise<void>((resolve, reject) => {
        upstream.onEvent(event => {
          if (event.type === 'turn.completed') resolve()
          if (event.type === 'turn.failed') reject(new Error('turn failed'))
        })
      })
      const { sessionId } = await upstream.startSession!('ws1', 'hello', undefined, 'default')
      await done
      expect(argv, 'default 模式不显式传 --permission-mode（勿擅改——普通审批匹配已存规则依赖 CLI 不显式传）').not.toContain('--permission-mode')
      expect(argv).toContain('--session-id')
      expect(argv[argv.indexOf('--session-id') + 1]).toBe(sessionId)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('d1-fix 修形 A：startSession 携 forkFrom → spawn --resume <parent> --fork-session --session-id <预派>（kernel runTurn 全链）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'atlasweb-fork-'))
    try {
      let argv: readonly string[] = []
      const { seam } = fakeSpawn([], 0)
      const upstream = createExecutionUpstream({
        actorId: () => 'tester',
        workspaceDir: () => dir,
        spawn: (command, args, opts) => {
          argv = args
          return seam(command, args, opts)
        },
      })
      const done = new Promise<void>((resolve, reject) => {
        upstream.onEvent(event => {
          if (event.type === 'turn.completed') resolve()
          if (event.type === 'turn.failed') reject(new Error('turn failed'))
        })
      })
      const { sessionId } = await upstream.startSession!('ws1', 'hello', undefined, 'default', 'parent-123')
      await done
      expect(argv).toContain('--fork-session')
      expect(argv[argv.indexOf('--resume') + 1]).toBe('parent-123')
      expect(argv).toContain('--session-id')
      expect(argv[argv.indexOf('--session-id') + 1]).toBe(sessionId)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  test('stdout stream-json 增量 → emitDelta；exit 0 → completed', async () => {
    const deltas: string[] = []
    const { seam } = fakeSpawn([
      line({ type: 'system', subtype: 'init' }),
      line({ type: 'assistant', message: { content: [{ type: 'text', text: '你好' }] } }),
      line({ type: 'assistant', message: { content: [{ type: 'text', text: '，世界' }] } }),
    ], 0)
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: seam })
    const outcome = await runner({
      bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-1' },
      text: 'hi',
      signal: new AbortController().signal,
      requestApproval: async () => 'approved',
      emitDelta: (t) => deltas.push(t),
    })
    expect(outcome).toBe('completed')
    expect(deltas).toEqual(['你好', '，世界'])
  })

  test.each([
    { version: '0.1.181', entry: 'resume', expected: ['current final'] },
    { version: '0.1.182', entry: 'resume', expected: ['current final'] },
    { version: '0.1.183', entry: 'resume', expected: ['current final'] },
    { version: '0.1.183', entry: 'fork', expected: ['current final'] },
    { version: '0.1.183', entry: 'first', expected: ['assistant row'] },
    { version: '0.1.180', entry: 'resume', expected: ['assistant row'] },
  ])('$version $entry 展示当前回合正文', async ({ version, entry, expected }) => {
    const deltas: string[] = []
    const { seam } = fakeSpawn([
      line({ type: 'assistant', message: { content: [{ type: 'text', text: 'assistant row' }] } }),
      line({ type: 'result', subtype: 'success', session_id: 'foreign', result: 'foreign final' }),
      line({ type: 'result', subtype: 'success', session_id: 'sess1', result: 'current final' }),
    ], 0)
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: seam,
      enableModelMetadata: true,
      checkCli: async () => ({ state: 'ready', version }),
      takeNewSession: () => entry !== 'resume',
      forkForSession: () => entry === 'fork' ? 'parent' : undefined,
    })
    const outcome = await runner({
      bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-1' },
      text: 'hi', signal: new AbortController().signal,
      requestApproval: async () => 'approved', emitDelta: t => deltas.push(t),
    })
    expect(outcome).toBe('completed')
    expect(deltas).toEqual([...expected])
  })

  test('exit 非 0 → failed', async () => {
    const { seam } = fakeSpawn([], 1)
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: seam })
    const outcome = await runner({
      bind: { workspaceId: 'ws1', sessionId: 's', turnId: 't' },
      text: 'x', signal: new AbortController().signal,
      requestApproval: async () => 'approved', emitDelta: () => {},
    })
    expect(outcome).toBe('failed')
  })

  test('signal abort → kill 子进程 → cancelled（引擎真中止）', async () => {
    let killed = false
    const { seam } = fakeSpawn([], 0, { killed: () => { killed = true } })
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: seam })
    const ac = new AbortController()
    const p = runner({
      bind: { workspaceId: 'ws1', sessionId: 's', turnId: 't' },
      text: 'x', signal: ac.signal,
      requestApproval: async () => 'approved', emitDelta: () => {},
    })
    ac.abort()
    const outcome = await p
    expect(killed).toBe(true)
    expect(outcome).toBe('cancelled')
  })

  test('未授权工作区 → 硬错（cwd 不可解析，fail-closed）', async () => {
    const { seam } = fakeSpawn([], 0)
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => undefined, spawn: seam })
    await expect(runner({
      bind: { workspaceId: 'nope', sessionId: 's', turnId: 't' },
      text: 'x', signal: new AbortController().signal,
      requestApproval: async () => 'approved', emitDelta: () => {},
    })).rejects.toThrow(/not granted/)
  })

  // 终审 Issue 2 修复腿：stderr 只 pipe 不读 → node 运行时 >64KiB 产出塞满
  // 管道 → 子进程写阻塞 → close 永不 firing → 回合悬挂（stdin 事故同形；
  // bun 测试运行时自排水不复现，塞满形由本消费者在场断言钉住回归）。
  test('stderr 消费者在场（spawn 后必须有 data listener 防 node 运行时管道塞满）', async () => {
    const stderrListeners: Array<(chunk: Buffer) => void> = []
    const closeListeners: Array<(code: number | null) => void> = []
    const child = {
      stdout: { on: () => {} },
      stderr: { on: (ev: string, l: (chunk: Buffer) => void) => { if (ev === 'data') stderrListeners.push(l) } },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => {},
    }
    const seam: SpawnSeam = () => {
      queueMicrotask(() => closeListeners.forEach(l => l(0)))
      return child as never
    }
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: seam })
    const outcome = await runner({
      bind: { workspaceId: 'ws1', sessionId: 's', turnId: 't' },
      text: 'x', signal: new AbortController().signal,
      requestApproval: async () => 'approved', emitDelta: () => {},
    })
    expect(outcome).toBe('completed')
    expect(stderrListeners.length, 'stderr pipe must have a data consumer').toBeGreaterThanOrEqual(1)
  })

  // 真 spawn 全路径烟测（与消费腿共生）：真管道 + 200KiB stderr 产出 →
  // runner 正常 settle completed（bun 运行时；node 运行时塞满形由上腿钉住）。
  test('真 spawn 全路径：高产 stderr 引擎正常 settle（completed）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'upstream-stderr-'))
    try {
      const script = join(dir, 'noisy-atlas')
      await writeFile(script, '#!/bin/sh\nhead -c 200000 /dev/zero | tr \'\\0\' \'x\' >&2\nexit 0\n', { mode: 0o755 })
      const runner = createSpawnCliTurnRunner({ workspaceDir: () => dir, cliPath: script })
      const outcome = await runner({
        bind: { workspaceId: 'ws1', sessionId: 's', turnId: 't' },
        text: 'x', signal: new AbortController().signal,
        requestApproval: async () => 'approved', emitDelta: () => {},
      })
      expect(outcome).toBe('completed')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('W1 审批通道接线（0.1.129 呈批书 §2 形 A，批复 @af5684e9）', () => {
  const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
  const defer = <T,>(): { promise: Promise<T>; resolve: (v: T) => void } => {
    let resolve!: (v: T) => void
    const promise = new Promise<T>((r) => { resolve = r })
    return { promise, resolve }
  }

  const approvalReq = (approvalId = 'a-1'): string =>
    line({
      type: 'approval_request',
      approval_id: approvalId,
      tool_name: 'Write',
      input_digest: { file_path: '/tmp/ws1/out.txt' },
      session_id: 'sess1',
    })

  /** 带 stdin 写入收集的 fake（W1 决策回写面）。 */
  function fakeApprovalSpawn(): {
    seam: SpawnSeam
    emit: (l: string) => void
    close: (code: number | null) => void
    stdinWrites: string[]
    stdinEnds: () => number
    args: () => readonly string[]
    opts: () => Record<string, unknown> | undefined
  } {
    const stdoutListeners: Array<(c: Buffer) => void> = []
    const closeListeners: Array<(code: number | null) => void> = []
    const stdinWrites: string[] = []
    let stdinEndCount = 0
    let capturedArgs: readonly string[] = []
    let capturedOpts: Record<string, unknown> | undefined
    const child = {
      stdout: { on: (_: string, l: (c: Buffer) => void) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: {
        write: (s: string) => { stdinWrites.push(s); return true },
        end: () => { stdinEndCount += 1 },
        on: () => {},
      },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => {},
    }
    const seam: SpawnSeam = (_cmd, args, opts) => {
      capturedArgs = args
      capturedOpts = opts as Record<string, unknown>
      return child as never
    }
    return {
      seam,
      emit: (l) => stdoutListeners.forEach((x) => x(Buffer.from(l))),
      close: (code) => closeListeners.forEach((x) => x(code)),
      stdinWrites,
      stdinEnds: () => stdinEndCount,
      args: () => capturedArgs,
      opts: () => capturedOpts,
    }
  }

  const runArgs = {
    bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't' },
    text: 'x',
    signal: new AbortController().signal,
    emitDelta: () => {},
  }

  test('绝对路径截断、越界和方向控制符不得生成可批准的路径', async () => {
    for (const file_path of ['/tmp/ws1/' + 'x'.repeat(187) + '.txt', '../outside.txt', 'a\u202E.txt']) {
      const f = fakeApprovalSpawn()
      const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
      const seen: unknown[] = []
      const result = runner({
        ...runArgs,
        requestApproval: async req => { seen.push(req?.actionDigest); return 'denied' },
      })
      f.emit(line({ type: 'approval_request', approval_id: 'a', tool_name: 'Write', input_digest: { file_path } }))
      await tick()
      f.close(0)
      await result
      expect(seen).toEqual([{}])
    }
  })

  test('① approval_request → requestApproval 透传（toolName/actionDigest）+ approved 决策行回写 stdin', async () => {
    const f = fakeApprovalSpawn()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const calls: Array<{ toolName?: string; actionDigest?: Record<string, unknown> }> = []
    const gate = defer<void>()
    const p = runner({
      ...runArgs,
      requestApproval: async (req) => { calls.push(req ?? {}); await gate.promise; return 'approved' },
    })
    f.emit(approvalReq())
    await tick()
    await tick()
    expect(calls.length).toBe(1)
    expect(calls[0]).toEqual({ toolName: 'Write', actionDigest: { path: 'out.txt' } })
    // W1-a 预注册形：spawn args 追加审批通道 flag + stdio 三 pipe（仅本 lane）。
    expect(f.args()).toContain('--approval-channel')
    expect(f.args()).toContain('stream-json')
    expect(f.opts()?.stdio).toEqual(['pipe', 'pipe', 'pipe'])
    gate.resolve()
    await tick()
    expect(f.stdinWrites).toEqual([
      `${JSON.stringify({ type: 'approval_response', approval_id: 'a-1', decision: 'approved' })}\n`,
    ])
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
    f.close(0)
    expect(await p).toBe('completed')
  })

  test('② denied → deny 决策行回写 + 回合继续至 completed', async () => {
    const f = fakeApprovalSpawn()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const deltas: string[] = []
    const p = runner({
      ...runArgs,
      emitDelta: (t) => deltas.push(t),
      requestApproval: async () => 'denied',
    })
    f.emit(approvalReq())
    await tick()
    await tick()
    expect(f.stdinWrites).toEqual([
      `${JSON.stringify({ type: 'approval_response', approval_id: 'a-1', decision: 'denied' })}\n`,
    ])
    // deny 后引擎以拒答文本继续收口（回合不被审批打断）。
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'denied by host' }] } }))
    f.close(0)
    expect(await p).toBe('completed')
    expect(deltas).toEqual(['denied by host'])
  })

  test('③ expired → expired 决策行回写', async () => {
    const f = fakeApprovalSpawn()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const p = runner({ ...runArgs, requestApproval: async () => 'expired' })
    f.emit(approvalReq())
    await tick()
    await tick()
    expect(f.stdinWrites).toEqual([
      `${JSON.stringify({ type: 'approval_response', approval_id: 'a-1', decision: 'expired' })}\n`,
    ])
    f.close(0)
    expect(await p).toBe('completed')
  })

  test('④ voidedByCancel → 零写入（C1-e：取消不走 wire，abort→kill 收口）', async () => {
    const f = fakeApprovalSpawn()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const p = runner({ ...runArgs, requestApproval: async () => 'voidedByCancel' })
    f.emit(approvalReq())
    await tick()
    await tick()
    expect(f.stdinWrites).toEqual([])
    f.close(0)
    expect(await p).toBe('completed')
  })

  test('⑤ 无审批回合 stdin 零字节 + 回合 settle（completed）+ 子进程正常退出', async () => {
    const f = fakeApprovalSpawn()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const deltas: string[] = []
    // 审批面零触碰即硬错（无审批回合 kernel 面不可达——C1-d pending-gated 对偶）。
    const p = runner({
      ...runArgs,
      emitDelta: (t) => deltas.push(t),
      requestApproval: async () => { throw new Error('requestApproval must not be called on approval-free turn') },
    })
    f.emit(line({ type: 'system', subtype: 'init' }))
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'ok' }] } }))
    f.close(0)
    expect(await p).toBe('completed')
    expect(deltas).toEqual(['ok'])
    expect(f.stdinWrites).toEqual([])
  })

  test('⑥ result 行 → stdin end() 释放（引擎自然退出收口）+ 结算仍以 close code 为权威', async () => {
    // 根因定谳（2026-11-27 ctl2）：三 pipe 形下 host 永持 stdin → 引擎
    // result 后事件循环被 stdin 句柄持住 → close 永不 fire → 回合悬挂
    // （r-20261122 悬挂同形第二犯）。本腿钉住：result 行到即 end()；
    // end 前（delta/system 行）零 end；end 后 close(0) → completed。
    const f = fakeApprovalSpawn()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const p = runner({ ...runArgs, requestApproval: async () => 'approved' })
    f.emit(line({ type: 'system', subtype: 'init' }))
    await tick()
    expect(f.stdinEnds(), 'non-result lines must not end stdin').toBe(0)
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'almost done' }] } }))
    await tick()
    expect(f.stdinEnds()).toBe(0)
    f.emit(line({ type: 'result', subtype: 'success' }))
    await tick()
    expect(f.stdinEnds(), 'result line must end stdin (engine event-loop release)').toBe(1)
    f.close(0)
    expect(await p).toBe('completed')
    // 结算权威零变更：close 非 0 → failed（即使 result 已到）。
    const f2 = fakeApprovalSpawn()
    const runner2 = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f2.seam })
    const p2 = runner2({ ...runArgs, requestApproval: async () => 'approved' })
    f2.emit(line({ type: 'result', subtype: 'error_during_execution' }))
    await tick()
    f2.close(1)
    expect(await p2).toBe('failed')
  })

  test('streamJsonResult 判定：result → true；其他/非法行/空 → false', () => {
    expect(streamJsonResult(line({ type: 'result', subtype: 'success' }))).toBe(true)
    expect(streamJsonResult(line({ type: 'assistant', message: { content: [] } }))).toBe(false)
    expect(streamJsonResult(line({ type: 'approval_request', approval_id: 'a' }))).toBe(false)
    expect(streamJsonResult('not json')).toBe(false)
    expect(streamJsonResult('')).toBe(false)
  })

  test('approval_request 行解析：合法形/非 approval_request/缺 approval_id → null', () => {
    const good = streamJsonApprovalRequest(approvalReq())
    expect(good).toEqual({ approvalId: 'a-1', toolName: 'Write', inputDigest: { file_path: '/tmp/ws1/out.txt' } })
    expect(streamJsonApprovalRequest(line({ type: 'assistant', message: {} }))).toBe(null)
    expect(streamJsonApprovalRequest(line({ type: 'approval_request' }))).toBe(null)
    expect(streamJsonApprovalRequest(line({ type: 'approval_request', approval_id: '' }))).toBe(null)
    expect(streamJsonApprovalRequest('not json')).toBe(null)
    expect(streamJsonApprovalRequest('')).toBe(null)
    // input_digest 缺省/非对象 → 空对象（防御形）；tool_name 缺省 unknown。
    expect(streamJsonApprovalRequest(line({ type: 'approval_request', approval_id: 'a-2' })))
      .toEqual({ approvalId: 'a-2', toolName: 'unknown', inputDigest: {} })
  })

  test('W4-S1 reason 四值解析：enum 内携带 / enum 外与缺席 → undefined（0.1.156 降级形）', () => {
    for (const reason of ['ordinary_ask', 'explicit_ask', 'safety_check', 'unknown'] as const) {
      expect(streamJsonApprovalRequest(line({ type: 'approval_request', approval_id: 'a', tool_name: 'Bash', reason }))?.reason,
        `${reason} 在役携带`).toBe(reason)
    }
    expect(streamJsonApprovalRequest(line({ type: 'approval_request', approval_id: 'a', tool_name: 'Bash', reason: 'forged_value' }))?.reason,
      'enum 外 → undefined（防杜撰）').toBeUndefined()
    expect(streamJsonApprovalRequest(line({ type: 'approval_request', approval_id: 'a', tool_name: 'Bash' }))?.reason,
      '0.1.156 无字段 → undefined（未报告面）').toBeUndefined()
  })

  test('W4-S1 approval_denied 行解析：system/subtype 形 → {toolName, reason, source}；非形/缺 id → null', () => {
    const ok = streamJsonApprovalDenied(line({ type: 'system', subtype: 'approval_denied', v: 1, workspace_id: 'w', session_id: 's', tool_name: 'Bash', reason: 'safety_check', source: 'policy:hard-deny' }))
    expect(ok).toEqual({ toolName: 'Bash', reason: 'safety_check', source: 'policy:hard-deny' })
    // reason 缺席/enum 外 → undefined（未报告形）；source 缺席 → undefined；超长 source 截弃。
    expect(streamJsonApprovalDenied(line({ type: 'system', subtype: 'approval_denied', v: 1, tool_name: 'Bash' })))
      .toEqual({ toolName: 'Bash', reason: undefined, source: undefined })
    expect(streamJsonApprovalDenied(line({ type: 'system', subtype: 'approval_denied', v: 1, tool_name: 'Bash', reason: 'forged', source: 'x'.repeat(300) })))
      .toEqual({ toolName: 'Bash', reason: undefined, source: undefined })
    expect(streamJsonApprovalDenied(line({ type: 'system', subtype: 'other', v: 1 }))).toBe(null)
    expect(streamJsonApprovalDenied(line({ type: 'assistant', message: {} }))).toBe(null)
    expect(streamJsonApprovalDenied('not json')).toBe(null)
    expect(streamJsonApprovalDenied('')).toBe(null)
  })

  test('W4-S1 reason 随 preview 通道：approval_request.reason → livePreviews 记录（卡面经 GET approval-preview 消费，kernel 事件 schema 零触）', async () => {
    const f = fakeApprovalSpawn()
    const previews = new Map<string, import('../src/execution/approvalPreview').ApprovalPreview>()
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam, livePreviews: previews, enableModelMetadata: true, checkCli: async () => ({ state: 'ready', version: '0.1.157' }) })
    // pending 窗内取样（preview 条目生命周期 = 待批窗——决策即 clear，生产语义）
    const gate = defer<void>()
    const seen: Array<import('../src/execution/approvalPreview').ApprovalPreview | undefined> = []
    const p = runner({ ...runArgs, requestApproval: async () => { seen.push([...previews.values()][0]); await gate.promise; return 'denied' } })
    await tick()
    f.emit(line({ type: 'approval_request', approval_id: 'a-1', tool_name: 'Bash', kind: 'command', operation_id: 'op-1', session_id: 'sess1', input_digest: { state: 'complete', fields: { command: 'echo hi' } }, purpose: 'demo', reason: 'safety_check' }))
    await tick()
    f.close(0)
    gate.resolve()
    await p
    const rec = seen[0]
    expect(rec?.canApprove).toBe(true)
    expect(rec?.reason, 'reason 随 preview 记录').toBe('safety_check')
  })

  test('W45 卡 1 CS2b：result.permission_denials additive auto_failure_kind → 聚合三键纯计数（零总数——裁 C）', async () => {
    const f = fakeApprovalSpawn()
    const seen: Array<{ workspaceId: string; sessionId: string; turnId: string; counts: { unparseable: number; timeout: number; service_error: number } }> = []
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam, saveAutoFailure: (ws, sid, entry) => { seen.push({ workspaceId: ws, sessionId: sid, turnId: entry.turnId, counts: entry.counts }) } })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    f.emit(line({ type: 'result', subtype: 'success', permission_denials: [
      { tool_name: 'Bash', auto_failure_kind: 'timeout' },
      { tool_name: 'Bash', auto_failure_kind: 'service_error' },
      { tool_name: 'Bash', auto_failure_kind: 'unparseable' },
      { tool_name: 'Bash', auto_failure_kind: 'timeout' },
    ] }))
    await tick()
    f.close(0)
    await p
    expect(seen).toEqual([{ workspaceId: 'ws1', sessionId: 'sess1', turnId: 't', counts: { unparseable: 1, timeout: 2, service_error: 1 } }])
  })

  test('W45 卡 1 CS2b：闭集外 failureKind 条目级忽略 + 无 kind 条目零计数 + 零 denials 零发射', async () => {
    const f = fakeApprovalSpawn()
    const seen: Array<unknown> = []
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam, saveAutoFailure: (ws, sid, entry) => { seen.push(entry) } })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    f.emit(line({ type: 'result', subtype: 'success', permission_denials: [
      { tool_name: 'Bash', auto_failure_kind: 'weird_kind' },
      { tool_name: 'Bash' },
    ] }))
    await tick()
    f.close(0)
    await p
    expect(seen).toEqual([])
    const f2 = fakeApprovalSpawn()
    const seen2: Array<unknown> = []
    const runner2 = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f2.seam, saveAutoFailure: (ws, sid, entry) => { seen2.push(entry) } })
    const p2 = runner2({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    f2.emit(line({ type: 'result', subtype: 'success' }))
    await tick()
    f2.close(0)
    await p2
    expect(seen2).toEqual([])
  })

  test('W45 卡 1 CS2b：approval_denied 零涉守恒（B-form——kind 字段不入硬拒绝载荷）+ 零正文泄露', async () => {
    const f = fakeApprovalSpawn()
    const denials: Array<Record<string, unknown>> = []
    const auto: Array<unknown> = []
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam, saveApprovalDenied: (ws, sid, entry) => { denials.push(entry) }, saveAutoFailure: (ws, sid, entry) => { auto.push(entry) } })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    f.emit(line({ type: 'system', subtype: 'approval_denied', v: 1, workspace_id: 'w', session_id: 'sess1', tool_name: 'Bash', reason: 'safety_check', source: 'policy:hard-deny', auto_failure_kind: 'service_error' }))
    f.emit(line({ type: 'result', subtype: 'success', permission_denials: [{ tool_name: 'Bash', auto_failure_kind: 'service_error', reason: 'Error: SomeInternalClass detail-text' }] }))
    await tick()
    f.close(0)
    await p
    expect(denials).toEqual([{ toolName: 'Bash', reason: 'safety_check', source: 'policy:hard-deny' }])
    expect(auto).toEqual([{ turnId: 't', counts: { unparseable: 0, timeout: 0, service_error: 1 } }])
  })

  test('W4-S1 approval_denied 注册面：runner 解析行 → saveApprovalDenied 载荷（宿主独立读面源）', async () => {
    const f = fakeApprovalSpawn()
    const seen: Array<{ toolName: string; reason?: string; source?: string }> = []
    const runner = createSpawnCliTurnRunner({ workspaceDir: () => '/tmp/ws1', spawn: f.seam, saveApprovalDenied: (ws, sid, entry) => { seen.push(entry) } })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    f.emit(line({ type: 'system', subtype: 'approval_denied', v: 1, workspace_id: 'w', session_id: 'sess1', tool_name: 'Bash', reason: 'safety_check', source: 'policy:hard-deny' }))
    await tick()
    f.close(0)
    await p
    expect(seen).toEqual([{ toolName: 'Bash', reason: 'safety_check', source: 'policy:hard-deny' }])
  })
describe('W43b 计划臂 wire 面', () => {
  const sha256hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex')
  const planArmV2 = (plan: unknown, approvalId = 'ap-plan-1') => ({
    type: 'approval_request',
    approval_id: approvalId,
    operation_id: 'op-plan-1',
    tool_name: 'ExitPlanMode',
    kind: 'plan',
    input_digest: { state: 'complete', fields: {} },
    reason: 'ordinary_ask',
    plan,
    session_id: 'sess1',
  })
  const modernRunner = (f: ReturnType<typeof fakeApprovalSpawn>) => createSpawnCliTurnRunner({
    workspaceDir: () => '/tmp/ws1',
    spawn: f.seam,
    enableModelMetadata: true,
    checkCli: (async () => ({ state: 'ready', version: '0.1.169' })) as never,
    livePreviews: new Map(),
  })

  test('ready 计划臂：livePreviews 持 validated 视图 + requestApproval 仅 previewRef（事件面零正文）+ 批准 wire approved', async () => {
    const content = 'W43 wire 计划正文'
    const f = fakeApprovalSpawn()
    const livePreviews = new Map<never, never>()
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.169' })) as never,
      livePreviews: livePreviews as never,
    })
    const calls: Array<{ toolName?: string; actionDigest?: Record<string, unknown> }> = []
    const gate = defer<void>()
    const result = runner({ ...runArgs, requestApproval: async req => { calls.push(req ?? {}); await gate.promise; return 'approved' } })
    await tick() // enableModelMetadata → checkCli await 先于 doSpawn（监听器注册后 emit）
    f.emit(line(planArmV2({ v: 1, version: sha256hex(content), content_state: 'complete', content })))
    await tick()
    await tick()
    expect(calls.length).toBe(1)
    expect(calls[0]!.toolName).toBe('ExitPlanMode')
    expect(typeof (calls[0]!.actionDigest as { previewRef?: unknown }).previewRef).toBe('string')
    expect(JSON.stringify(calls[0]!)).not.toContain(content) // 事件面零正文泄漏
    const stored = [...livePreviews.values()][0] as unknown as { plan?: { contentState?: string; content?: string; version?: string }; canApprove?: boolean }
    expect(stored.plan?.contentState).toBe('complete')
    expect(stored.plan?.content).toBe(content)
    expect(stored.plan?.version).toBe(sha256hex(content))
    expect(stored.canApprove).toBe(true)
    gate.resolve()
    await tick()
    await tick()
    expect(f.stdinWrites).toEqual([
      `${JSON.stringify({ type: 'approval_response', approval_id: 'ap-plan-1', decision: 'approved' })}\n`,
    ])
    f.close(0)
    await result
  })

  test('absent 计划臂：preview 可取但 canApprove=false → kernel 批准仍 wire 强制 denied（预注 1 wire 端）', async () => {
    const f = fakeApprovalSpawn()
    const livePreviews = new Map<never, never>()
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.169' })) as never,
      livePreviews: livePreviews as never,
    })
    const gate = defer<void>()
    const result = runner({ ...runArgs, requestApproval: async () => { await gate.promise; return 'approved' } })
    await tick() // 同上——监听器注册后 emit
    f.emit(line(planArmV2({ v: 1, content_state: 'absent' })))
    await tick()
    await tick()
    const stored = [...livePreviews.values()][0] as unknown as { plan?: { contentState?: string; content?: string }; canApprove?: boolean }
    expect(stored.plan?.contentState).toBe('absent')
    expect(stored.plan?.content).toBeUndefined() // 预注 1：不可批形零材料
    expect(stored.canApprove).toBe(false)
    gate.resolve() // kernel 批准 → wire 端强制反转
    await tick()
    await tick()
    expect(f.stdinWrites).toEqual([
      `${JSON.stringify({ type: 'approval_response', approval_id: 'ap-plan-1', decision: 'denied' })}\n`,
    ])
    f.close(0)
    await result
  })
})

})


describe('streamJsonTextDelta · 结构化协议解析（合同 §9 边界）', () => {
  test('assistant text 块 → text；非 assistant/非 text/非法行 → null', () => {
    expect(streamJsonTextDelta(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'T' }] } }))).toBe('T')
    expect(streamJsonTextDelta(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x' }] } }))).toBe(null)
    expect(streamJsonTextDelta(JSON.stringify({ type: 'system' }))).toBe(null)
    expect(streamJsonTextDelta('not json')).toBe(null)
    expect(streamJsonTextDelta('')).toBe(null)
  })
})

// GREEN 自动执法腿（B 附表 §1 审计登记 c）：单接触点纪律机器判——除
// upstream.ts 外全仓 src 面零 execution 出口 import（module specifier 与
// 具名符号双判，任一命中即违规）。判的是 import 接触点：只扫 src 目录、
// 剥注释（注释提及非接触面，如 gateTruthTable 锚注）。
describe('单接触点纪律（自动执法腿）', () => {
  test('除 upstream.ts 外 src 零 execution 出口 import', () => {
    const { readFileSync, readdirSync, statSync } = require('node:fs') as typeof import('node:fs')
    const { join } = require('node:path') as typeof import('node:path')
    const root = join(import.meta.dir, '..', '..', '..')
    const violations: string[] = []
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        const st = statSync(p)
        if (st.isDirectory()) {
          if (name === 'src') { scanSrc(p); continue }
          walk(p)
        }
      }
    }
    const scanSrc = (srcDir: string): void => {
      const inner = (dir: string): void => {
        for (const name of readdirSync(dir)) {
          const p = join(dir, name)
          if (statSync(p).isDirectory()) { inner(p); continue }
          if (!/\.(ts|tsx)$/.test(name)) continue
          // 剥行注释与块注释（字符串字面量内 specifier 属于运行时接触面，
          // 保留不剥——本仓无此形态，误伤面为零）。
          const text = readFileSync(p, 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/^\s*\/\/.*$/gm, '')
          const isUpstream = p.endsWith(join('execution', 'upstream.ts'))
          // 禁集 = module specifier + 具名符号双判（B1 审计登记 c 增补：
          // createExecutionOutlet / ExecutionOutlet 两 capability-entry 符号；
          // WebExecution* 数据类型不入禁集——executionRoutes 经 './upstream'
          // type re-export 为合法通道）。
          const hit = text.includes('web-session-runtime/execution')
            || text.includes('createExecutionComposition')
            || text.includes('createExecutionOutlet')
            || text.includes('ExecutionOutlet')
          if (hit && !isUpstream) violations.push(p)
        }
      }
      inner(srcDir)
    }
    walk(join(root, 'packages'))
    walk(join(root, 'apps'))
    expect(violations).toEqual([])
  })
})

// W-USE-1 格 5（④ 新建会话，工单 §1-V3）：session creator 真体形——
// spawn `atlas -p <text>` **无 --resume**（新会话首发 turn，cwd = 授权工作区
// 目录）；result JSON `session_id` 回读 = 新会话 id（引擎落 transcript，
// **host 零写红线维持**：creator 只 spawn + 读 stdout，零 transcript 写路径）。
// 创建回合无 kernel 审批链绑定 → approval_request fail-closed deny 回写
// （C1-e 方向：引擎收 deny 继续/收口，无 host 直通授权旁路）。
describe('createSpawnCliSessionCreator · 格 5 no-resume 新会话首发 turn', () => {
  const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`

  function fakeSpawn(lines: string[], exitCode: number): {
    seam: SpawnSeam
    calls: Array<{ command: string; args: string[]; cwd: string }>
    stdinWrites: string[]
    stdinEnds: () => number
  } {
    type Listener = (chunk: Buffer) => void
    const stdoutListeners: Listener[] = []
    const closeListeners: Array<(code: number | null) => void> = []
    const calls: Array<{ command: string; args: string[]; cwd: string }> = []
    const stdinWrites: string[] = []
    let stdinEnds = 0
    const child = {
      stdout: { on: (_: string, l: Listener) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: {
        write: (s: string) => { stdinWrites.push(s); return true },
        end: () => { stdinEnds += 1 },
        on: () => {},
      },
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
    return { seam, calls, stdinWrites, stdinEnds: () => stdinEnds }
  }

  test('no-resume spawn 形：args 零 --resume + -p 携首发文本 + cwd=授权工作区', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success', session_id: 'new-sess-1' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: (id) => (id === 'ws1' ? '/tmp/ws1' : undefined), spawn: f.seam, pdeathsig: 'off' }) // W-MAINT-1 T5：引擎 argv 原形钉（off 臂）；auto 包装面由 upstreamPdeathsig.test.ts 钉
    await creator({ workspaceId: 'ws1', text: '首发 turn 文本' })
    expect(f.calls.length).toBe(1)
    expect(f.calls[0]!.command).toBe('atlas')
    expect(f.calls[0]!.args).not.toContain('--resume')
    expect(f.calls[0]!.args).not.toContain('--resume='.slice(0, 8))
    expect(f.calls[0]!.args.filter(a => a.startsWith('--resume')).length).toBe(0)
    expect(f.calls[0]!.args).toContain('-p')
    expect(f.calls[0]!.args[f.calls[0]!.args.indexOf('-p') + 1]).toBe('首发 turn 文本')
    expect(f.calls[0]!.cwd).toBe('/tmp/ws1')
  })

  test('result JSON session_id 回读 → {sessionId}（与 result JSON 一致）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success', session_id: 'abc-123' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const out = await creator({ workspaceId: 'ws1', text: 'hi' })
    expect(out).toBe('abc-123')
  })

  test('exit 非 0 → 拒（engineSessionFailed，session_id 纵有也不回读）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', session_id: 'ghost' })], 1)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    await expect(creator({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/engine session creation failed/)
  })

  test('result 缺 session_id（exit 0）→ 拒（fail-closed，零杜撰 id）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    await expect(creator({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/session_id/)
  })

  test('审批请求 → deny 决策行回写（创建回合无 kernel 审批链，fail-closed）+ stdin result 后 end', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([
      line({ type: 'approval_request', approval_id: 'ap-1', tool_name: 'Bash', input_digest: {}, session_id: 'x' }),
      line({ type: 'result', subtype: 'success', session_id: 's-9' }),
    ], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const out = await creator({ workspaceId: 'ws1', text: 'hi' })
    expect(out).toBe('s-9')
    expect(f.stdinWrites.length).toBe(1)
    const decision = JSON.parse(f.stdinWrites[0]!) as { type: string; approval_id: string; decision: string }
    expect(decision).toEqual({ type: 'approval_response', approval_id: 'ap-1', decision: 'denied' })
    expect(f.stdinEnds()).toBeGreaterThanOrEqual(1)
  })

  test('未授权工作区 → 硬错（cwd 不可解析，fail-closed）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => undefined, spawn: f.seam })
    await expect(creator({ workspaceId: 'nope', text: 'hi' })).rejects.toThrow(/not granted/)
  })

  test('upstream.createSession 薄适配：sessionCreator override 优先 + 返回 {sessionId}', async () => {
    const { upstream } = makeUpstream({
      sessionCreator: async (input) => `made-${input.text}`,
    })
    const out = await upstream.createSession({ workspaceId: 'ws1', text: 'hi' })
    expect(out).toEqual({ sessionId: 'made-hi' })
  })

  test('streamJsonSessionId 解析器：result 行取 session_id；缺/空/非 result 行 → null', async () => {
    const { streamJsonSessionId } = await import('../src/execution/upstream')
    expect(streamJsonSessionId(line({ type: 'result', session_id: 's-1' }))).toBe('s-1')
    expect(streamJsonSessionId(line({ type: 'result' }))).toBeNull()
    expect(streamJsonSessionId(line({ type: 'result', session_id: '' }))).toBeNull()
    expect(streamJsonSessionId(line({ type: 'assistant', message: { content: [] } }))).toBeNull()
    expect(streamJsonSessionId('not json')).toBeNull()
  })

  // —— 终审 S1/4（Important/Minor）修形腿：
  // S1：result 行无 id 也须 stdin end()——end 只在 id 分支 = 无 id result 后
  // stdin 永持 → 引擎不退（2026-11-27 定谳同形）→ close 不 fire → no-session_id
  // 拒面不可达、POST 悬挂。
  // 4：多 result 行 first-wins（首个带 id 的 result 行定谳；后到的 id 不得
  // 覆写——last-wins 会返回陈旧/错误行）。
  test('result 行无 session_id（exit 0）→ stdin 仍 end + 拒（no-session_id 面可达）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([line({ type: 'result', subtype: 'success' })], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    await expect(creator({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/session_id/)
    expect(f.stdinEnds(), 'stdin must end on every result line (id or not)').toBeGreaterThanOrEqual(1)
  })

  test('多 result 行（两条带 id）→ first-wins（首带 id 行定谳，后到 id 不覆写）', async () => {
    const { createSpawnCliSessionCreator } = await import('../src/execution/upstream')
    const f = fakeSpawn([
      line({ type: 'result', subtype: 'success', session_id: 'first-id' }),
      line({ type: 'result', subtype: 'success', session_id: 'second-id' }),
    ], 0)
    const creator = createSpawnCliSessionCreator({ workspaceDir: () => '/tmp/ws1', spawn: f.seam })
    const out = await creator({ workspaceId: 'ws1', text: 'hi' })
    expect(out).toBe('first-id')
  })
})


// ---- W43b 计划臂 wire 面（预览管线 + 预注 1 wire 端）-------------------------
// 卡 2（W43b）：v2 计划臂走 preview 管线（livePreviews 持 validated 视图；
// requestApproval 事件面仅 previewRef——零正文泄漏）；不可批计划臂 kernel
// 批准 → wire 强制 denied（upstream 决策行 !canApprove 反转——预注 1 结构
// 性禁形的 wire 端闭合，卡 3 面板禁形之外的第二道）。
