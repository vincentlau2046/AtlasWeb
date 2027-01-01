import type { PermissionSelection } from './permissionMode'
// B 附表 §3 —— web-code 执行通道（排队、取消、审批的客户端面）。
// 职责边界（合同 §2/§4/§5/§8 对表）：
//  - UI 状态只读投影 + 命令发送；queue/approval 状态机在上游内核，
//    AtlasWeb 零自建裁判、零重复执法（上限/超时 300s 全归服务端）。
//  - decide bind 必含 turnId 且 ≡ 归属 turn（必改②客户端侧 fail-closed）：
//    归属 turnId 只取自 approval.requested 事件 bind，本地不推断；未知
//    approvalId → 硬错零派发。
//  - actorId 展示值取自 approval.settled 事件（f4 S2 抽验裁定），不本地推断。
//  - 事件 id 去重 + cursor 单调记录 + 断线 reconnect() 续传（E6 语义，
//    手动恢复面，与会话 follow retry() 同形）。
//  - queue.updated 事件不消费（payload.depth 单值无法重建 turnIds；turn 域
//    事件已充分——与 host 侧队列投影同裁定）。
//  - probe=off / 未授权 → 零渲染（视图层 Composer 返回 null，非 disabled 占位）。
// transport 注入形：单测 fake 与浏览器 HTTP 真体（createHttpExecutionTransport）
// 共面；零 ambient fetch。
/** workspace+session 绑定（bind 三元组的客户端源；null = 执行面未绑定）。 */
export interface ExecutionBinding {
  workspaceId: string
  sessionId: string
}

/** 命令/事件流 transport（注入 seam）。 */
export interface ExecutionTransport {
  post(path: string, body: unknown): Promise<{ status: number; body: unknown }>
  openEventStream(opts: {
    workspaceId: string
    sessionId: string
    cursor?: string
    signal: AbortSignal
  }): AsyncIterable<unknown>
}

export type ExecutionPhase = 'idle' | 'probing' | 'ready' | 'disabled' | 'error'
export type ExecutionDecision = 'approved' | 'denied'
export type SettledDecision = 'approved' | 'denied' | 'expired' | 'voidedByCancel'

/** 客户端队列投影 VM（纯投影；上游 kernel 权威）。 */
export interface ExecutionQueueVM {
  runningTurnId: string | null
  queuedTurnIds: string[]
}

export interface PendingApprovalVM {
  approvalId: string
  turnId: string
  toolName?: string
  path?: string
}

/** W43a 校验族视图（宿主 planArm.ts 契约镜像——面板消费面）。 */
export interface PlanArmView {
  kind: 'plan'
  digestState: string
  contentState: 'complete' | 'absent' | 'too_large' | 'unknown_form'
  content?: string
  version?: string
  canApprove: boolean
  reason?: string
}

/** W43e：计划臂状态（按请求身份归并——approvalId 键）。unavailable =
 *  投影 404/取回失败（计划审阅不可用显文基座——零视图材料）。 */
export interface PlanArmVM {
  status: 'loading' | 'ready' | 'unavailable'
  view?: PlanArmView
  approvalChannel?: { kind: string }
}

/** W43e：plan 决定状态机（回执前禁重复提交；failed = 决定未送达可重试；
 *  verifying = 超时正在核实禁重发——权威面 = settled 事件）。 */
export interface PlanDecisionVM {
  state: 'sending' | 'failed' | 'verifying'
}

export interface SettledApprovalVM {
  approvalId: string
  turnId: string
  decision: SettledDecision
  actorId: string
  timestamp: number
  toolName?: string
  path?: string
}

export interface ExecutionStatusModel {
  phase: ExecutionPhase
  error?: { code: string; message: string; operation?: 'createSession'; httpStatus?: number }
  reconnecting?: boolean
  /** 流级错误（流断线/error 事件）。命令面拒绝经 `error`（probe 失败同域）。 */
  streamError?: { code: string; message: string }
  queue: ExecutionQueueVM
  pendingApprovals: PendingApprovalVM[]
  settledApprovals: SettledApprovalVM[]
  /** W43e：计划臂按请求身份归并（approvalId 键；attach 重置 = 切换工作区
   *  清除旧正文与反馈——SDD 页面 5）。 */
  planArms: Record<string, PlanArmVM>
  /** W43e：plan 决定在途状态（同身份键；settled 权威面优先）。 */
  planDecisions: Record<string, PlanDecisionVM>
  /**
   * W-USE-2 T1（S1）：流式展示缓冲——turn.delta 文本按在跑回合累积。
   * 权威面 = follow/replay 投影消息流（completed 后弃缓冲、权威行接管，
   * 工单 §3-1 防双写/乱序/重放撕裂）；turnId null = 无在流回合（终态/
   * 重同步帧后清空）。
   */
  stream: { turnId: string | null; text: string }
  completing?: { turnId: string; text: string }
  /** 事件 cursor（单调；reconnect 续传源）。 */
  terminal?: { id: string; type: string; turnId?: string; message?: string }
  lastCursor: string | null
}

/** 可写观察源（controller.ts Source 同构最小面）。 */
interface WritableSource<T> {
  getSnapshot(): T
  set(next: T): void
  subscribe(fn: () => void): () => void
}

const emptyStatus = (): ExecutionStatusModel => ({
  phase: 'idle',
  queue: { runningTurnId: null, queuedTurnIds: [] },
  pendingApprovals: [],
  settledApprovals: [],
  planArms: {},
  planDecisions: {},
  stream: { turnId: null, text: '' },
  lastCursor: null,
})

/** v0 信封公共段（id=UUID、ts 信息性；schema 权威在服务端 strictObject）。 */
const envelope = () => ({ v: 0, id: crypto.randomUUID(), ts: Date.now() })

/**
 * 执行通道控制器：probe → 就绪后开执行事件流，事件投影入可观察状态，
 * 四写命令（submit/cancel/remove/decide）经 transport 派发。
 * 一个实例任一时刻至多一条活跃事件流（attach/reconnect 先 abort 旧流）。
 */
/**
 * S1 装配缝（W-USE-2 T6）：流对象 → 显示判定。controller 的空闲流形 =
 * `{ turnId: null, text: '' }`（终态清缓冲产物，对象恒在）——组装层直接透传
 * 会把空壳当在跑流渲染（幻影 in-flight 行 + 永久光标，pw S1 腿 0.1.7 候选
 * 实证）。在跑流（turnId 非 null）原样透传；空闲/缺席 → null（不渲染）。
 */
export function displayStream(stream: { turnId: string | null; text: string } | null | undefined): { turnId: string | null; text: string } | null {
  if (stream === null || stream === undefined) return null
  return stream.turnId !== null ? stream : null
}

export class ExecutionController {
  readonly status: import('@atlasweb/web-store').ObservableSnapshot<ExecutionStatusModel>

  private readonly model: WritableSource<ExecutionStatusModel>
  private readonly seenEventIds = new Set<string>()
  private streamAbort: AbortController | undefined
  private attachGen = 0
  private lastSubmit: { submitId: string; text: string; model?: string } | undefined

  constructor(
    private readonly transport: ExecutionTransport,
    private readonly options: {
      binding(): ExecutionBinding | null
      /** W43e：计划臂取回（connection.fetchPlanArm 注入——按需取回单源）。 */
      fetchPlanArm?: (workspaceId: string, sessionId: string, approvalId: string) => Promise<{ status: 'ready' | 'unavailable'; view?: PlanArmView; approvalChannel?: { kind: string } }>
      /** W43e：决定回执超时（缺省 8s；超时 → verifying 正在核实禁重发）。 */
      decideTimeoutMs?: number
    },
  ) {
    // Source 形与 controller.ts 同构（HostObservable 契约）——局部最小复刻，
    // 不为 20 行引入跨模块导出面。
    let snapshot = emptyStatus()
    const listeners = new Set<() => void>()
    this.model = {
      getSnapshot: () => snapshot,
      set: (next) => {
        snapshot = next
        for (const listener of listeners) listener()
      },
      subscribe: (fn: () => void) => {
        listeners.add(fn)
        return () => {
          listeners.delete(fn)
        }
      },
    }
    this.status = this.model
  }

  /** 重新绑定并探活：abort 在途流 → probe → ready 即开流（绑定变更入口）。
   * 代际守卫（终审 S2，latest-call-wins）：每次 attach 取 gen；probe await
   * 后所有状态写与 startStream 仅当仍为最新代——陈旧 attach 的 probe 后到
   * 不得开流（否则取代新流：队列/审批投影落错绑定）、不得覆写 phase。 */
  async attach(): Promise<void> {
    this.seenEventIds.clear()
    this.lastSubmit = undefined
    const gen = ++this.attachGen
    this.streamAbort?.abort()
    this.streamAbort = undefined
    const binding = this.options.binding()
    if (binding === null) {
      if (gen === this.attachGen) this.model.set({ ...emptyStatus(), phase: 'disabled' })
      return
    }
    if (gen === this.attachGen) this.model.set({ ...emptyStatus(), phase: 'probing' })
    let body: unknown
    try {
      const res = await this.transport.post('/execution/probe', {
        ...envelope(),
        type: 'capability.probe',
        bind: { workspaceId: binding.workspaceId, sessionId: binding.sessionId },
        payload: {},
      })
      if (res.status !== 200) {
        if (gen === this.attachGen) this.model.set({ ...emptyStatus(), phase: 'error', error: { code: 'probeFailed', message: `HTTP ${res.status}` } })
        return
      }
      body = res.body
    } catch (error) {
      if (gen === this.attachGen) this.model.set({ ...emptyStatus(), phase: 'error', error: { code: 'probeFailed', message: String(error) } })
      return
    }
    const probe = body as { enabled?: unknown }
    if (probe?.enabled !== true) {
      if (gen === this.attachGen) this.model.set({ ...emptyStatus(), phase: 'disabled' })
      return
    }
    if (gen !== this.attachGen) return
    this.model.set({ ...emptyStatus(), phase: 'ready' })
    this.startStream(binding)
  }

  /**
   * 命令派发公共尾（终审 Issue 1）：非 2xx → status.error 明示面 + 抛出
   * （服务端 message 透传；UI 由 data-exec-error 行承载）；2xx → 清前错
   * （error 面不滞留）。
   */
  private async postCommand(
    type: string,
    path: string,
    bind: ExecutionBinding & { turnId?: string },
    payload: Record<string, unknown>,
  ): Promise<void> {
    const generation = this.attachGen
    const res = await this.transport.post(path, { ...envelope(), type, bind, payload })
    const isCurrent = generation === this.attachGen
    if (res.status < 200 || res.status >= 300) {
      const body = res.body as { message?: unknown; code?: unknown } | null
      const detail = typeof body?.message === 'string' && body.message.length > 0 ? body.message : 'no detail'
      const message = `${type} rejected: HTTP ${res.status} — ${detail}`
      const code = body?.code === 'staleReview' || body?.code === 'reviewUnavailable' || body?.code === 'queueChanged' ? body.code : 'commandRejected'
      if (isCurrent) this.patch({ error: { code, message } })
      throw Object.assign(new Error(message), { code })
    }
    if (isCurrent && this.model.getSnapshot().error !== undefined) this.patch({ error: undefined })
  }

  /** 提交回合：submitId 客户端产一次（UUID）；reuse=true 复用上一次（E3 幂等重试）。
   *  W-UPLOAD-1 T3：attachments 透传（host 组 prompt 面；空数组 = 键不落
   *  wire 与零附件同形——wire 协议零新增回归守）。 */
  async submit(text: string, opts?: { reuseLastSubmitId?: boolean; attachments?: string[]; references?: string[]; permission?: PermissionSelection; model?: string; reviewId?: string }): Promise<{ submitId: string }> {
    const binding = this.requireReady()
    const reuse = opts?.reuseLastSubmitId === true && this.lastSubmit !== undefined
    const submitId = reuse ? this.lastSubmit!.submitId : crypto.randomUUID()
    const model = reuse ? this.lastSubmit!.model : opts?.model
    this.lastSubmit = { submitId, text, model }
    const attachments = opts?.attachments
    await this.postCommand('turn.submit', '/execution/turn.submit',
      { workspaceId: binding.workspaceId, sessionId: binding.sessionId },
      { submitId, text, ...opts?.permission, ...(opts?.reviewId ? { reviewId: opts.reviewId } : {}), ...(model !== undefined ? { model } : {}), ...(opts?.references?.length ? { references: opts.references } : {}), ...(attachments !== undefined && attachments.length > 0 ? { attachments } : {}) })
    return { submitId }
  }

  /** 运行中取消（kernel 落 cancelled 终态）。 */
  async cancel(turnId: string): Promise<void> {
    const binding = this.requireReady()
    await this.postCommand('turn.cancel', '/execution/turn.cancel',
      { workspaceId: binding.workspaceId, sessionId: binding.sessionId },
      { targetTurnId: turnId })
  }

  /** 排队中移除 ≡ turn.cancel(queued)：cancelled 终态，不静默移除。 */
  async remove(turnId: string): Promise<void> {
    const binding = this.requireReady()
    await this.postCommand('queue.remove', '/execution/queue.remove',
      { workspaceId: binding.workspaceId, sessionId: binding.sessionId },
      { targetTurnId: turnId })
  }

  /**
   * 审批决定：bind.turnId 必含且 ≡ approval.requested 归属 turn（必改②）。
   * 归属只取自事件 bind；未知 approvalId → 硬错零派发（fail-closed）。
   * W43e：plan 决定状态机随行——sending（回执前禁重复提交）→ 成功清
   * （权威面 = settled 事件）/ 非 2xx → failed（决定未送达可重试）/
   * 超时 → verifying（正在核实，重新查询禁重发）。
   */
  async decide(approvalId: string, decision: ExecutionDecision): Promise<void> {
    const binding = this.requireReady()
    const pending = this.model.getSnapshot().pendingApprovals.find(p => p.approvalId === approvalId)
    if (pending === undefined) {
      throw new Error(`approval "${approvalId}" is not pending — decide requires the owning turn binding (zero dispatch)`)
    }
    const previous = this.model.getSnapshot().planDecisions[approvalId]
    if (previous && previous.state !== 'failed') return
    this.patchPlanDecision(approvalId, { state: 'sending' })
    const current = () => {
      const now = this.options.binding()
      return now?.workspaceId === binding.workspaceId && now.sessionId === binding.sessionId &&
        this.model.getSnapshot().pendingApprovals.some(p => p.approvalId === approvalId && p.turnId === pending.turnId)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const outcome = await Promise.race([
        this.postCommand('approval.decide', '/execution/approval.decide',
          { workspaceId: binding.workspaceId, sessionId: binding.sessionId, turnId: pending.turnId },
          { approvalId, decision }).then(() => 'accepted' as const),
        new Promise<'timeout'>(resolve => {
          timer = setTimeout(() => resolve('timeout'), this.options.decideTimeoutMs ?? 8_000)
        }),
      ])
      if (!current()) return
      if (outcome === 'timeout') {
        this.patchPlanDecision(approvalId, { state: 'verifying' })
        return
      }
      const next = this.model.getSnapshot()
      const planDecisions = { ...next.planDecisions }
      delete planDecisions[approvalId]
      this.model.set({ ...next, planDecisions })
    } catch (error) {
      if (current()) this.patchPlanDecision(approvalId, {
        state: error instanceof Error && error.message.startsWith('approval.decide rejected: HTTP ') ? 'failed' : 'verifying',
      })
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  /** W43e：plan 决定在途状态写（身份键；不存在则建）。 */
  private patchPlanDecision(approvalId: string, value: PlanDecisionVM): void {
    const snapshot = this.model.getSnapshot()
    this.model.set({ ...snapshot, planDecisions: { ...snapshot.planDecisions, [approvalId]: value } })
  }

  /**
   * W43e：计划臂按需取回（按请求身份归并——approvalId 键幂等：loading/ready
   * 不重取；unavailable 允许重查【刷新只重取仍活动请求——SDD 页面 5】）。
   * 正文按需取回单源 = options.fetchPlanArm（connection 注入）。
   */
  async loadPlanArm(approvalId: string): Promise<void> {
    const binding = this.options.binding()
    const fetcher = this.options.fetchPlanArm
    if (binding === null || fetcher === undefined) return
    const current = this.model.getSnapshot().planArms[approvalId]
    if (current?.status === 'loading' || current?.status === 'ready') return
    const snapshot = this.model.getSnapshot()
    this.model.set({ ...snapshot, planArms: { ...snapshot.planArms, [approvalId]: { status: 'loading' } } })
    try {
      const res = await fetcher(binding.workspaceId, binding.sessionId, approvalId)
      const next = this.model.getSnapshot()
      if (res.status === 'ready' && res.view !== undefined) {
        this.model.set({ ...next, planArms: { ...next.planArms, [approvalId]: { status: 'ready', view: res.view, ...(res.approvalChannel !== undefined ? { approvalChannel: res.approvalChannel } : {}) } } })
      } else {
        this.model.set({ ...next, planArms: { ...next.planArms, [approvalId]: { status: 'unavailable' } } })
      }
    } catch {
      const next = this.model.getSnapshot()
      this.model.set({ ...next, planArms: { ...next.planArms, [approvalId]: { status: 'unavailable' } } })
    }
  }

  /**
   * 格 5（W-USE-1 ④ 新建会话）：POST /execution/sessions——裸形 body
   * {workspaceId, text[, forkFromSessionId]}（W-DLV-1 T1 派生三参形；非 kernel
   * 命令 envelope：pinned 0.1.131 协议无
   * session.create，bind.sessionId 必填不适用——创建时尚无会话）。200 回读
   * {sessionId}（引擎 result JSON session_id 回读形）；非 2xx / 200 缺
   * sessionId → status.error 明示 + throw（postCommand 同族错误面；fail-closed
   * 零杜撰 id）。**创建不依赖打开会话**（终审 Critical 1 修形：空实例
   * sessionId 缺 → attach disabled 相 → phase gate 即死端；gate 在挂点装配
   * 面——config.execution 缺则控制器不构造，见 index.tsx）。transport.post
   * 网络拒 → commandRejected 明示 + throw（终审 Important 2：不静默）。
   */
  async createSession(input: { live?: boolean; workspaceId: string; text: string; forkFromSessionId?: string; forkAtMessageId?: string; attachments?: string[]; references?: string[]; model?: string; permission?: PermissionSelection }): Promise<{ sessionId: string; live?: boolean }> {
    let res: { status: number; body: unknown }
    try {
      // W-DLV-1 T1：forkFromSessionId 透传（派生面；undefined 键不落 wire）。
      res = await this.transport.post('/execution/sessions', {
        ...input.permission,
        ...(input.model ? { model: input.model } : {}),
        ...(input.live ? { live: true } : {}),
        workspaceId: input.workspaceId,
        text: input.text,
        ...(input.references?.length ? { references: input.references } : {}),
        ...(input.attachments?.length ? { attachments: input.attachments } : {}),
        ...(input.forkFromSessionId === undefined ? {} : { forkFromSessionId: input.forkFromSessionId }),
        ...(input.forkAtMessageId === undefined ? {} : { forkAtMessageId: input.forkAtMessageId }),
      })
    } catch (error) {
      const message = `createSession rejected: ${error instanceof Error ? error.message : String(error)}`
      this.patch({ error: { code: 'commandRejected', operation: 'createSession', message } })
      throw new Error(message)
    }
    if (res.status < 200 || res.status >= 300) {
      const body = res.body as { message?: unknown; code?: unknown } | null
      const detail = typeof body?.message === 'string' && body.message.length > 0 ? body.message : 'no detail'
      const anchorError = body?.code === 'invalidForkAnchor' || body?.code === 'forkAnchorUnavailable'
      const message = anchorError ? detail : `createSession rejected: HTTP ${res.status} — ${detail}`
      this.patch({ error: { code: anchorError ? body.code as string : 'commandRejected', operation: 'createSession', httpStatus: res.status, message } })
      throw new Error(message)
    }
    const sessionId = (res.body as { sessionId?: unknown } | null)?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      const message = 'createSession rejected: HTTP 200 — missing sessionId'
      this.patch({ error: { code: 'commandRejected', operation: 'createSession', httpStatus: res.status, message } })
      throw new Error(message)
    }
    if (this.model.getSnapshot().error !== undefined) this.patch({ error: undefined })
    return { sessionId, ...(res.status === 202 ? { live: true } : {}) }
  }

  /** 断线手动重连：以 lastCursor 续传（恰一次语义由服务端 cursor 权威）。 */
  reconnect(): void {
    const binding = this.options.binding()
    if (binding === null || this.model.getSnapshot().phase !== 'ready') return
    if (this.model.getSnapshot().reconnecting) return
    this.patch({ reconnecting: true })
    this.streamAbort?.abort()
    this.startStream(binding)
  }

  /** 终止事件流（dispose 面；绑定状态保留）。 */
  dispose(): void {
    this.streamAbort?.abort()
    this.streamAbort = undefined
  }

  private requireReady(): ExecutionBinding {
    if (this.model.getSnapshot().phase !== 'ready') {
      throw new Error('execution channel is not ready (probe first)')
    }
    const binding = this.options.binding()
    if (binding === null) throw new Error('execution channel has no binding')
    return binding
  }

  private startStream(binding: ExecutionBinding): void {
    const ac = new AbortController()
    this.streamAbort = ac
    void this.pump(binding, ac.signal, ac)
  }

  private async pump(binding: ExecutionBinding, signal: AbortSignal, ac: AbortController): Promise<void> {
    const cursor = this.model.getSnapshot().lastCursor
    try {
      for await (const frame of this.transport.openEventStream({
        workspaceId: binding.workspaceId,
        sessionId: binding.sessionId,
        ...(cursor !== null ? { cursor } : {}),
        signal,
      })) {
        if (ac.signal.aborted || ac !== this.streamAbort) return // 被新流取代
        this.applyFrame(frame, binding)
      }
      if (ac === this.streamAbort && !ac.signal.aborted) {
        // 服务端正常关流：明示断流面（不静默假活）。
        const s = this.model.getSnapshot()
        this.model.set({ ...s, reconnecting: false, streamError: { code: 'streamClosed', message: 'execution event stream closed' } })
      }
    } catch (error) {
      if (ac.signal.aborted || ac !== this.streamAbort) return
      const s = this.model.getSnapshot()
      const message = String(error)
      // 216 裁定（F4 2026-12-21，fail-closed 为准 + 硬条件）：未授权工作区
      // 流断须可读明示——403 分类出专属 code（UI 呈「未授权工作区」+ 恢复
      // 入口，W3「禁用时旁边必须有可读原因和下一步」硬判据），其余保持
      // generic streamFailed。
      const code = message.includes('HTTP 403') ? 'workspaceUnauthorized' : 'streamFailed'
      this.model.set({ ...s, reconnecting: false, streamError: { code, message } })
    }
  }

  /** 帧 = replay 三态 control 帧（kind/headCursor）或事件帧（type/cursor）。 */
  private applyFrame(frame: unknown, binding: ExecutionBinding): void {
    const rec = frame as Record<string, unknown>
    if (rec === null || typeof rec !== 'object') return
    if (rec.kind === 'baseline' || rec.kind === 'delta' || rec.kind === 'expired') {
      // W-USE-2 T1 撕裂腿②：重同步帧（baseline/expired——重连/锚漂移重放）
      // → 展示缓冲重置：权威面由重放重建，旧缓冲防残显/双拼。delta 帧
      // （增量）不清，累积面不受帧边界打扰。
      if (this.model.getSnapshot().streamError || this.model.getSnapshot().reconnecting) {
        this.patch({ streamError: undefined, reconnecting: false })
      }
      if (rec.kind !== 'delta') {
        if (rec.queue && Array.isArray(rec.pending)) {
          this.seenEventIds.clear()
          this.patch({ queue: rec.queue as ExecutionQueueVM, pendingApprovals: [], streamError: undefined })
          if (rec.terminal) this.applyEvent(rec.terminal, binding)
          for (const event of rec.pending) this.applyEvent(event, binding)
        }
        const s0 = this.model.getSnapshot()
        if (s0.stream.turnId !== null || s0.stream.text !== '') {
          this.model.set({ ...s0, stream: { turnId: null, text: '' } })
        }
      }
      const events = Array.isArray(rec.events) ? rec.events : []
      for (const event of events) this.applyEvent(event, binding)
      if (typeof rec.headCursor === 'string') this.patch({ lastCursor: rec.headCursor })
      return
    }
    this.applyEvent(frame, binding)
  }

  private applyEvent(event: unknown, binding: ExecutionBinding): void {
    const rec = event as Record<string, unknown>
    if (rec === null || typeof rec !== 'object' || typeof rec.type !== 'string') return
    const id = typeof rec.id === 'string' ? rec.id : null
    if (id === null || this.seenEventIds.has(id)) return // 恰一次（id 去重）
    this.seenEventIds.add(id)
    // bind 精确投递：不属于当前绑定的事件零消费。
    const eventBind = rec.bind as Record<string, unknown> | undefined
    if (eventBind?.workspaceId !== binding.workspaceId || eventBind?.sessionId !== binding.sessionId) return
    const cursor = typeof rec.cursor === 'string' ? rec.cursor : null
    const turnId = typeof eventBind?.turnId === 'string' ? eventBind.turnId : null
    const s = this.model.getSnapshot()
    const queue = { runningTurnId: s.queue.runningTurnId, queuedTurnIds: [...s.queue.queuedTurnIds] }
    let pending = s.pendingApprovals
    let settled = s.settledApprovals
    let stream = s.stream
    switch (rec.type) {
      case 'turn.accepted':
        if (turnId !== null && !queue.queuedTurnIds.includes(turnId) && queue.runningTurnId !== turnId) {
          queue.queuedTurnIds.push(turnId)
        }
        break
      case 'turn.started':
        if (turnId !== null) {
          queue.runningTurnId = turnId
          queue.queuedTurnIds = queue.queuedTurnIds.filter(t => t !== turnId)
        }
        break
      case 'turn.completed':
      case 'turn.failed':
      case 'turn.cancelled':
        if (turnId !== null) {
          if (queue.runningTurnId === turnId) queue.runningTurnId = null
          queue.queuedTurnIds = queue.queuedTurnIds.filter(t => t !== turnId)
          // T1：终态 → 展示缓冲清（权威消息行接管；恰一次由投影承载）。
          if (stream.turnId === turnId) stream = { turnId: null, text: '' }
        }
        break
      case 'approval.requested': {
        const payload = rec.payload as Record<string, unknown> | undefined
        const approvalId = payload?.approvalId
        if (typeof approvalId === 'string' && turnId !== null && !pending.some(p => p.approvalId === approvalId)) {
          const toolName = payload?.toolName
          const path = (payload?.actionDigest as { path?: unknown } | undefined)?.path
          pending = [...pending, {
            approvalId,
            turnId,
            ...(typeof path === 'string' && path.length <= 240 ? { path } : {}),
            ...(typeof toolName === 'string' && toolName.length > 0 && toolName !== 'unknown' ? { toolName } : {}),
          }]
        }
        break
      }
      case 'approval.settled': {
        const payload = rec.payload as Record<string, unknown> | undefined
        const approvalId = payload?.approvalId
        const decision = payload?.decision
        const actorId = payload?.actorId
        const timestamp = payload?.timestamp
        if (typeof approvalId === 'string') {
          const request = pending.find(p => p.approvalId === approvalId)
          pending = pending.filter(p => p.approvalId !== approvalId)
          if (
            (decision === 'approved' || decision === 'denied' || decision === 'expired' || decision === 'voidedByCancel')
            && typeof actorId === 'string' && typeof timestamp === 'number'
          ) {
            if (!settled.some(entry => entry.approvalId === approvalId)) {
              const entry: SettledApprovalVM = { ...request, approvalId, turnId: turnId ?? '', decision, actorId, timestamp }
              settled = [...settled, entry].slice(-50)
            }
          }
        }
        break
      }
      case 'turn.delta': {
        // W-USE-2 T1（S1）：展示缓冲累积。撕裂三腿（工单 v1.1 必改 2）：
        // ①换在跑回合（缓冲回合 ≠ delta 回合 = 当前在跑回合）→ 缓冲重置；
        // ③终态后迟到 delta（非缓冲回合且非在跑回合）→ 丢弃不复活。
        const text = (rec.payload as { text?: unknown } | undefined)?.text
        if (typeof text === 'string' && turnId !== null) {
          if (stream.turnId === turnId) {
            stream = { turnId, text: stream.text + text }
          } else if (turnId === queue.runningTurnId) {
            stream = { turnId, text }
          }
        }
        break
      }
      case 'queue.updated':
      case 'error':
        // queue.updated：depth 单值不重建 turnIds（同 host 投影裁定）；
        // error 事件经 streamError 面。
        if (rec.type === 'error') {
          const payload = rec.payload as { error?: { code?: unknown; message?: unknown } } | undefined
          const e = payload?.error
          this.model.set({
            ...s,
            queue,
            pendingApprovals: pending,
            settledApprovals: settled,
            ...(cursor !== null ? { lastCursor: cursor } : {}),
            streamError: { code: typeof e?.code === 'string' ? e.code : 'unknown', message: typeof e?.message === 'string' ? e.message : 'execution error event' },
          })
          return
        }
        break
      default:
        return // 未知事件类型零消费（strictObject 服务端权威）
    }
    this.model.set({
      ...s,
      queue,
      pendingApprovals: pending,
      settledApprovals: settled,
      ...(rec.type === 'turn.started' ? { terminal: undefined } : {}),
      ...(['turn.completed', 'turn.cancelled', 'turn.failed'].includes(rec.type) && (turnId === null || !s.queue.queuedTurnIds.includes(turnId)) ? { terminal: { id, type: rec.type, turnId: turnId ?? undefined, message: (rec.payload as {message?: string})?.message } } : {}),
      stream,
      ...(rec.type === 'turn.completed' && turnId && s.stream.turnId === turnId && s.stream.text
        ? { completing: { turnId, text: s.stream.text } } : {}),
      ...(cursor !== null ? { lastCursor: cursor } : {}),
    })
  }

  private patch(partial: Partial<ExecutionStatusModel>): void {
    this.model.set({ ...this.model.getSnapshot(), ...partial })
  }
}

/**
 * 浏览器 HTTP 真体 transport：POST JSON 命令 + GET SSE 事件流
 * （`data: <json>\n\n` 帧；fetch ReadableStream 解析，signal abort 断流）。
 */
export function createHttpExecutionTransport(options: {
  baseUrl: string
  fetch?: typeof fetch
  headers?: Record<string, string>
}): ExecutionTransport {
  const doFetch = options.fetch ?? fetch.bind(globalThis)
  const baseHeaders = options.headers ?? {}
  const url = (path: string, params?: Record<string, string>): string => {
    const u = new URL(options.baseUrl.replace(/\/$/, '') + path)
    if (params !== undefined) {
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    }
    return u.toString()
  }
  return {
    async post(path, body) {
      const res = await doFetch(url(path), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...baseHeaders },
        body: JSON.stringify(body),
      })
      const text = await res.text()
      let parsed: unknown = null
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text)
        } catch {
          parsed = { raw: text }
        }
      }
      return { status: res.status, body: parsed }
    },
    async *openEventStream(opts) {
      const params: Record<string, string> = { workspaceId: opts.workspaceId, sessionId: opts.sessionId }
      if (opts.cursor !== undefined) params.cursor = opts.cursor
      const res = await doFetch(url('/execution/events', params), {
        headers: { accept: 'text/event-stream', ...baseHeaders },
        signal: opts.signal,
      })
      if (!res.ok || res.body === null) {
        throw new Error(`execution event stream failed: HTTP ${res.status}`)
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) return
        buf += decoder.decode(value, { stream: true })
        let sep: number
        while ((sep = buf.indexOf('\n\n')) >= 0) {
          const raw = buf.slice(0, sep)
          buf = buf.slice(sep + 2)
          for (const line of raw.split('\n')) {
            if (!line.startsWith('data:')) continue
            const payload = line.slice(5).trim()
            if (payload.length === 0) continue
            try {
              yield JSON.parse(payload) as unknown
            } catch {
              // 非 JSON data 行跳过（keep-alive 注释帧等）。
            }
          }
        }
      }
    },
  }
}
