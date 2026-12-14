// B 附表 §3 RED/GREEN：执行通道控制器单测（fake transport，零网络）。
// 对表工单 §3 判据面：queue.remove=cancelled 终态语义由投影承接 / decide
// bind≡归属 turn（turn-exact）/ 事件 id 恰一次 / cursor 续传 / probe off
// 零派发。行为判据以 e2e 真 server 立判（B1 先例：本单测是接线见证）。
import { describe, expect, test } from 'bun:test'
import { ExecutionController,
  type ExecutionBinding, type ExecutionStatusModel, type ExecutionTransport } from '../src/execution/executionController.ts'

const BINDING: ExecutionBinding = { workspaceId: 'ws1', sessionId: 'sess1' }

let uuidCounter = 0
const uuid = (): string => `00000000-0000-4000-8000-${String(++uuidCounter).padStart(12, '0')}`

const event = (type: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  type,
  id: uuid(),
  cursor: uuid(),
  v: 0,
  ts: 1_700_000_000_000,
  bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-1' },
  payload: {},
  ...over,
})

class FakeTransport implements ExecutionTransport {
  posts: Array<{ path: string; body: Record<string, unknown> }> = []
  streams: Array<{ workspaceId: string; sessionId: string; cursor?: string }> = []
  /** probe 响应体（缺省 on）。 */
  probeBody: unknown = { enabled: true, supportedV: 0 }
  probeStatus = 200
  /** 命令响应（probe 除外；缺省 200 accepted）。 */
  commandStatus = 200
  commandBody: unknown = { type: 'turn.accepted', id: uuid(), cursor: uuid(), v: 0, ts: 0, bind: {}, payload: {} }
  /** 事件流帧序列（按 openEventStream 调用序取用；缺省空流）。 */
  frames: unknown[][] = []

  async post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
    this.posts.push({ path, body: body as Record<string, unknown> })
    if (path === '/execution/probe') return { status: this.probeStatus, body: this.probeBody }
    return { status: this.commandStatus, body: this.commandBody }
  }

  openEventStream(opts: { workspaceId: string; sessionId: string; cursor?: string; signal: AbortSignal }): AsyncIterable<unknown> {
    this.streams.push({ workspaceId: opts.workspaceId, sessionId: opts.sessionId, ...(opts.cursor !== undefined ? { cursor: opts.cursor } : {}) })
    const frames = this.frames.shift() ?? []
    return (async function* () {
      for (const frame of frames) yield frame
    })()
  }
}

function makeController(transport = new FakeTransport(), binding: ExecutionBinding | null = BINDING) {
  const controller = new ExecutionController(transport, { binding: () => binding })
  return { controller, transport }
}

const waitFor = async (read: () => boolean, timeoutMs = 2000): Promise<void> => {
  const deadline = Date.now() + timeoutMs
  while (!read()) {
    if (Date.now() > deadline) throw new Error('waitFor timeout')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

describe('ExecutionController · probe gate', () => {
  test('无绑定 → attach 后 disabled，零派发', async () => {
    const { controller, transport } = makeController(new FakeTransport(), null)
    await controller.attach()
    expect(controller.status.getSnapshot().phase).toBe('disabled')
    expect(transport.posts.length).toBe(0)
  })

  test('probe off → disabled（零渲染语义源）', async () => {
    const transport = new FakeTransport()
    transport.probeBody = { enabled: false, supportedV: 0 }
    const { controller } = makeController(transport)
    await controller.attach()
    expect(controller.status.getSnapshot().phase).toBe('disabled')
  })

  test('probe 非 200 → error；probe on → ready 并开流（带绑定、首连无 cursor）', async () => {
    const failing = new FakeTransport()
    failing.probeStatus = 500
    const a = makeController(failing)
    await a.controller.attach()
    expect(a.controller.status.getSnapshot().phase).toBe('error')

    const { controller, transport } = makeController()
    await controller.attach()
    expect(controller.status.getSnapshot().phase).toBe('ready')
    expect(transport.streams.length).toBe(1)
    expect(transport.streams[0]).toEqual({ workspaceId: 'ws1', sessionId: 'sess1' })
  })

  test('未 ready 时命令面硬错（零派发）', async () => {
    const { controller, transport } = makeController()
    await expect(controller.submit('hi')).rejects.toThrow(/not ready/)
    await expect(controller.decide('a', 'approved')).rejects.toThrow(/not ready/)
    expect(transport.posts.length).toBe(0)
  })
})

describe('ExecutionController · 四写命令 wire 形', () => {
  test('submit：v0 信封 + UUID submitId；reuse 复用同 id（E3 幂等重试）', async () => {
    const { controller, transport } = makeController()
    await controller.attach()
    const first = await controller.submit('你好')
    const retry = await controller.submit('你好', { reuseLastSubmitId: true })
    expect(retry.submitId).toBe(first.submitId)
    const submits = transport.posts.filter(p => p.path === '/execution/turn.submit')
    expect(submits.length).toBe(2)
    for (const s of submits) {
      expect(s.body.type).toBe('turn.submit')
      expect(s.body.v).toBe(0)
      expect(s.body.bind).toEqual({ workspaceId: 'ws1', sessionId: 'sess1' })
      expect((s.body.payload as Record<string, unknown>).submitId).toBe(first.submitId)
      expect((s.body.payload as Record<string, unknown>).text).toBe('你好')
    }
    // 非 reuse 的 submit 产新 id
    const second = await controller.submit('again')
    expect(second.submitId).not.toBe(first.submitId)
  })

  test('cancel / remove：payload.targetTurnId；remove 走 queue.remove（kernel 落 cancelled 终态）', async () => {
    const { controller, transport } = makeController()
    await controller.attach()
    await controller.cancel('turn-9')
    await controller.remove('turn-9')
    const cancel = transport.posts.find(p => p.path === '/execution/turn.cancel')
    const remove = transport.posts.find(p => p.path === '/execution/queue.remove')
    expect((cancel!.body.payload as Record<string, unknown>).targetTurnId).toBe('turn-9')
    expect((remove!.body.payload as Record<string, unknown>).targetTurnId).toBe('turn-9')
    expect(remove!.body.type).toBe('queue.remove')
  })

  test('toolName 富化投影（W-SEARCH-1 T2）：requested 载荷 toolName 类型守卫直取上 VM', async () => {
    // toolName 类型守卫直取：非空字符串且 ≠ 'unknown' 才上 VM；摘要内容
    // （actionDigest）本波零投影——VM 面无 digest 字段、digest 值不入快照
    // （数据边界：内容渲染候白名单波，负控直证）。
    const transport = new FakeTransport()
    transport.frames.push([
      event('approval.requested', {
        bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' },
        payload: { approvalId: 'ap-1', toolName: 'WebSearch', actionDigest: {} },
      }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().pendingApprovals.length === 1)
    const pending = controller.status.getSnapshot().pendingApprovals[0]!
    expect(pending.approvalId).toBe('ap-1')
    expect(pending.turnId).toBe('turn-A')
    expect(pending.toolName, '非空字符串 toolName 直取上 VM').toBe('WebSearch')
  })

  test('toolName 类型守卫：缺失/空串/unknown/非字符串 → VM 零 toolName（原卡形零变）', async () => {
    for (const payload of [
      { approvalId: 'ap-1' },
      { approvalId: 'ap-1', toolName: '' },
      { approvalId: 'ap-1', toolName: 'unknown' },
      { approvalId: 'ap-1', toolName: 42 },
      { approvalId: 'ap-1', toolName: { name: 'WebSearch' } },
    ]) {
      const transport = new FakeTransport()
      transport.frames.push([
        event('approval.requested', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' }, payload }),
      ])
      const { controller } = makeController(transport)
      await controller.attach()
      await waitFor(() => controller.status.getSnapshot().pendingApprovals.length === 1)
      const pending = controller.status.getSnapshot().pendingApprovals[0]!
      expect(pending.toolName, `守卫回落（payload ${JSON.stringify(payload)}）`).toBeUndefined()
    }
  })

  test('digest 零投影负控：非空 actionDigest（file_path 形）不入 VM 快照', async () => {
    const NEEDLE = '/ws/secret-NEEDLE-wsearch1.txt'
    const transport = new FakeTransport()
    transport.frames.push([
      event('approval.requested', {
        bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' },
        payload: { approvalId: 'ap-1', toolName: 'Write', actionDigest: { file_path: NEEDLE } },
      }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().pendingApprovals.length === 1)
    const snapshot = JSON.stringify(controller.status.getSnapshot())
    expect(snapshot, '摘要内容整波零投影（VM/DOM/日志数据边界）').not.toContain(NEEDLE)
  })

  test('decide：bind.turnId ≡ approval.requested 归属 turn（turn-exact）；未知 approvalId 零派发', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('turn.accepted', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' } }),
      event('approval.requested', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' }, payload: { approvalId: 'ap-1' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().pendingApprovals.length === 1)

    await controller.decide('ap-1', 'denied')
    const decide = transport.posts.find(p => p.path === '/execution/approval.decide')
    expect(decide).toBeDefined()
    expect(decide!.body.type).toBe('approval.decide')
    expect(decide!.body.bind).toEqual({ workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' })
    expect(decide!.body.payload).toEqual({ approvalId: 'ap-1', decision: 'denied' })

    await expect(controller.decide('ap-unknown', 'approved')).rejects.toThrow(/not pending/)
    expect(transport.posts.filter(p => p.path === '/execution/approval.decide').length).toBe(1)
  })
})

describe('ExecutionController · 命令拒绝明示面（终审 Issue 1 修复）', () => {
  test('命令非 2xx → status.error 明示（服务端 message 透传）+ 承诺拒绝 + phase 保持 ready', async () => {
    const transport = new FakeTransport()
    transport.commandStatus = 403
    transport.commandBody = { code: 'workspaceNotGranted', message: 'workspace not granted' }
    const { controller } = makeController(transport)
    await controller.attach()
    await expect(controller.submit('hi')).rejects.toThrow(/rejected/)
    const s = controller.status.getSnapshot()
    expect(s.phase, 'command rejection must not flip the phase').toBe('ready')
    expect(s.error?.code).toBe('commandRejected')
    expect(s.error?.message).toContain('HTTP 403')
    expect(s.error?.message).toContain('workspace not granted')
  })

  test('cancel 同面：非 2xx → error 明示 + 承诺拒绝', async () => {
    const transport = new FakeTransport()
    transport.commandStatus = 409
    transport.commandBody = { code: 'alreadySettled', message: 'turn already settled' }
    const { controller } = makeController(transport)
    await controller.attach()
    await expect(controller.cancel('t-1')).rejects.toThrow(/rejected/)
    const s = controller.status.getSnapshot()
    expect(s.error?.code).toBe('commandRejected')
    expect(s.error?.message).toContain('turn already settled')
  })

  test('后续命令成功 → 前错清除（error 面不滞留）', async () => {
    const transport = new FakeTransport()
    transport.commandStatus = 403
    transport.commandBody = { code: 'workspaceNotGranted', message: 'denied' }
    const { controller } = makeController(transport)
    await controller.attach()
    await expect(controller.submit('hi')).rejects.toThrow(/rejected/)
    expect(controller.status.getSnapshot().error).toBeDefined()
    transport.commandStatus = 200
    await controller.submit('again')
    expect(controller.status.getSnapshot().error).toBeUndefined()
  })
})

describe('ExecutionController · 事件投影', () => {
  test('队列投影：accepted 入队 → started 出队占 running → 终态清位', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('turn.accepted', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.accepted', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't2' } }),
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.cancelled', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().queue.runningTurnId === null && controller.status.getSnapshot().queue.queuedTurnIds.length === 1)
    const s1 = controller.status.getSnapshot()
    expect(s1.queue.queuedTurnIds).toEqual(['t2'])

    transport.frames.push([
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't2' } }),
      event('turn.completed', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't2' } }),
    ])
    await controller.reconnect()
    await waitFor(() => controller.status.getSnapshot().queue.runningTurnId === null && controller.status.getSnapshot().queue.queuedTurnIds.length === 0)
  })

  test('settled：pending 摘除 + settled 列表（actorId/timestamp 取自事件，不本地推断）', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('approval.requested', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' }, payload: { approvalId: 'ap-1' } }),
      event('approval.settled', {
        bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' },
        payload: { approvalId: 'ap-1', decision: 'approved', actorId: 'conn-1', timestamp: 1_700_000_000_000 },
      }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().settledApprovals.length === 1)
    const s = controller.status.getSnapshot()
    expect(s.pendingApprovals).toEqual([])
    expect(s.settledApprovals[0]).toEqual({ approvalId: 'ap-1', turnId: 'turn-A', decision: 'approved', actorId: 'conn-1', timestamp: 1_700_000_000_000 })
  })

  test('expired settled：pending 移除 + settled 面 decision=expired（web-code 消费文 pin，W-SEARCH-1 过期臂）', async () => {
    // 过期臂两文拆分的 web-code 侧：kernel 300s 定时结算（AtlasCode 侧既有形，
    // 零 host seam 扩）→ expired settled 事件 → 卡移除 + settled 展示。
    const transport = new FakeTransport()
    transport.frames.push([
      event('approval.requested', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' }, payload: { approvalId: 'ap-1', toolName: 'WebSearch' } }),
      event('approval.settled', {
        bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 'turn-A' },
        payload: { approvalId: 'ap-1', decision: 'expired', actorId: 'kernel', timestamp: 1_700_000_000_000 },
      }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().settledApprovals.length === 1)
    const s = controller.status.getSnapshot()
    expect(s.pendingApprovals, 'expired 后待批卡移除（零悬挂）').toEqual([])
    expect(s.settledApprovals[0]!.decision).toBe('expired')
  })

  test('恰一次：同 id 事件零重复消费；异绑定事件零消费；queue.updated 不消费', async () => {
    const transport = new FakeTransport()
    const shared = event('turn.accepted', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } })
    transport.frames.push([
      shared,
      shared, // 同 id 重放
      event('turn.accepted', { bind: { workspaceId: 'other', sessionId: 'sess1', turnId: 'tX' } }), // 异绑定
      event('queue.updated', { payload: { depth: 3 } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().queue.queuedTurnIds.length === 1)
    expect(controller.status.getSnapshot().queue.queuedTurnIds).toEqual(['t1'])
  })

  test('replay 三态帧：delta 帧事件应用 + headCursor 记录；reconnect 以 lastCursor 续传', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      { kind: 'delta', events: [event('turn.accepted', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } })], headCursor: 'c-head' },
    ])
    const { controller, transport: t } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().lastCursor === 'c-head')
    controller.reconnect()
    await waitFor(() => t.streams.length === 2)
    expect(t.streams[1]!.cursor).toBe('c-head')
  })

  test('空基线帧（kind=baseline events=[]）：零事件 + headCursor 记录', async () => {
    const transport = new FakeTransport()
    transport.frames.push([{ kind: 'baseline', events: [], headCursor: 'c0' }])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().lastCursor === 'c0')
    expect(controller.status.getSnapshot().queue.queuedTurnIds).toEqual([])
  })
})

// —— W-USE-1 格 5（④ 新建会话）：createSession（POST /execution/sessions）——
// 非 kernel 命令（协议无 session.create，bind.sessionId 必填不适用——创建时
// 尚无会话）：裸形 body {workspaceId, text}，200 回读 {sessionId}。错误面与
// postCommand 同族（status.error 明示 + throw）。fail-closed：phase gate +
// 200 缺 sessionId 拒（零杜撰）。
class CreateTransport extends FakeTransport {
  createStatus = 200
  createBody: unknown = { sessionId: 'new-1' }
  override async post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
    if (path === '/execution/sessions') {
      this.posts.push({ path, body: body as Record<string, unknown> })
      return { status: this.createStatus, body: this.createBody }
    }
    return super.post(path, body)
  }
}

describe('ExecutionController · createSession（格 5 新建会话）', () => {
  test('ready → POST /execution/sessions 裸形 {workspaceId, text}（非 kernel envelope）→ 回读 {sessionId}', async () => {
    const transport = new CreateTransport()
    const { controller } = makeController(transport)
    await controller.attach()
    const r = await controller.createSession({ workspaceId: 'ws1', text: '首发' })
    expect(r).toEqual({ sessionId: 'new-1' })
    const last = transport.posts.at(-1)!
    expect(last.path).toBe('/execution/sessions')
    expect(last.body).toEqual({ workspaceId: 'ws1', text: '首发' })
  })

  test('无 session 绑定（disabled 相，空实例）→ 仍派发（创建不依赖打开会话——终审 Critical 1 死端消除面）', async () => {
    const transport = new CreateTransport()
    const { controller } = makeController(transport, null)
    await controller.attach()
    expect(controller.status.getSnapshot().phase).toBe('disabled')
    const r = await controller.createSession({ workspaceId: 'ws1', text: '首发' })
    expect(r).toEqual({ sessionId: 'new-1' })
    expect(transport.posts.at(-1)!.path).toBe('/execution/sessions')
  })

  test('transport.post 拒（网络失败）→ status.error 明示 + throw（不静默，终审 Important 2）', async () => {
    const transport = new CreateTransport()
    transport.post = async () => { throw new TypeError('fetch failed') }
    const { controller } = makeController(transport)
    await controller.attach()
    await expect(controller.createSession({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/createSession/)
    expect(controller.status.getSnapshot().error?.code).toBe('commandRejected')
    expect(controller.status.getSnapshot().error?.message).toContain('fetch failed')
  })

  test('非 2xx → status.error 明示 + throw（HTTP 码 + detail 透传）', async () => {
    const transport = new CreateTransport()
    transport.createStatus = 502
    transport.createBody = { code: 'engineSessionCreateFailed', message: 'engine session creation failed: exit 1' }
    const { controller } = makeController(transport)
    await controller.attach()
    await expect(controller.createSession({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/HTTP 502/)
    expect(controller.status.getSnapshot().error?.message).toContain('HTTP 502')
    expect(controller.status.getSnapshot().error?.code).toBe('commandRejected')
  })

  test('200 缺 sessionId → throw（fail-closed 零杜撰 id）', async () => {
    const transport = new CreateTransport()
    transport.createBody = {}
    const { controller } = makeController(transport)
    await controller.attach()
    await expect(controller.createSession({ workspaceId: 'ws1', text: 'hi' })).rejects.toThrow(/sessionId/)
  })
})

// —— W-USE-2 T1（S1 流式上屏）：turn.delta 展示缓冲。接口（工单 §4-T1）：
// ExecutionStatusModel 增 stream: { turnId: string | null; text: string }。
// 权威面 = follow/replay 投影，本缓冲纯展示加速；撕裂三腿（工单 v1.1 必改 2）：
// ①换在跑回合 → 缓冲重置 ②重连 baseline/expired 帧 → 缓冲重置 ③终态后迟到
// delta（非缓冲回合且非在跑回合）→ 丢弃不复活。
describe('ExecutionController · 流式展示缓冲（W-USE-2 T1）', () => {
  test('初始态：stream 恒在 {turnId: null, text: \'\'}（模型形状完整）', () => {
    const { controller } = makeController()
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: null, text: '' })
  })

  test('delta 事件累积：两 delta → text 顺序拼接、turnId 记录', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'Hel' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'lo' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().stream?.text === 'Hello')
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: 't1', text: 'Hello' })
  })

  test('终态清缓冲：completed/failed/cancelled → stream 回 {turnId: null, text: \'\'}（权威行接管）', async () => {
    for (const terminal of ['turn.completed', 'turn.failed', 'turn.cancelled']) {
      const transport = new FakeTransport()
      transport.frames.push([
        event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
        event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'partial' } }),
        event(terminal, { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      ])
      const { controller } = makeController(transport)
      await controller.attach()
      await waitFor(() => controller.status.getSnapshot().queue.runningTurnId === null)
      expect(controller.status.getSnapshot().stream).toEqual({ turnId: null, text: '' })
    }
  })

  test('撕裂腿① 新回合缓冲重置：旧缓冲在身时新在跑回合 delta → 重置为新回合文本', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'old' } }),
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't2' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't2' }, payload: { text: 'new' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().stream?.turnId === 't2')
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: 't2', text: 'new' })
  })

  test('撕裂腿② 重连重置：baseline/expired 帧 → 缓冲清；delta 帧不清且可续积', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'stale' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().stream?.text === 'stale')
    // baseline 帧（重连重同步）：缓冲清空。
    transport.frames.push([{ kind: 'baseline', events: [], headCursor: 'c-r' }])
    controller.reconnect()
    await waitFor(() => controller.status.getSnapshot().lastCursor === 'c-r')
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: null, text: '' })
    // delta 帧：不清缓冲——在跑回合 delta 重建缓冲续积。
    transport.frames.push([{ kind: 'delta', events: [event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'x' } })], headCursor: 'c-d' }])
    controller.reconnect()
    await waitFor(() => controller.status.getSnapshot().stream?.text === 'x')
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: 't1', text: 'x' })
    // expired 帧（cursor 锚漂移）：同重置形。
    transport.frames.push([{ kind: 'expired', events: [], headCursor: 'c-e' }])
    controller.reconnect()
    await waitFor(() => controller.status.getSnapshot().lastCursor === 'c-e')
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: null, text: '' })
  })

  test('撕裂腿③ 迟到 delta 丢弃：completed 后同回合迟到 delta → 不复活缓冲', async () => {
    const transport = new FakeTransport()
    transport.frames.push([
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'real' } }),
      event('turn.completed', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'LATE' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().queue.runningTurnId === null)
    await new Promise(resolve => setTimeout(resolve, 30)) // 迟到事件消化窗
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: null, text: '' })
  })

  test('恰一次 + 异绑定：同 id delta 重放不双拼；异绑定 delta 零消费', async () => {
    const transport = new FakeTransport()
    const shared = event('turn.delta', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' }, payload: { text: 'once' } })
    transport.frames.push([
      event('turn.started', { bind: { workspaceId: 'ws1', sessionId: 'sess1', turnId: 't1' } }),
      shared,
      shared, // 同 id 重放
      event('turn.delta', { bind: { workspaceId: 'other', sessionId: 'sess1', turnId: 'tX' }, payload: { text: 'alien' } }),
    ])
    const { controller } = makeController(transport)
    await controller.attach()
    await waitFor(() => controller.status.getSnapshot().stream?.text === 'once')
    expect(controller.status.getSnapshot().stream).toEqual({ turnId: 't1', text: 'once' })
  })
})

// —— 终审 S2（Important）：attach 代际守卫——陈旧 probe 续联不得取代新流。
// 场景（格 5 创建胶水实证形）：select 触发 attach A（probe 慢）→ openSession
// 触发 attach B（probe 快、开流）；A 的 probe 后到 → 不得 startStream(A 绑定)
// 取代 B 的流（否则队列/审批投影落错绑定）。
describe('ExecutionController · attach 代际守卫（latest-call-wins）', () => {
  class DeferredProbeTransport extends FakeTransport {
    gates: Array<(v: { status: number; body: unknown }) => void> = []
    probeCalls = 0
    override async post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
      if (path === '/execution/probe') {
        this.probeCalls += 1
        const n = this.probeCalls
        const gate = new Promise<{ status: number; body: unknown }>(resolve => { this.gates[n - 1] = resolve })
        return gate
      }
      return super.post(path, body)
    }
  }

  test('陈旧 attach 的 probe 后到 → 不开流、不覆写新流状态', async () => {
    const transport = new DeferredProbeTransport()
    const controller = new ExecutionController(transport, { binding: () => BINDING })
    const a = controller.attach() // probe #1 悬
    await new Promise(r => setTimeout(r, 10))
    const b = controller.attach() // probe #2 悬（A 的流 abort 置空）
    transport.gates[1]!({ status: 200, body: { enabled: true, supportedV: 0 } }) // B 先达
    await b
    await waitFor(() => transport.streams.length >= 1)
    expect(transport.streams[0]).toMatchObject({ sessionId: 'sess1' })
    // A 的 probe 后到（陈旧）——不得再开流。
    transport.gates[0]!({ status: 200, body: { enabled: true, supportedV: 0 } })
    await a
    await new Promise(r => setTimeout(r, 30))
    expect(transport.streams.length, 'stale attach must not open a second stream').toBe(1)
  })
})

describe('W-USE-2 T6 S1 装配缝：displayStream（空闲流不渲染 in-flight 行）', () => {
  test('turnId=null/空壳/undefined → null（幻影行缺陷腿）；在跑流原样透传', async () => {
    const { displayStream } = await import('../src/execution/executionController.ts')
    // 空闲流形（controller 终态清缓冲产物）→ null：index 装配不得把空壳
    // 对象当在跑流渲染（幻影行 + 永久光标——pw S1 腿 0.1.7 候选实证缺陷）。
    expect(displayStream({ turnId: null, text: '' })).toBeNull()
    expect(displayStream(null)).toBeNull()
    expect(displayStream(undefined)).toBeNull()
    // 在跑流原样透传（首段上屏 + 光标语义保持）。
    const running = { turnId: 't1', text: 'PONG' }
    expect(displayStream(running)).toBe(running)
  })
})

test('首轮晚订阅和游标过期均恢复同一审批，重连不重发任务', async () => {
  const { controller, transport } = makeController()
  const approval = event('approval.requested', { payload: { approvalId: 'a1', toolName: 'Bash' } })
  const snapshot = { queue: { runningTurnId: 'turn-1', queuedTurnIds: [] }, pending: [approval], events: [] }
  transport.frames = [
    [{ ...snapshot, kind: 'baseline', headCursor: '1' }],
    [{ ...snapshot, kind: 'expired', headCursor: '2' }],
  ]
  await controller.attach()
  await waitFor(() => controller.status.getSnapshot().lastCursor === '1')
  expect(controller.status.getSnapshot().queue.runningTurnId).toBe('turn-1')
  controller.reconnect()
  await waitFor(() => controller.status.getSnapshot().lastCursor === '2')
  expect(controller.status.getSnapshot().pendingApprovals.map(a => a.approvalId)).toEqual(['a1'])
  await controller.decide('a1', 'denied')
  expect(transport.posts.map(p => p.path)).toEqual(['/execution/probe', '/execution/approval.decide'])
})
