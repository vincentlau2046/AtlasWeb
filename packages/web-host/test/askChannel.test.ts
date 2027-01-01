import { describe, expect, test } from 'bun:test'
import { createAskChannelBridge, createSpawnCliSessionCreator, createSpawnCliTurnRunner, streamJsonAskRequest } from '../src/execution/upstream'
import { supportsAskChannel } from '../src/execution/taskSnapshot'
import type { AskEngineReceipt } from '../src/execution/webTurnEvidence'

// W-0140 卡 1：AC-06 答案通道消费面（P40 §8.2 契约钉形，Atlasweb-review 双签在案）。
//
// **wire 形（引擎 p40-ac06 askChannel.ts 实读）**：
// - stdout：{"type":"ask_user_request","v":1,"ask_id","tool_name","questions":[...全量结构化],"session_id"}
// - stdin：{"type":"ask_user_response","ask_id","answers":{<questionText>:<answer>},"annotations"?:{...},"session_id"?}
// - allowedKeys 闭集 {type,ask_id,answers,annotations,session_id}——审批语义字段 = 额外键 fail-closed
// - 原子性（全覆盖/零未知键/全串值）+ resolved 集合一次性 + pending-gated + hub 双向反集
//
// **review 预审焦点承载**：② 审批链零触碰结构性（读分派后置 + approval 行零触碰逐字不变）
// ③ 版本门降级兼容 ④ 镜像校验链（404 miss/409 一次性/400 原子性/白名单构造）。

const line = (obj: unknown): string => `${JSON.stringify(obj)}\n`
const tick = (): Promise<void> => new Promise(r => setTimeout(r, 0))
const defer = <T,>(): { promise: Promise<T>; resolve: (v: T) => void } => {
  let resolve!: (v: T) => void
  const promise = new Promise<T>(r => { resolve = r })
  return { promise, resolve }
}

describe('supportsAskChannel（版本门——降级兼容）', () => {
  test('0.1.162+ = true；0.1.161 及更早 = false；畸形 = false', () => {
    expect(supportsAskChannel('0.1.162')).toBe(true)
    expect(supportsAskChannel('0.2.0')).toBe(true)
    expect(supportsAskChannel('1.0.0')).toBe(true)
    expect(supportsAskChannel('0.1.161')).toBe(false)
    expect(supportsAskChannel('0.1.159')).toBe(false)
    expect(supportsAskChannel(undefined)).toBe(false)
    expect(supportsAskChannel('garbage')).toBe(false)
  })
})

describe('streamJsonAskRequest（读分派——type 精确 + 双向反集）', () => {
  const req = {
    type: 'ask_user_request', v: 1, ask_id: 'ask-1', tool_name: 'AskUserQuestion',
    questions: [
      { question: '用哪个库?', header: '选型', options: [{ label: 'A' }, { label: 'B' }], multiSelect: false },
      { question: '备注?', header: '补充', options: [], multiSelect: false },
    ],
    session_id: 'sess1',
  }

  test('ask_user_request 全形命中（载荷透传零改写）', () => {
    expect(streamJsonAskRequest(line(req))).toEqual({
      askId: 'ask-1',
      toolName: 'AskUserQuestion',
      questions: req.questions,
      sessionId: 'sess1',
    })
  })

  test('双向反集：approval_request / approval_response / 畸形行 → null（零触碰）', () => {
    expect(streamJsonAskRequest(line({ type: 'approval_request', approval_id: 'a', tool_name: 'Write', input_digest: {} }))).toBeNull()
    expect(streamJsonAskRequest(line({ type: 'approval_response', approval_id: 'a', decision: 'approved' }))).toBeNull()
    expect(streamJsonAskRequest(line({ type: 'ask_user_request', v: 1 }))).toBeNull() // ask_id 缺失 fail-closed
    expect(streamJsonAskRequest(line({ type: 'ask_user_request', v: 1, ask_id: '', tool_name: 'T', questions: [] }))).toBeNull()
    expect(streamJsonAskRequest('not json')).toBeNull()
    expect(streamJsonAskRequest('')).toBeNull()
  })
})

describe('runner ask 通道接线（分派后置 + onAskRequest 转发 + 答案回写白名单）', () => {
  const runArgs = {
    bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't' },
    text: 'x',
    signal: new AbortController().signal,
    emitDelta: () => {},
  }

  function fakeSpawn(): {
    seam: import('../src/execution/upstream').SpawnSeam
    emit: (l: string) => void
    close: (code: number | null) => void
    stdinWrites: string[]
    args: () => readonly string[]
  } {
    const stdoutListeners: Array<(c: Buffer) => void> = []
    const closeListeners: Array<(code: number | null) => void> = []
    const stdinWrites: string[] = []
    let capturedArgs: readonly string[] = []
    const child = {
      stdout: { on: (_: string, l: (c: Buffer) => void) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: {
        write: (s: string) => { stdinWrites.push(s); return true },
        end: () => {},
        on: () => {},
      },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => {},
    }
    const seam: import('../src/execution/upstream').SpawnSeam = (_cmd, args) => {
      capturedArgs = args
      return child as never
    }
    return { seam, emit: l => stdoutListeners.forEach(x => x(Buffer.from(l))), close: c => closeListeners.forEach(x => x(c)), stdinWrites, args: () => capturedArgs }
  }

  test('版本门：version ≥0.1.162 → args 含 --ask-channel stream-json；<0.1.162 → 零 flag', async () => {
    for (const [version, expectFlag] of [['0.1.162', true], ['0.1.161', false]] as const) {
      const f = fakeSpawn()
      const runner = createSpawnCliTurnRunner({
        workspaceDir: () => '/tmp/ws1',
        spawn: f.seam,
        enableModelMetadata: true,
        checkCli: (async () => ({ state: 'ready', version })) as never,
      })
      const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
      await tick() // enableModelMetadata → await checkCli 让出：listener 注册后再 emit/close
      f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
      f.close(0)
      await p
      const has = f.args().includes('--ask-channel')
      expect(has, `version ${version}`).toBe(expectFlag)
      if (expectFlag) expect(f.args()[f.args().indexOf('--ask-channel') + 1]).toBe('stream-json')
    }
  })

  test('协商回执绑定原进程，忽略异域、乱序和重复事件', async () => {
    const f = fakeSpawn()
    const sid = '79d53832-8d87-49ca-a552-3d2a24db52a0'
    const receipts: unknown[] = []
    const bridge = createAskChannelBridge((...receipt) => receipts.push(receipt))
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.182' })) as never,
      capabilities: async () => ({ workspaceId: 'engine-ws', model: null, auto: false, bypass: false, rules: false }),
      turnEvidenceCapabilities: async () => ({ diagnostic: false, end: true, consumed: true, record: false }),
      takeNewSession: () => true,
      askBridge: bridge,
    })
    const p = runner({ ...runArgs, bind: { ...runArgs.bind, sessionId: sid }, requestApproval: async () => 'denied' })
    await tick()
    const arg = (key: string) => f.args()[f.args().indexOf(key) + 1]
    expect(arg('--ask-end-version')).toBe('1')
    expect(arg('--ask-consumed-version')).toBe('1')
    expect(f.args()).not.toContain('--ask-diagnostic-version')
    const request = { type: 'ask_user_request', session_id: sid, ask_id: 'ask1', questions: [{ question: '方案？' }] }
    const receipt = { v: 1, type: 'system', subtype: 'ask_user_settled', workspace_id: 'engine-ws',
      session_id: sid, turn_id: arg('--web-turn-id'), run_id: arg('--web-run-id'),
      ask_id: 'ask1', sequence: 2, status: 'answered', reason: 'answer_consumed' }
    f.emit(line(request))
    expect(bridge.settle('ws1', sid, 'ask1', { answers: { '方案？': '甲' } })).toBe('settled')
    expect(bridge.settle('ws1', sid, 'ask1', { answers: { '方案？': '乙' } })).toBe('alreadyAnswered')
    expect(f.stdinWrites).toHaveLength(1)
    f.emit(line({ ...receipt, workspace_id: 'other', sequence: 90 }))
    f.emit(line({ ...receipt, session_id: 'other', sequence: 91 }))
    f.emit(line({ ...receipt, run_id: 'other', sequence: 92 }))
    f.emit(line({ ...receipt, ask_id: 'other', sequence: 93 }))
    expect(receipts).toEqual([])
    f.emit(line(receipt))
    f.emit(line({ ...request, ask_id: 'ask2' }))
    f.emit(line({ ...receipt, ask_id: 'ask2', sequence: 1, status: 'closed', reason: 'stdin_eof' }))
    f.emit(line({ ...receipt, ask_id: 'ask2', sequence: 3, status: 'closed', reason: 'stdin_eof' }))
    f.emit(line(receipt))
    f.emit(line({ ...request, ask_id: 'ask3' }))
    expect(bridge.settle('ws1', sid, 'ask3', { answers: { '方案？': '甲' } })).toBe('settled')
    f.close(0)
    await p
    expect(receipts).toEqual([
      ['ws1', sid, 'ask1', 'consumed'],
      ['ws1', sid, 'ask2', 'eof'],
      ['ws1', sid, 'ask3', 'unconfirmed'],
    ])
  })

  test('onAskRequest 转发（载荷透传）+ 答案回写 allowedKeys 白名单构造 + 一次性（已答 = alreadyAnswered 零二次写）', async () => {
    const f = fakeSpawn()
    const seen: Array<Record<string, unknown>> = []
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.162' })) as never,
      onAskRequest: (ws, sid, entry) => { seen.push({ ws, sid, ...entry }) },
      askAnswerer: (fn) => { answer = fn },
    })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick() // 同上：await checkCli 让出后 listener 才注册
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-1', tool_name: 'AskUserQuestion',
      questions: [{ question: '用哪个库?', header: '选型', options: [{ label: 'A' }, { label: 'B' }], multiSelect: false }],
      session_id: 'sess1',
    }))
    await tick()
    // 载荷透传零改写转发（ws/sid + askId/toolName/questions/sessionId）。
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ ws: 'ws1', sid: 'sess1', askId: 'ask-1', toolName: 'AskUserQuestion' })
    // 答案回写：allowedKeys 白名单构造（零审批语义字段/零多余键）。
    expect(answer?.('ws1', 'sess1', 'ask-1', { answers: { '用哪个库?': 'A' } })).toBe('settled')
    const written = JSON.parse(f.stdinWrites[f.stdinWrites.length - 1]!) as Record<string, unknown>
    expect(Object.keys(written).sort()).toEqual(['answers', 'ask_id', 'session_id', 'type'])
    expect(written).toMatchObject({ type: 'ask_user_response', ask_id: 'ask-1', answers: { '用哪个库?': 'A' }, session_id: 'sess1' })
    // 一次性：同 ask_id 二次 = alreadyAnswered（resolved 镜像，零二次 stdin 写）。
    const writesBefore = f.stdinWrites.length
    expect(answer?.('ws1', 'sess1', 'ask-1', { answers: { '用哪个库?': 'B' } })).toBe('alreadyAnswered')
    expect(f.stdinWrites.length).toBe(writesBefore)
    // 未知 ask_id = unknown（404 镜像）。
    expect(answer?.('ws1', 'sess1', 'ask-nope', { answers: { q: 'a' } })).toBe('unknown')
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
    f.close(0)
    await p
  })

  test('sink 域绑定复核（安全 HIGH 纵深第二层）：异 ws/异 sid 身份答活 ask → unknown 零 stdin 写', async () => {
    const f = fakeSpawn()
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.162' })) as never,
      askAnswerer: (fn) => { answer = fn },
    })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-x', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))
    await tick()
    const writesBefore = f.stdinWrites.length
    // 跨工作区身份 + 跨会话身份 → sink 复核拒（'unknown'——域绑定 tuple 不配零写面）。
    expect(answer?.('ws2', 'sess1', 'ask-x', { answers: { q: 'a' } })).toBe('unknown')
    expect(answer?.('ws1', 'sess9', 'ask-x', { answers: { q: 'a' } })).toBe('unknown')
    expect(f.stdinWrites.length).toBe(writesBefore)
    // 正主身份放行（域绑定 tuple 配 = settled）。
    expect(answer?.('ws1', 'sess1', 'ask-x', { answers: { q: 'a' } })).toBe('settled')
    expect(f.stdinWrites.length).toBe(writesBefore + 1)
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
    f.close(0)
    await p
  })

  test('approval 链零触碰（逐字守恒）：approval_request 照旧走 requestApproval + approval_response 行进 ask 分派 = null 零转发', async () => {
    const f = fakeSpawn()
    const seen: unknown[] = []
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.162' })) as never,
      onAskRequest: (ws, sid, entry) => { seen.push(entry) },
    })
    const gate = defer<void>()
    const p = runner({ ...runArgs, requestApproval: async () => { await gate.promise; return 'approved' } })
    await tick() // 同上
    f.emit(line({ type: 'approval_request', approval_id: 'a', tool_name: 'Write', input_digest: {} }))
    await tick()
    expect(seen).toHaveLength(0) // approval 行零进 ask 窗（反向分集）
    gate.resolve()
    await tick()
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
    f.close(0)
    await p
  })

  test('EOF/child close：pending 清理 + 后续 answer = unknown（ask 失败随回合亡，无默认代选）', async () => {
    const f = fakeSpawn()
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.162' })) as never,
      askAnswerer: (fn) => { answer = fn },
    })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick() // 同上：await checkCli 让出后 listener 才注册
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-eof', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))
    await tick()
    f.close(null) // 引擎亡（EOF 镜像）
    await p.catch(() => {})
    expect(answer?.('ws1', 'sess1', 'ask-eof', { answers: { q: 'a' } })).toBe('unknown')
  })

  // —— 0.1.40 发布 gate 预注册：Codex 复核五条补充验收腿（宿主域 bun 形）
  test('gate 腿 a：stdin 写失败≠成功报告——definite failure（writableEnded/throw）→ unknown + pending 保留；write false = backpressure 缓冲接受 → settled 零重试（exactly-once）', async () => {
    const stdoutListeners: Array<(c: Buffer) => void> = []
    const closeListeners: Array<(code: number | null) => void> = []
    const writes: string[] = []
    const sink: { state: 'ok' | 'backpressure' | 'ended' | 'throw' } = { state: 'backpressure' }
    const child = {
      stdout: { on: (_: string, l: (c: Buffer) => void) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: {
        get writableEnded() { return sink.state === 'ended' },
        get destroyed() { return false },
        write: (s: string) => {
          if (sink.state === 'throw') throw new Error('EPIPE')
          if (sink.state === 'backpressure') { writes.push(s); return false } // 缓冲接受（非失败）
          writes.push(s)
          return true
        },
        end: () => {},
        on: () => {},
      },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => {},
    }
    const emit = (l: string) => stdoutListeners.forEach(x => x(Buffer.from(l)))
    const seam: import('../src/execution/upstream').SpawnSeam = () => child as never
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.166' })) as never,
      askAnswerer: (fn) => { answer = fn },
    })
    const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-w1', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))
    await tick()
    // backpressure（write false）= 缓冲接受 → settled（零重试——exactly-once：false 重试 = 双写违规）。
    expect(answer?.('ws1', 'sess1', 'ask-w1', { answers: { q: 'a' } })).toBe('settled')
    expect(writes).toHaveLength(1)
    // settled 后二次 = alreadyAnswered（一次性权威不动——零二次写）。
    expect(answer?.('ws1', 'sess1', 'ask-w1', { answers: { q: 'b' } })).toBe('alreadyAnswered')
    expect(writes).toHaveLength(1)
    emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
    closeListeners.forEach(x => x(0))
    await p
    // definite failure 形②：writableEnded（管道已关）→ unknown 零写。
    const stdout2: Array<(c: Buffer) => void> = []
    const close2: Array<(c: number | null) => void> = []
    const writes2: string[] = []
    const deadChild = {
      stdout: { on: (_: string, l: (c: Buffer) => void) => { stdout2.push(l) } },
      stderr: { on: () => {} },
      stdin: { writableEnded: true, destroyed: false, write: (s: string) => { writes2.push(s); return true }, end: () => {}, on: () => {} },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') close2.push(l) },
      kill: () => {},
    }
    let answer2: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const runner2 = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: (() => deadChild) as never,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.166' })) as never,
      askAnswerer: (fn) => { answer2 = fn },
    })
    const p2 = runner2({ ...runArgs, requestApproval: async () => 'denied' })
    await tick()
    stdout2.forEach(x => x(Buffer.from(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-w2', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))))
    await tick()
    expect(answer2?.('ws1', 'sess1', 'ask-w2', { answers: { q: 'a' } })).toBe('unknown') // definite failure 零写
    expect(writes2).toHaveLength(0)
    close2.forEach(x => x(0))
    await p2.catch(() => {})
  })

  test('gate 腿 c：取消 → 引擎 kill → close → pending 清 + settle unknown（零默认代选）', async () => {
    const f = fakeSpawn()
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const ac = new AbortController()
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.166' })) as never,
      askAnswerer: (fn) => { answer = fn },
    })
    const p = runner({ ...runArgs, signal: ac.signal, requestApproval: async () => 'denied' })
    await tick()
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-cancel', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))
    await tick()
    // 用户取消：abort → 宿主 kill → 引擎退（close）→ pending 清。
    ac.abort()
    f.close(null)
    await p.catch(() => {})
    expect(answer?.('ws1', 'sess1', 'ask-cancel', { answers: { q: 'a' } })).toBe('unknown') // EOF 同向兜底
  })

  test('gate 腿 d：fork 派生轮 ask 分派（bind sid 权威）+ 并发双域各自 settled 互不串', async () => {
    // fork 轮：forkForSession 在场 → --resume --fork-session --session-id 预派；ask 行域 = bind sid。
    const f = fakeSpawn()
    const seen: Array<Record<string, unknown>> = []
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const runner = createSpawnCliTurnRunner({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      enableModelMetadata: true,
      checkCli: (async () => ({ state: 'ready', version: '0.1.166' })) as never,
      forkForSession: () => 'source-s1',
      onAskRequest: (ws, sid, entry) => { seen.push({ ws, sid, ...entry }) },
      askAnswerer: (fn) => { answer = fn },
    })
    const forkSid = 'fork-aaaa-bbbb'
    const p = runner({ ...runArgs, bind: { ...runArgs.bind, sessionId: forkSid }, requestApproval: async () => 'denied' })
    await tick()
    expect(f.args().includes('--fork-session')).toBe(true)
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-f1', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))
    await tick()
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ ws: 'ws1', sid: forkSid, askId: 'ask-f1' }) // bind 权威（fork 轮同形）
    expect(answer?.('ws1', forkSid, 'ask-f1', { answers: { q: 'a' } })).toBe('settled')
    f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
    f.close(0)
    await p
  })

  test('gate 腿 e：三模式 spawn args——default 零 mode flag / auto / bypass 带门，ask-channel 恒在（版本门独立）', async () => {
    for (const [mode, expectFlag] of [['default', false], ['auto', true], ['bypassPermissions', true]] as const) {
      const f = fakeSpawn()
      const runner = createSpawnCliTurnRunner({
        workspaceDir: () => '/tmp/ws1',
        spawn: f.seam,
        enableModelMetadata: true,
        checkCli: (async () => ({ state: 'ready', version: '0.1.166' })) as never,
        capabilities: async () => ({ workspaceId: 'ws1', model: 'm', auto: true, bypass: true, rules: true }),
        permissionMode: () => mode,
      })
      const p = runner({ ...runArgs, requestApproval: async () => 'denied' })
      await tick()
      f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
      f.close(0)
      await p
      expect(f.args().includes('--ask-channel'), `ask-channel 恒在（${mode}）`).toBe(true)
      const hasMode = f.args().includes('--permission-mode')
      expect(hasMode, `mode flag（${mode}）`).toBe(expectFlag)
      if (expectFlag) expect(f.args()[f.args().indexOf('--permission-mode') + 1]).toBe(mode)
    }
  })
})

// —— creator 面 ask 通道（活体 RED 根因修形：首个 turn 走 creator spawn——
// argv 取证实锤 0.1.39 件 creator 面零 --ask-channel → 引擎走审批链 →
// handleApprovalRequest fail-closed deny → 创建轮 AskUserQuestion 结构性死）。
describe('creator ask 通道接线（创建轮 AC-06）', () => {
  function fakeSpawn(): {
    seam: import('../src/execution/upstream').SpawnSeam
    emit: (l: string) => void
    close: (code: number | null) => void
    stdinWrites: string[]
    args: () => readonly string[]
    stdinEnd: () => void
  } {
    const stdoutListeners: Array<(c: Buffer) => void> = []
    const closeListeners: Array<(code: number | null) => void> = []
    const stdinWrites: string[] = []
    let capturedArgs: readonly string[] = []
    let stdinEnded = false
    const child = {
      stdout: { on: (_: string, l: (c: Buffer) => void) => { stdoutListeners.push(l) } },
      stderr: { on: () => {} },
      stdin: {
        write: (s: string) => { if (!stdinEnded) stdinWrites.push(s); return true },
        end: () => { stdinEnded = true },
        on: () => {},
      },
      on: (ev: string, l: (code: number | null) => void) => { if (ev === 'close') closeListeners.push(l) },
      kill: () => {},
    }
    const seam: import('../src/execution/upstream').SpawnSeam = (_cmd, args) => {
      capturedArgs = args
      return child as never
    }
    return { seam, emit: l => stdoutListeners.forEach(x => x(Buffer.from(l))), close: c => closeListeners.forEach(x => x(c)), stdinWrites, args: () => capturedArgs, stdinEnd: () => { stdinEnded = true } }
  }

  const creatorInput = { workspaceId: 'ws1', text: 'ask-proof 请通过提问确认方案' } as never

  test('版本门：0.1.163 → args 含 --ask-channel stream-json；0.1.161 → 零 flag', async () => {
    for (const [version, expectFlag] of [['0.1.163', true], ['0.1.161', false]] as const) {
      const f = fakeSpawn()
      const creator = createSpawnCliSessionCreator({
        workspaceDir: () => '/tmp/ws1',
        spawn: f.seam,
        saveModels: () => {},
        checkCli: (async () => ({ state: 'ready', version })) as never,
        capabilitiesQuery: (async () => undefined) as never,
      })
      const p = creator(creatorInput)
      await tick()
      const legPreid = f.args()[f.args().indexOf('--session-id') + 1]
      f.emit(line({ type: 'assistant', message: { content: [{ type: 'text', text: 'done' }] } }))
      f.emit(line({ type: 'result', subtype: 'success', is_error: false, session_id: version === '0.1.163' ? legPreid : 'engine-s1', duration_ms: 1 }))
      f.close(0)
      await p
      const has = f.args().includes('--ask-channel')
      expect(has, `version ${version}`).toBe(expectFlag)
      if (expectFlag) expect(f.args()[f.args().indexOf('--ask-channel') + 1]).toBe('stream-json')
    }
  })

  test('ask 分派转发（载荷透传）+ 答案回写白名单 + 一次性 + EOF 清理', async () => {
    const f = fakeSpawn()
    const seen: Array<Record<string, unknown>> = []
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const creator = createSpawnCliSessionCreator({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      saveModels: () => {},
      checkCli: (async () => ({ state: 'ready', version: '0.1.163' })) as never,
      capabilitiesQuery: (async () => undefined) as never,
      onAskRequest: (ws, sid, entry) => { seen.push({ ws, sid, ...entry }) },
      askAnswerer: (fn) => { answer = fn },
    })
    const p = creator(creatorInput)
    await tick()
    const preid = f.args()[f.args().indexOf('--session-id') + 1]!
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-c1', tool_name: 'AskUserQuestion',
      questions: [{ question: '选哪个方案?', header: '方案', options: [{ label: '甲方案' }, { label: '乙方案' }], multiSelect: false }],
      session_id: preid,
    }))
    await tick()
    // 转发：ws = input.workspaceId；sid = 预派域锚（宿主权威）。
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ ws: 'ws1', sid: preid, askId: 'ask-c1', toolName: 'AskUserQuestion' })
    // 答案回写：allowedKeys 白名单（session_id 回显域锚）。
    expect(answer?.('ws1', preid, 'ask-c1', { answers: { '选哪个方案?': '甲方案' } })).toBe('settled')
    const written = JSON.parse(f.stdinWrites[f.stdinWrites.length - 1]!) as Record<string, unknown>
    expect(Object.keys(written).sort()).toEqual(['answers', 'ask_id', 'session_id', 'type'])
    expect(written).toMatchObject({ type: 'ask_user_response', ask_id: 'ask-c1', answers: { '选哪个方案?': '甲方案' }, session_id: preid })
    // 一次性 + 域绑定复核（异 sid 零写面）。
    const writesBefore = f.stdinWrites.length
    expect(answer?.('ws1', preid, 'ask-c1', { answers: { '选哪个方案?': '乙方案' } })).toBe('alreadyAnswered')
    expect(answer?.('ws1', 'engine-s9', 'ask-c1', { answers: { '选哪个方案?': '乙方案' } })).toBe('unknown')
    expect(f.stdinWrites.length).toBe(writesBefore)
    // result → close：回合终局（creator resolve sessionId = 预派）。
    f.emit(line({ type: 'result', subtype: 'success', is_error: false, session_id: preid, duration_ms: 1 }))
    f.close(0)
    const sid = await p
    if (preid === undefined) throw new Error('expected a preassigned session ID')
    expect(sid).toBe(preid)
    // EOF 清理：close 后 pending 出表 → answer = unknown（ask 失败随回合亡）。
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-c2', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
      session_id: preid,
    }))
    await tick()
    expect(answer?.('ws1', preid, 'ask-c2', { answers: { q: 'a' } })).toBe('unknown')
  })

  test('宿主预派 sid（安全审查 HIGH 修形）：--session-id 预派 + ask 行域校验 fail-closed', async () => {
    const f = fakeSpawn()
    const seen: Array<Record<string, unknown>> = []
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const creator = createSpawnCliSessionCreator({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      saveModels: () => {},
      checkCli: (async () => ({ state: 'ready', version: '0.1.163' })) as never,
      capabilitiesQuery: (async () => undefined) as never,
      onAskRequest: (ws, sid, entry) => { seen.push({ ws, sid, ...entry }) },
      askAnswerer: (fn) => { answer = fn },
    })
    const p = creator(creatorInput)
    await tick()
    // 预派：args 含 --session-id <uuid>（宿主权威域锚——引擎自报 sid 归零）。
    const preid = (() => {
      const i = f.args().indexOf('--session-id')
      return i >= 0 ? f.args()[i + 1]! : undefined
    })()
    expect(preid, '预派 session id 在场').toMatch(/^[0-9a-f-]{36}$/)
    // ask 行 session_id = 预派 → 域 = 预派（宿主权威）。
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-p1', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
      session_id: preid,
    }))
    await tick()
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ ws: 'ws1', sid: preid, askId: 'ask-p1' })
    // 引擎行 session_id 缺席/异值 → fail-closed 零转发零入表（伪冒域锚归零）。
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-p2', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
      session_id: 'spoofed-sid',
    }))
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-p3', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
    }))
    await tick()
    expect(seen).toHaveLength(1) // 异值/缺席 ask 行零转发
    expect(answer?.('ws1', preid!, 'ask-p2', { answers: { q: 'a' } })).toBe('unknown') // 零入表
    // 正主域 settle + result 回执 = 预派（honoring 校验）。
    expect(answer?.('ws1', preid!, 'ask-p1', { answers: { q: 'a' } })).toBe('settled')
    f.emit(line({ type: 'result', subtype: 'success', is_error: false, session_id: preid, duration_ms: 1 }))
    f.close(0)
    const sid = await p
    if (preid === undefined) throw new Error('expected a preassigned session ID')
    expect(sid).toBe(preid)
  })

  test('settled 权威（安全审查 MEDIUM 修形）：settled 后引擎重发同 ask_id → 忽略重发 + 同域二次 alreadyAnswered 零二次写', async () => {
    const f = fakeSpawn()
    let answer: ((ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => 'settled' | 'alreadyAnswered' | 'unknown') | undefined
    const creator = createSpawnCliSessionCreator({
      workspaceDir: () => '/tmp/ws1',
      spawn: f.seam,
      saveModels: () => {},
      checkCli: (async () => ({ state: 'ready', version: '0.1.163' })) as never,
      capabilitiesQuery: (async () => undefined) as never,
      askAnswerer: (fn) => { answer = fn },
    })
    const p = creator(creatorInput)
    await tick()
    const preid = f.args()[f.args().indexOf('--session-id') + 1]!
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-r1', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
      session_id: preid,
    }))
    await tick()
    expect(answer?.('ws1', preid, 'ask-r1', { answers: { q: 'a' } })).toBe('settled')
    const writesBefore = f.stdinWrites.length
    // 引擎重发同 ask_id（刷新恢复幂等形）→ bridge 忽略（settled 权威——不回表）。
    f.emit(line({
      type: 'ask_user_request', v: 1, ask_id: 'ask-r1', tool_name: 'AskUserQuestion',
      questions: [{ question: 'q', header: 'h', options: [], multiSelect: false }],
      session_id: preid,
    }))
    await tick()
    expect(answer?.('ws1', preid, 'ask-r1', { answers: { q: 'b' } })).toBe('alreadyAnswered') // tomb 权威
    expect(f.stdinWrites.length).toBe(writesBefore) // 零二次写
    f.emit(line({ type: 'result', subtype: 'success', is_error: false, session_id: preid, duration_ms: 1 }))
    f.close(0)
    await p
  })
})

// —— routes 层：pending 投影 + 答案 API 校验链（review 焦点④镜像链——
// uuid/pending miss 404 同形 → 409 一次性 → 400 原子性禁写 wire）。
describe('routes answer API + pending 投影（W-0140 卡 1）', () => {
  const askEntry = {
    askId: 'ask-1', toolName: 'AskUserQuestion',
    questions: [{ question: '用哪个库?', header: '选型', options: [{ label: 'A' }, { label: 'B' }], multiSelect: false }],
  }

  function askRoutes(answerResults: Array<'settled' | 'alreadyAnswered' | 'unknown'> = ['settled']) {
    const { createExecutionRoutes } = require('../src/execution/executionRoutes') as typeof import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = require('../src/execution/workspaceAuth') as typeof import('../src/execution/workspaceAuth')
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', '/tmp/ws1')
    auth.grantWorkspace('ws2', '/tmp/ws2')
    const answerCalls: Array<{ ws: string; sid: string; askId: string; payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> } }> = []
    let cb: ((ws: string, sid: string, entry: typeof askEntry) => void) | undefined
    let close: (ws: string, sid: string, id: string, state?: AskEngineReceipt) => void
    const upstream = {
      onAskClosed: (fn: typeof close) => { close = fn },
      onEvent: () => () => {},
      handleCommand: async () => ({ type: 'turn.failed', v: 0, id: 'x', ts: 0, cursor: 'x', bind: {}, payload: {} }),
      onAskRequests: (fn: typeof cb) => { cb = fn!; return () => {} },
      answerAsk: (ws: string, sid: string, askId: string, payload: { answers: Record<string, string> }) => {
        answerCalls.push({ ws, sid, askId, payload })
        return answerResults.shift() ?? 'unknown'
      },
    } as never
    const routes = createExecutionRoutes({ upstream, workspaceAuth: auth })
    return { routes, close: (state?: AskEngineReceipt) => close('ws1', 'sess1', 'ask-1', state), fire: (ws = 'ws1', sid = 'sess1', entry: typeof askEntry = askEntry) => cb?.(ws, sid, entry), answerCalls, auth }
  }

  test('关闭后移除问题，只保留本域失效回执，迟到回答无写入', async () => {
    const { routes, fire, close, answerCalls } = askRoutes()
    fire()
    close()
    expect(routes.pendingAsks('ws1', 'sess1')).toEqual([])
    expect(routes.askReceipts('ws1', 'sess1')).toEqual([{ askId: 'ask-1', state: 'closed' }])
    expect(routes.askReceipts('ws2', 'sess1')).toEqual([])
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', { answers: {} })).toEqual({ state: 'unknown' })
    expect(answerCalls).toHaveLength(0)
  })

  test('pending 投影：fire → pendingAsks 表（载荷透传）；未 fire = 空表', () => {
    const { routes, fire } = askRoutes()
    expect(routes.pendingAsks('ws1', 'sess1')).toEqual([])
    fire()
    expect(routes.pendingAsks('ws1', 'sess1')).toEqual([askEntry])
    expect(routes.pendingAsks('ws1', 'other')).toEqual([]) // 域隔离（ws+sid 键）
  })

  test('已提交回执只被匹配的引擎终态替换，后续回答仍然只写一次', async () => {
    const { routes, fire, close, answerCalls } = askRoutes()
    fire()
    const payload = { answers: { '用哪个库?': 'A' } }
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', payload)).toEqual({ state: 'settled' })
    expect(routes.askReceipts('ws1', 'sess1')).toEqual([{ askId: 'ask-1', state: 'submitted' }])
    close('consumed')
    close('channelError')
    expect(routes.askReceipts('ws1', 'sess1')).toEqual([{ askId: 'ask-1', state: 'consumed' }])
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', payload)).toEqual({ state: 'alreadyAnswered' })
    expect(answerCalls).toHaveLength(1)
  })

  test('原子性校验链：缺题/未知键/非串值/annotations 异形 → invalidRequest throw 禁写 wire', async () => {
    const { routes, fire, answerCalls } = askRoutes()
    fire()
    const cases: Array<{ answers: Record<string, unknown>; annotations?: unknown }> = [
      { answers: {} }, // 缺题
      { answers: { '用哪个库?': 'A', '额外?': 'x' } }, // 未知键
      { answers: { '用哪个库?': 42 } }, // 非串值
      { answers: { '用哪个库?': 'A' }, annotations: 'junk' }, // annotations 异形
    ]
    for (const payload of cases) {
      let code = ''
      try { await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', payload as never) } catch (e) { code = (e as { code?: string }).code ?? '' }
      expect(code).toBe('invalidRequest')
    }
    expect(answerCalls).toHaveLength(0) // 禁写 wire（校验先行）
  })

  test('fail-closed 分态 + 域绑定一次性（安全修形）：settled → ok；同域二次 → 409 零委派；miss/跨域 → 404 零委派；payload 只在首次 settled 到 wire', async () => {
    const { routes, fire, answerCalls } = askRoutes(['settled'])
    fire()
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', { answers: { '用哪个库?': 'A' } })).toEqual({ state: 'settled' })
    expect(answerCalls).toEqual([{ ws: 'ws1', sid: 'sess1', askId: 'ask-1', payload: { answers: { '用哪个库?': 'A' } } }])
    // 同域二次：tombstone 就地判 alreadyAnswered（upstream 零触达——payload 零二次上 wire）
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', { answers: { '用哪个库?': 'B' } })).toEqual({ state: 'alreadyAnswered' })
    // miss（本域未见过）：零委派 unknown（settledAsks 全局面不再可达）
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-miss', { answers: { q: 'a' } })).toEqual({ state: 'unknown' })
    // 投影：tombstone 不出表（pending 视图零残留）
    expect(routes.pendingAsks('ws1', 'sess1')).toEqual([])
    expect(answerCalls).toHaveLength(1)
  })

  test('gate 腿 c 续（Codex 腿）：宿主进程亡（routes 生命周期亡）→ 投影 miss 失效显文（断线/退出待答清理）', () => {
    const { routes, fire } = askRoutes(['settled'])
    fire()
    expect(routes.pendingAsks('ws1', 'sess1')).toHaveLength(1)
    // 宿主重启 = 新 routes 实例（表随生命周期亡）→ 投影 miss → 失效显文形。
    const { routes: routes2 } = askRoutes([])
    expect(routes2.pendingAsks('ws1', 'sess1')).toEqual([]) // 零跨进程缓存重建（④红线镜像）
  })

  test('跨工作区 confused deputy 负腿（安全 HIGH）：ws2 活 ask 用 ws1/sess1 身份答 → unknown 零委派零 stdin 写，ws2 表仍 pending', async () => {
    const { routes, fire, answerCalls } = askRoutes(['settled', 'settled'])
    fire('ws2', 'sess2') // ws2/sess2 活 ask（askId 'ask-1'）
    // 攻击形：ws1/sess1 身份 + ws2 的 askId → routes 层 [ws1,sess1] 表 miss → 零委派
    expect(await routes.answerSessionAsk('ws1', 'sess1', 'ask-1', { answers: { '用哪个库?': 'A' } })).toEqual({ state: 'unknown' })
    expect(answerCalls).toHaveLength(0) // upstream answerAsk 零触达（零 stdin 写面）
    expect(routes.pendingAsks('ws2', 'sess2')).toHaveLength(1) // ws2 活 ask 未被消费
    // 正主仍可答（域内链路无恙）
    expect(await routes.answerSessionAsk('ws2', 'sess2', 'ask-1', { answers: { '用哪个库?': 'A' } })).toEqual({ state: 'settled' })
    expect(answerCalls).toEqual([{ ws: 'ws2', sid: 'sess2', askId: 'ask-1', payload: { answers: { '用哪个库?': 'A' } } }])
  })

  test('同工作区跨会话负腿：ws1/sess1 活 ask 用 ws1/other 身份答 → unknown 零委派', async () => {
    const { routes, fire, answerCalls } = askRoutes(['settled'])
    fire('ws1', 'sess1')
    expect(await routes.answerSessionAsk('ws1', 'other', 'ask-1', { answers: { '用哪个库?': 'A' } })).toEqual({ state: 'unknown' })
    expect(answerCalls).toHaveLength(0)
    expect(routes.pendingAsks('ws1', 'sess1')).toHaveLength(1)
  })
})

// —— httpHost 路由面：GET /execution/asks 投影 + POST /execution/asks/:askId/answers
// （分态 HTTP 映射 settled 200 / alreadyAnswered 409 / unknown 404 / invalidRequest 400 /
// 域外 404 同形禁存在性泄漏）+ 脱敏腿（warn 计数形零载荷字面——review 焦点⑤）。
describe('httpHost ask 路由 + 脱敏（W-0140 卡 1）', () => {
  const UUID_ASK = '44444444-4444-4444-8444-444444444444'

  function askHost() {
    const { createExecutionRoutes } = require('../src/execution/executionRoutes') as typeof import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = require('../src/execution/workspaceAuth') as typeof import('../src/execution/workspaceAuth')
    const { createHttpHost } = require('../src/httpHost') as typeof import('../src/httpHost')
    const { createLaunchAuth } = require('../src/auth') as typeof import('../src/auth')
    const { createSessionHost } = require('../src/sessionHost') as typeof import('../src/sessionHost')
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', '/tmp/ws1')
    let cb: ((ws: string, sid: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }) => void) | undefined
    const answerResults: Array<'settled' | 'alreadyAnswered' | 'unknown'> = ['settled']
    const upstream = {
      onEvent: () => () => {},
      handleCommand: async () => ({ type: 'turn.failed', v: 0, id: 'x', ts: 0, cursor: 'x', bind: {}, payload: {} }),
      onAskRequests: (fn: typeof cb) => { cb = fn!; return () => {} },
      answerAsk: () => answerResults.shift() ?? 'unknown',
    } as never
    const sessionHost: import('../src/sessionHost').SessionHost = createSessionHost({
      productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: '/tmp/aw40-asks' }],
      engine: { loadTranscriptFull: async () => ({ messages: new Map(), leafUuids: new Set() }), buildConversationChain: () => [] } as never,
    })
    const launchAuth = createLaunchAuth({ secret: 'test-secret-0123456789abcdef' })
    const server = createHttpHost({ sessionHost, auth: launchAuth, execution: { upstream, workspaceAuth: auth } })
    const warns: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warns.push(args.map(String).join(' ')) }
    return {
      server, launchAuth, warns,
      fire: () => cb?.('ws1', 'sess1', { askId: UUID_ASK, toolName: 'AskUserQuestion', questions: [{ question: '用哪个库?', header: '选型', options: [{ label: 'A' }], multiSelect: false }] }),
      restore: () => { console.warn = origWarn },
      async cookie(port: number): Promise<string> {
        const token = launchAuth.issueLaunchToken()
        const r = await fetch(`http://127.0.0.1:${port}/auth/redeem?token=${token}`, { headers: { host: `127.0.0.1:${port}` } })
        return (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
      },
    }
  }

  test('GET 投影 + POST 分态映射 + 域外 404 同形 + warn 零载荷字面', async () => {
    const h = askHost()
    try {
      const port = await new Promise<number>(resolve => h.server.listen(0, '127.0.0.1', () => {
        const a = h.server.address()
        resolve(typeof a === 'object' && a !== null ? a.port : 0)
      }))
      const cookie = await h.cookie(port)
      const get = () => fetch(`http://127.0.0.1:${port}/execution/asks?workspaceId=ws1&sessionId=sess1`, { headers: { cookie } })
      const post = (askId: string, body: unknown, ws = 'ws1') => fetch(`http://127.0.0.1:${port}/execution/asks/${askId}/answers`, {
        method: 'POST', headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId: ws, sessionId: 'sess1', ...body as object }),
      })

      const first = await get()
      expect(first.status).toBe(200)
      expect(first.headers.get('cache-control')).toBe('no-store') // 投影面禁缓存（安全 MEDIUM 修形）
      expect(((await (await get()).json()) as { asks?: unknown[] }).asks).toEqual([]) // 未 fire 空表
      h.fire()
      const listed = (await (await get()).json()) as { asks: Array<{ askId: string; questions: unknown }> }
      expect(listed.asks).toHaveLength(1)
      expect(listed.asks[0]!.askId).toBe(UUID_ASK)

      expect((await post(UUID_ASK, { answers: { junk: 1 } })).status).toBe(400) // invalidRequest（pending 在场原子性校验先行）
      expect((await post(UUID_ASK, { answers: { '用哪个库?': 'A' } })).status).toBe(200) // settled
      expect((await post(UUID_ASK, { answers: { '用哪个库?': 'B' } })).status).toBe(409) // alreadyAnswered（routes tombstone 零委派）
      expect((await post('00000000-0000-4000-8000-000000000000', { answers: { q: 'x' } })).status).toBe(404) // 未见过 askId 零委派 unknown 同形
      expect((await post(UUID_ASK, { answers: { '用哪个库?': 'A' } }, 'ws-other')).status).toBe(404) // 域外同形
      // 已答 tombstone：pending 投影消失（一次性）。
      expect(((await (await get()).json()) as { asks: unknown[] }).asks).toEqual([])

      h.restore()
      expect(h.warns.some(w => w.includes('用哪个库?')), 'warn 计数形零载荷字面').toBe(false)
    } finally { h.restore(); h.server.close() }
  })
})
