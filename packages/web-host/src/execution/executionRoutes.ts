import { realpath } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import type { ApprovalPreview, RuleScope } from './approvalPreview'
import type { AskEngineReceipt } from './webTurnEvidence'
import { verifyPermissionSelection, type PermissionMode } from './permissionMode'
import { captureAttachments, referencePrompt, saveAttachments } from '../workspaceAttachments'
/**
 * B 附表 §3 —— executionRoutes（POST 路由域，auth fence 之后由 httpHost
 * 挂载；bind 三元组 host 侧先校验再入 upstream，E2）。
 *
 * 职责边界：
 *  - capability.probe（合同 §2 命令 1）：仅需连接级鉴权（httpHost fence +
 *    cookie 已在上游完成），泄露面仅 on/off + 受支持 v。
 *  - 五写命令 host 侧预校验：bind 三元组形态（非空字符串）+ workspaceId
 *    授权对表（E1：无授权 turn.submit 拒且 upstream 零触达——引擎零启动
 *    语义由「未授权 = 不构造 upstream」+ 本预校验双层承载）。
 *  - 上限执法归上游 kernel（合同 §8），本域零重复执法，仅映射边界错误码
 *    到 HTTP status（呈现面）。
 *  - 组合根恰一次（§7 对表腿）：同一 upstream 实例二次注入本域 = 硬错
 *    （WeakSet 守卫；重复注入 workspaceAuth 面在 upstream 构造侧同守卫）。
 *
 * B2 追加（附表 §3）：
 *  - 事件单 tap：构造期对 kernel onEvent 挂**一个**监听，扇出到队列投影
 *    （queue.ts）/ 证据落档（approvals.ts）/ 本域订阅者（SSE 面）。零第二
 *    订阅路径，kernel 事件流唯一点。
 *  - 只读查询面：queueSnapshot / approvalEvidence（workspace 强制限定）/
 *    replay（kernel replaySince 透传，三态原样）。
 *  - dispose：释放 tap（测试与热替换用；host 生命周期内零调用）。
 *
 * 零外部依赖；零副作用 at import。
 */
// 单接触点纪律（§1）：类型面经 upstream 薄适配 re-export 取，子路径
// specifier 仅 upstream.ts 一处（自动执法腿机器判）。
import type { ExecutionReplay, WebExecutionCommand, WebExecutionEvent, WebExecutionError } from './upstream'
import type { ExecutionUpstream } from './upstream'
import type { WorkspaceAuthorizer } from './workspaceAuth'
import { createQueueProjection, type ExecutionQueueSnapshot } from './queue'
import { createApprovalEvidenceStore, type ApprovalDecision, type ApprovalEvidence } from './approvals'
import { composeAttachmentsPrompt } from '../attachmentPrompt'

/** 五写命令（capability.probe 由 probe() 承载，不经 kernel）。 */
const WRITE_COMMAND_TYPES = ['turn.submit', 'turn.cancel', 'queue.remove', 'approval.decide', 'follow.resume'] as const
export type WriteCommandType = (typeof WRITE_COMMAND_TYPES)[number]

export interface ExecutionRoutesOptions {
  deliveryStorage?: string
  upstream: ExecutionUpstream
  workspaceAuth: WorkspaceAuthorizer
  /**
   * W-DLV-1 T1 L8 裁定 + W-MAINT-1 T3（工单 v1.4 @8a8c9a2）域化升级：
   * fork 目标 workspace 域判 oracle（组合点 launchCli 从 host 布局探针装配
   * ——storageRoot = dirname(scope 'main' storageDir)，v1.3 勘正 leaf 唯一
   * 可行 scope 形）。forkFromSessionId 在场且 oracle 判否 → 400 零 upstream
   * 触达。缺省（undefined）= fail-closed（fork 全拒），禁静默放宽缺省形。
   */
  forkTargetInDomain?: (workspaceId: string, sessionId: string) => boolean | Promise<boolean>
  /**
   * W2-T1/T2 宿主 revision 授权态（会签 2026-12-21）：bypass 授权唯一依据 =
   * 宿主 store 确认态（actor 绑 + revision 版本校验）——客户端单一布尔值不能
   * 授予持续 Bypass（接缝显文：引擎回显/客户端标志 = 展示态）。缺省 =
   * 未接线（bypass 面维持 T06-B 过渡形，store 判据跳过——组合根逐台接线）。
   */
  permissionState?: import('./permissionState').PermissionStateStore
  /** 授权态 actor 派生（凭据指纹同源——W1 credentialActor 同族）；缺省 = upstream.actorId。 */
  actorId?: () => string
  /** 注入面（单测 / 组合根共享）；缺省 = 本域内构造。 */
  queue?: ReturnType<typeof createQueueProjection>
  evidence?: ReturnType<typeof createApprovalEvidenceStore>
  /** W-0144 CE2 卡 4 前置：任务执行意图写面（组合根闭包——launchCli 顶层
   *  Map 同源 take；POST /execution/task-execution-launch 域检+形校验后调）。
   *  缺席 = 路由 200 {ok:false, error:'unavailable'}（零臂降形）。 */
  taskExecutionLaunch?: { setIntent: (sessionId: string, taskId: string, expectedRevision: number) => void }
}

type PermissionSelectionReceipt = { mode: PermissionMode; revision: number; bypassAuthorized: boolean }
type SessionCreateReceipt = { sessionId: string; permission?: { requested: unknown; applied: PermissionMode; notice?: string } }

export interface ExecutionDispatchResult {
  status: number
  body: WebExecutionEvent | (WebExecutionError & { httpStatusHint?: never }) | { error: string; code: string }
    | SessionCreateReceipt | PermissionSelectionReceipt
}

export interface ExecutionRoutes {
  probe: () => { enabled: boolean; supportedV: number }
  /** W-0140 卡 1：AC-06 pending ask 投影（per [ws, session]；载荷透传零改写）。 */
  askReceipts(workspaceId: string, sessionId: string): Array<{ askId: string; state: AskReceiptState }>
  pendingAsks(workspaceId: string, sessionId: string): Array<{ askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }>
  /** W-0140 卡 1：答案提交（原子性校验链 + fail-closed 分态——throw code invalidRequest）。 */
  answerSessionAsk(workspaceId: string, sessionId: string, askId: string, payload: unknown): Promise<{ state: 'settled' | 'alreadyAnswered' | 'unknown' }>
  dispatch: (command: WebExecutionCommand, local?: boolean, requestActor?: string) => Promise<ExecutionDispatchResult>
  /** 格 5（④ 新建会话）：POST /execution/sessions——host 侧预校验同族
   * （workspace 授权对表 + text 非空）后直调 upstream.createSession（route
   * 层新入口，不经 kernel 命令并型——pinned 0.1.146 无 session.create
   * （0.1.131 时点初判，0.1.143 re-pin 复验 @2026-12-04：runtime 域零命中））。
   * 成功 → 200 {sessionId}（引擎 result JSON session_id 回读形）。
   * W-DLV-1 T1：forkFromSessionId 在场 = 派生——host 预验非空 string ∧
   * /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/（首字符禁 '-' = spawn argv flag
   * 注入钉，§5-3）→ 违 400 {code:'invalidRequest'} 且 engine 零触达。
   * v1.2/v1.3 类型钉：签名 unknown（拆包裸值透传）——键在场非 string
   * 静默降 undefined = 200 假新会话缺口，预验在此 fail-closed。 */
  createSession(workspaceId: string, text: string, forkFromSessionId?: unknown, attachments?: unknown, live?: boolean, references?: unknown, model?: unknown, permission?: unknown, bypassConfirmed?: unknown, local?: boolean, draftKey?: unknown, authorizationRevision?: unknown, requestActor?: string, forkAtMessageId?: unknown): Promise<ExecutionDispatchResult>
  /** B2 队列读投影（纯投影，零执法）。 */
  terminalSnapshot: (ws: string, session: string) => WebExecutionEvent | undefined
  pendingSnapshot: (ws: string, session: string) => WebExecutionEvent[]
  activitySnapshot: (ws: string) => ProjectSessionActivity[]
  queueSnapshot: (workspaceId: string, sessionId: string) => ExecutionQueueSnapshot
  queuedDrafts: (workspaceId: string, sessionId: string) => ReturnType<NonNullable<ExecutionUpstream['queuedDrafts']>>
  editQueuedDraft(body: unknown): { status: number; body: unknown }
  /** B2 审批证据查询（服务端面；workspace 强制限定）。 */
  saveApprovalRule(ws: string, session: string, id: string, scope: RuleScope): Promise<unknown>
  approvalPreview: (ws: string, session: string, id: string, turn?: string) => ApprovalPreview | undefined
  planArm: (ws: string, session: string, id: string, turn?: string) => ApprovalPreview['plan']
  approvalEvidence: (workspaceId: string, filter?: { sessionId?: string; turnId?: string }) => ApprovalEvidence[]
  /** W4-S1：引擎硬拒绝记录（B 卡独立分列读面；workspace 强制限定）。 */
  approvalDenials: (workspaceId: string, sessionId?: string) => Array<{ toolName: string; reason?: string; source?: string; ts: number }>
  /** W45 卡 1 CS2b：Auto 分类器异常读数（B-form 分立读面；workspace 强制限定）。 */
  autoFailureDiagnostics?: (workspaceId: string, sessionId?: string) => Array<{ turnId: string; counts: { unparseable: number; timeout: number; service_error: number }; ts: number }>
  /** B2 事件回放（kernel replaySince 三态透传：baseline/delta/expired）。 */
  replay: (workspaceId: string, sessionId: string, cursor?: string) => ExecutionReplay
  /** B2 事件流订阅（单一 kernel tap 的扇出面；返回退订）。 */
  subscribe: (listener: (event: WebExecutionEvent) => void) => () => void
  /** W2-T2 宿主确认（R2）：bypass/auto 授权态写入（capabilities 校验前置——
   *  失败 400 store 零变更 = 保留原选择显原因不自动发送）。 */
  confirmPermissionMode(actor: string, workspaceId: string, sessionKey: string, mode: 'bypassPermissions' | 'auto' | 'default', confirmed: boolean): Promise<ExecutionDispatchResult>
  /** W2-T2 模式设定（R4/R6）：expectedRevision 乐观锁——陈旧 = 409。 */
  setPermissionMode(actor: string, workspaceId: string, sessionKey: string, mode: 'bypassPermissions' | 'auto' | 'default', expectedRevision: number): Promise<ExecutionDispatchResult>
  /** W2-T7 授权态回显（echo 版本柄）：store 在场且 bypass 已确认才出值——
   *  显示/hydrate 面（revision 非密钥；提交门仍逐命令对表 409 兜底），
   *  零授权态 = undefined（零杜撰）。 */
  permissionAuthorization(actor: string, workspaceId: string, sessionKey: string): { revision: number; bypassAuthorized: boolean } | undefined
  /** 释放 kernel tap（host 生命周期内零调用；测试收尾用）。 */
  dispose: () => void
}

export type ProjectSessionActivity = {
  sessionId: string
  title?: string | null
  running: boolean
  awaitingDecision: number
  questions: number
}

type AskReceiptState = 'submitted' | 'closed' | AskEngineReceipt

const mountedUpstreams = new WeakSet<object>()

/** kernel 边界错误码 → HTTP status（呈现面映射；零执法语义）。 */
export function errorStatus(code: string): number {
  switch (code) {
    case 'invalidBind': return 400
    case 'notFound': return 404
    case 'approvalBindMismatch': return 403
    case 'alreadySettled': return 409
    case 'queueFull': return 429
    case 'resourceLimit': return 429
    case 'notImplemented': return 501
    default: return 400
  }
}

export function createExecutionRoutes(options: ExecutionRoutesOptions): ExecutionRoutes {
  if (mountedUpstreams.has(options.upstream as unknown as object)) {
    throw new Error('execution upstream already mounted into a route set (§7 组合根恰一次)')
  }
  mountedUpstreams.add(options.upstream as unknown as object)
  if (typeof options.workspaceAuth?.isGranted !== 'function') {
    throw new Error('workspaceAuth authorizer is required (bind workspaceId grant check, E1/E2)')
  }

  const queue = options.queue ?? createQueueProjection()
  const evidence = options.evidence ?? createApprovalEvidenceStore()
  const activeSessions = new Map<string, Set<string>>()
  const terminals = new Map<string, WebExecutionEvent>()
  const pending = new Map<string, WebExecutionEvent>()
  // Keep question content only while its input channel is live.
  const pendingAskView = new Map<string, Map<string, { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }>>()
  // Only IDs and disposition survive settlement. Keep the last 128 across sessions.
  const receipts = new Map<string, { ws: string; sid: string; askId: string; state: AskReceiptState }>()
  function finishAsk(ws: string, sid: string, askId: string, state: AskReceiptState) {
    const key = ws + '\u0000' + sid
    const view = pendingAskView.get(key)
    const previous = receipts.get(askId)
    if (!view?.delete(askId) && !(previous?.ws === ws && previous.sid === sid && previous.state === 'submitted' && state !== 'submitted')) return
    if (view?.size === 0) pendingAskView.delete(key)
    receipts.delete(askId)
    receipts.set(askId, { ws, sid, askId, state })
    if (receipts.size > 128) receipts.delete(receipts.keys().next().value!)
  }
  options.upstream.onAskClosed?.((ws, sid, id, state) => finishAsk(ws, sid, id, state ?? 'closed'))
  options.upstream.onAskRequests?.((ws, sid, entry) => {
    const key = `${ws}\u0000${sid}`
    let m = pendingAskView.get(key)
    if (m === undefined) { m = new Map(); pendingAskView.set(key, m) }
    if (!receipts.has(entry.askId)) m.set(entry.askId, entry)
  })
  const askInvalid = (): Error => {
    const e = new Error('invalid ask answers payload')
    ;(e as { code?: string }).code = 'invalidRequest'
    return e
  }
  const listeners = new Set<(event: WebExecutionEvent) => void>()
  // 事件单 tap：投影/证据/订阅者全部经此扇出（kernel 订阅恰一个）。
  const offKernel = options.upstream.onEvent((event) => {
    if (event.type === 'approval.requested') pending.set(JSON.stringify([event.bind.workspaceId, event.bind.sessionId, event.payload.approvalId]), event)
    if (event.type === 'approval.settled') pending.delete(JSON.stringify([event.bind.workspaceId, event.bind.sessionId, event.payload.approvalId]))
    const { workspaceId, sessionId, turnId } = event.bind
    const wasWaiting = event.type === 'turn.cancelled' && turnId &&
      queue.snapshot(workspaceId, sessionId).queuedTurnIds.includes(turnId)
    queue.apply(event)
    if (['turn.accepted', 'turn.started', 'turn.completed', 'turn.failed', 'turn.cancelled'].includes(event.type)) {
      const snapshot = queue.snapshot(workspaceId, sessionId)
      if (snapshot.runningTurnId || snapshot.queuedTurnIds.length) {
        let sessions = activeSessions.get(workspaceId)
        if (!sessions) activeSessions.set(workspaceId, sessions = new Set())
        sessions.add(sessionId)
      } else {
        const sessions = activeSessions.get(workspaceId)
        sessions?.delete(sessionId)
        if (!sessions?.size) activeSessions.delete(workspaceId)
      }
    }
    const key = JSON.stringify([workspaceId, sessionId])
    if (event.type === 'turn.started') terminals.delete(key)
    if (!wasWaiting && ['turn.completed', 'turn.cancelled', 'turn.failed'].includes(event.type) && !queue.snapshot(workspaceId, sessionId).runningTurnId) {
      terminals.set(key, event)
    }
    evidence.apply(event)
    for (const listener of [...listeners]) {
      try {
        listener(event)
      } catch {
        // 订阅者异常不腐蚀其余扇出面（SSE 写入面自带终流处置）。
      }
    }
  })

  /** E1/E2 host 侧预校验：bind 形态 + 授权对表；拒且 upstream 零触达。 */
  const bindPrecheck = (command: WebExecutionCommand): { code: string; message: string } | null => {
    const ws = command?.bind?.workspaceId
    const s = command?.bind?.sessionId
    if (typeof ws !== 'string' || ws.length === 0 || typeof s !== 'string' || s.length === 0) {
      return { code: 'invalidBind', message: 'bind.workspaceId/bind.sessionId must be non-empty strings' }
    }
    if (!options.workspaceAuth.isGranted(ws)) {
      return { code: 'workspaceNotGranted', message: `workspace "${ws}" is not granted for execution` }
    }
    return null
  }

  async function modelRejection(workspaceId: string, model?: unknown) {
    if (model !== undefined && (typeof model !== 'string' || !model.length)) return 'invalidModel'
    if (!options.upstream.queryModels) return model === undefined ? undefined : 'invalidModel'
    const query = await options.upstream.queryModels(workspaceId, model as string | undefined)
    if (query.state === 'legacy') return model === undefined ? undefined : 'invalidModel'
    if (query.state === 'invalid') return 'invalidModel'
    if (query.state !== 'ready') return 'modelQueryFailed'
    const selected = model === undefined ? query.effectiveDefault : query.requested
    return selected?.status === 'resolved' ? undefined : selected?.reasonCode ?? 'invalidModel'
  }
  const rejectModel = (message: string) => ({ status: message === 'modelQueryFailed' ? 503 : 400,
    body: { code: message, message, retryable: message === 'modelQueryFailed' } })

  function approvalPreview(ws: string, session: string, id: string, turn?: string) {
    if (!options.workspaceAuth.isGranted(ws)) return undefined
    const event = pending.get(JSON.stringify([ws, session, id]))
    if (event?.type !== 'approval.requested' || !event.bind.turnId || (turn !== undefined && event.bind.turnId !== turn)) return undefined
    const digest = (event.payload as { actionDigest?: { previewRef?: unknown } }).actionDigest
    if (typeof digest?.previewRef !== 'string') return undefined
    return options.upstream.pendingPreview?.(ws, session, event.bind.turnId, digest.previewRef)
  }

  async function permissionSelection(ws: string, value: unknown, confirmed: unknown, local: boolean, model?: unknown) {
    const caps = value === 'auto' || value === 'bypassPermissions' ? await options.upstream.permissionCapabilities?.(ws) : undefined
    const available = value === 'auto' ? caps?.auto === true && (model === undefined || model === caps.model)
      : value === 'bypassPermissions' && local && (caps?.bypass ?? true) && Boolean(await options.upstream.bypassAvailable?.(ws))
    return verifyPermissionSelection(value, confirmed, local, available)
  }
  const rejectPermission = (message: string) => ({ status: 400,
    body: { code: 'permissionModeUnavailable', message, retryable: false } })
  return {
    askReceipts(ws, sid) {
      return [...receipts.values()].filter(r => r.ws === ws && r.sid === sid)
        .map(({ askId, state }) => ({ askId, state }))
    },

    pendingAsks(workspaceId: string, sessionId: string): Array<{ askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }> {
      return [...(pendingAskView.get(`${workspaceId}\u0000${sessionId}`)?.values() ?? [])]
    },
    /** W-0140 卡 1：答案提交（安全 HIGH 修形——域绑定三防：①本域表 miss =
     *  零委派 unknown（settledAsks 全局面/异域 askId 不可达——confused deputy
     *  收口）；②answered tombstone 就地 409（upstream 零触达，payload 零二次
     *  上 wire）；③upstream answerAsk 带 (ws, sid) tuple——sink 复核纵深。
     *  原子性违例 → invalidRequest 400 禁写 wire；allowedKeys 白名单构造在
     *  upstream answer 面）。 */
    async answerSessionAsk(workspaceId: string, sessionId: string, askId: string, payload: unknown): Promise<{ state: 'settled' | 'alreadyAnswered' | 'unknown' }> {
      if (!options.workspaceAuth.isGranted(workspaceId)) return { state: 'unknown' }
      const view = pendingAskView.get(`${workspaceId}\u0000${sessionId}`)
      const entry = view?.get(askId)
      const receipt = receipts.get(askId)
      if (receipt?.ws === workspaceId && receipt.sid === sessionId &&
          (receipt.state === 'submitted' || receipt.state === 'consumed' || receipt.state === 'unconfirmed')) return { state: 'alreadyAnswered' }
      const rec = (typeof payload === 'object' && payload !== null ? payload : {}) as Record<string, unknown>
      if (typeof rec.answers !== 'object' || rec.answers === null || Array.isArray(rec.answers)) throw askInvalid()
      const answers = rec.answers as Record<string, unknown>
      if (Object.values(answers).some(v => typeof v !== 'string')) throw askInvalid() // 非串值（最低 wire 卫生）
      if (entry === undefined) return { state: 'unknown' } // 本域未见过 = 零委派（存在性同形 404）
      // 原子性全验（P40 §8.2 镜像——pending 在场有 questions 参照）：全覆盖 + 零未知键。
      const texts = entry.questions.map(q => (typeof (q as { question?: unknown }).question === 'string' ? (q as { question: string }).question : null))
      if (texts.some(t => t === null)) throw askInvalid()
      const keys = Object.keys(answers)
      if (!texts.every(t => keys.includes(t!))) throw askInvalid() // 缺题（全覆盖）
      if (keys.some(k => !texts.includes(k))) throw askInvalid() // 未知键
      if (rec.annotations !== undefined) {
        if (typeof rec.annotations !== 'object' || rec.annotations === null || Array.isArray(rec.annotations)) throw askInvalid()
        if (Object.values(rec.annotations).some(v => typeof v !== 'object' || v === null || Array.isArray(v))) throw askInvalid()
      }
      const result = options.upstream.answerAsk?.(workspaceId, sessionId, askId, {
        answers: answers as Record<string, string>,
        ...(rec.annotations !== undefined ? { annotations: rec.annotations as Record<string, Record<string, unknown>> } : {}),
      }) ?? 'unknown'
      if (result === 'settled') {
        finishAsk(workspaceId, sessionId, askId, 'submitted')
        return { state: 'settled' }
      }
      return { state: result }
    },
    async saveApprovalRule(ws, session, id, scope) {
      if (!options.workspaceAuth.isGranted(ws)) return { state: 'failed', error: 'scope_denied' }
      const event = pending.get(JSON.stringify([ws, session, id]))
      if (event?.type !== 'approval.requested' || !event.bind.turnId) return { state: 'failed', error: 'expired' }
      const ref = (event.payload as { actionDigest?: { previewRef?: unknown } }).actionDigest?.previewRef
      if (typeof ref !== 'string') return { state: 'failed', error: 'expired' }
      const stage = options.upstream.stageRule?.(ws, session, event.bind.turnId, ref, scope)
      if (!stage) return { state: 'failed', error: 'unavailable' }
      try {
        const result = await options.upstream.handleCommand({
          v: 0, ts: Date.now(), id: randomUUID(), type: 'approval.decide', bind: { ...event.bind, turnId: event.bind.turnId },
          payload: { approvalId: id, decision: 'approved' },
        })
        if (!('type' in result) || result.payload && 'decision' in result.payload && result.payload.decision !== 'approved') {
          stage.undo()
          return { state: 'failed', error: 'expired' }
        }
      } catch {
        stage.undo()
        return { state: 'failed', error: 'unavailable' }
      }
      let timeout: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([stage.result, new Promise(resolve => {
          timeout = setTimeout(() => resolve({ state: 'unknown' }), 8000)
        })])
      } finally { clearTimeout(timeout) }
    },
    approvalPreview,
    /** W43b：计划臂独立只读投影——approval-preview 同守卫链复用（isGranted +
     *  pending 活动 + 回合绑定 + previewRef 解析），取 validated PlanArmView。
     *  正文按需取回专用面（旧 approval-preview 响应零扩大——httpHost 投影分离）；
     *  不可批形视图零材料外泄（planArm.ts 预注 1 地基）。 */
    planArm: (ws: string, session: string, id: string, turn?: string) => approvalPreview(ws, session, id, turn)?.plan,
    probe: () => ({ enabled: true, supportedV: 0 }),
    dispatch: async (command, local = false, requestActor = undefined) => {
      if (typeof command?.type !== 'string' || !(WRITE_COMMAND_TYPES as readonly string[]).includes(command.type)) {
        return {
          status: 400,
          body: { code: 'invalidCommand', message: `unsupported execution command type: ${String(command?.type)}`, retryable: false },
        }
      }
      const pre = bindPrecheck(command)
      if (pre !== null) {
        return { status: pre.code === 'workspaceNotGranted' ? 403 : 400, body: { code: pre.code, message: pre.message, retryable: false } }
      }
      if (command.type === 'queue.remove' && !queue.snapshot(command.bind.workspaceId, command.bind.sessionId)
        .queuedTurnIds.includes(command.payload?.targetTurnId)) {
        return { status: 409, body: { code: 'queueChanged', message: '此消息已离开队列，请查看当前执行状态。', retryable: false } }
      }
      // Only the pending server event can establish what the user could inspect.
      if (command.type === 'approval.decide' && command.payload?.decision === 'approved') {
        const { workspaceId, sessionId } = command.bind
        const event = pending.get(JSON.stringify([workspaceId, sessionId, command.payload.approvalId]))
        if (event?.type === 'approval.requested' && event.bind.turnId === command.bind.turnId) {
          // Runtime v0 emits these fields but declares only approvalId.
          const { actionDigest, toolName } = event.payload as {
            actionDigest?: { path?: unknown; previewRef?: unknown }; toolName?: unknown
          }
          const allowed = typeof actionDigest?.previewRef === 'string'
            ? approvalPreview(workspaceId, sessionId, command.payload.approvalId, command.bind.turnId)?.canApprove === true
            : toolName === 'Read' && typeof actionDigest?.path === 'string' && !!actionDigest.path
          if (!allowed) {
            return { status: 403, body: { code: 'approvalPreviewUnavailable',
              message: '操作信息不完整，无法批准。请拒绝后重新提出请求。', retryable: false } }
          }
        }
      }
      // W-UPLOAD-1 T2：turn.submit 携 attachments → host 组 prompt（§5-8）。
      // 违例 → 400 invalidAttachment 零 upstream 触达；合法 → payload.text
      // 换组后形，attachments 键剥除（wire 协议零新增 §0#8——upstream 收到
      // 纯净 payload）；原 command 对象零变异（调用方复用面安全）。
      // 非 turn.submit 命令 attachments 零语义（仅首发/续回合携件）。
      let permissionMode: PermissionMode = 'default'
      let selectedModel: string | undefined
      let forwarded = command
      let queuePrompt: { text: string; appendix: string } | undefined
      let attachmentFiles: Awaited<ReturnType<typeof captureAttachments>> = []
      let attachmentRoot: string | undefined
      let submitId: string | undefined
      if (command.type === 'turn.submit') {
        const model = (command.payload as { model?: unknown } | undefined)?.model
        if (model !== undefined && !options.upstream.handleSubmit) return rejectModel('invalidModel')
        const denied = await modelRejection(command.bind.workspaceId, model)
        if (denied) return rejectModel(denied)
        selectedModel = typeof model === 'string' ? model : undefined
        const payload = command.payload as { text?: unknown; attachments?: unknown; references?: unknown; submitId?: unknown; permissionMode?: unknown; bypassConfirmed?: unknown; authorizationRevision?: unknown } | undefined
        if (typeof payload?.text === 'string') queuePrompt = { text: payload.text, appendix: '' }
        // W2-T2 宿主授权态唯一依据（接缝显文；安全复审 fail-closed 裁定
        // 2026-12-21）：bypass 提交必经宿主 store 确认态（actor 绑）+
        // authorizationRevision 版本校验（缺/非安全整数 = 400；不符 = 409）
        // ——客户端单一布尔值不能授予持续 Bypass，未接线 = fail-closed 拒
        //（门前置：无 store 不进 capability 探测）。
        if (payload?.permissionMode === 'bypassPermissions') {
          if (!options.permissionState) {
            return rejectPermission('Bypass 宿主授权态未接线（fail-closed）。')
          }
          // W2-T7：请求 actor 同源（端点 credentialActor 域 = 确认域）——
          // 缺省（非浏览器面/单测）回落 options.actorId 组合根域。
          const gateActor = requestActor ?? options.actorId?.() ?? options.upstream.actorId?.()
          if (!gateActor || !options.permissionState.bypassAuthorizedFor(gateActor, command.bind.workspaceId, command.bind.sessionId)) {
            return rejectPermission('Bypass 未在宿主确认或授权已退出（未确认 · 按审批呈现）。')
          }
          const rev = payload.authorizationRevision
          if (typeof rev !== 'number' || !Number.isSafeInteger(rev) || rev < 0) {
            return rejectPermission('Bypass 提交缺有效授权版本（authorizationRevision）。')
          }
          const gateEntry = options.permissionState.get(gateActor, command.bind.workspaceId, command.bind.sessionId)
          if (gateEntry.revision !== rev) {
            return { status: 409, body: { code: 'stalePermissionRevision', message: `authorizationRevision ${rev} ≠ 宿主现值 ${gateEntry.revision}`, retryable: false } }
          }
        }
        const permission = await permissionSelection(command.bind.workspaceId, payload?.permissionMode, payload?.bypassConfirmed, local, selectedModel)
        if (permission.error) return rejectPermission(permission.error)
        permissionMode = permission.mode
        if (payload !== null && typeof payload === 'object' && (payload.attachments !== undefined || payload.references !== undefined)) {
          const wsDir = options.workspaceAuth.workspaceDir(command.bind.workspaceId)
          if (wsDir === undefined) {
            return { status: 403, body: { code: 'workspaceNotGranted', message: `workspace "${command.bind.workspaceId}" is not granted for execution`, retryable: false } }
          }
          const composed = composeAttachmentsPrompt({
            workspaceDir: wsDir,
            text: typeof payload.text === 'string' ? payload.text : '',
            attachments: payload.attachments,
          })
          if (!composed.ok) {
            return { status: 400, body: { code: 'invalidAttachment', message: composed.error, retryable: false } }
          }
          let references = ''
          try {
            if (payload.references !== undefined) references = await referencePrompt(wsDir, payload.references)
          } catch {
            return { status: 400, body: { code: 'invalidReference', message: '引用的工作区文件不可访问', retryable: false } }
          }
          if (options.deliveryStorage && typeof payload.submitId === 'string') {
            attachmentRoot = wsDir
            submitId = payload.submitId
            attachmentFiles = await captureAttachments(wsDir, payload.attachments)
          }
          if (queuePrompt) queuePrompt.appendix = (composed.prompt.slice(queuePrompt.text.length) + references).trimStart()
          const { attachments: _stripped, references: _references, ...rest } = payload
          forwarded = { ...command, payload: { ...rest, text: composed.prompt + references } } as typeof command
        }
      }
      let review: Parameters<NonNullable<ExecutionUpstream['handleSubmit']>>[3]
      if (forwarded.type === 'turn.submit' && forwarded.payload && typeof forwarded.payload === 'object') {
        const { permissionMode: _mode, bypassConfirmed: _confirmed, model: _model, reviewId, ...payload } = forwarded.payload as typeof forwarded.payload
          & { permissionMode?: unknown; bypassConfirmed?: unknown; model?: unknown; reviewId?: unknown }
        const { workspaceId, sessionId } = forwarded.bind
        const { reviews, handleSubmit } = options.upstream
        if (reviewId !== undefined) {
          const dir = options.workspaceAuth.workspaceDir(workspaceId)
          if (!dir || !local || typeof reviewId !== 'string' || !reviews || !handleSubmit ||
              !await options.forkTargetInDomain?.(workspaceId, sessionId)) {
            return { status: 403, body: { code: 'reviewUnavailable', message: '无法在当前工作区提交此评审意见。', retryable: false } }
          }
          try {
            const root = await realpath(dir)
            const entry = await reviews.reserve(root, sessionId, reviewId)
            review = { root, entry }
            const range = entry.first === entry.last ? String(entry.first) : entry.first + '–' + entry.last
            payload.text = [payload.text, '请核对当前版本后处理本条评审意见。',
              entry.path + ' · ' + (entry.side === 'old' ? '修改前' : '修改后') + ' · 第 ' + range + ' 行',
              entry.excerpt.split('\n').map(line => '> ' + line).join('\n'),
              '修订意见：' + entry.note].filter(Boolean).join('\n\n')
          } catch (error) {
            const stale = (error as { code?: string }).code === 'staleReview'
            return { status: 409, body: { code: stale ? 'staleReview' : 'reviewUnavailable',
              message: stale ? '文件版本已改变，请到交付面板重新选行。' : '此评审意见已提交或暂不可用。', retryable: false } }
          }
        }
        forwarded = { ...forwarded, payload }
      }
      const result = forwarded.type === 'turn.submit' && options.upstream.handleSubmit
        ? await options.upstream.handleSubmit(forwarded, permissionMode, selectedModel, review, queuePrompt)
        : await options.upstream.handleCommand(forwarded)
      if ('type' in result && submitId && attachmentRoot) saveAttachments(options.deliveryStorage, attachmentRoot, command.bind.sessionId, submitId, attachmentFiles)
      if ('type' in result) return { status: 200, body: result } // WebExecutionEvent
      if (review) options.upstream.reviews?.finish(review.root, command.bind.sessionId, review.entry, 'ready')
      return { status: errorStatus(result.code), body: result } // WebExecutionError
    },
    // 格 5（④ 新建会话）：host 侧预校验同族（E1 授权对表 + 首发 turn 必携
    // 文本），拒且 upstream 零触达；引擎失败 → 502（上游面，非客户端错形
    // 4xx）——message 透传（诊断面），code=engineSessionCreateFailed。
    createSession: async (workspaceId, text, forkFromSessionId, attachments, live, references, model, mode, bypassConfirmed, local = false, draftKey = undefined, authorizationRevision = undefined, requestActor = undefined, forkAtMessageId = undefined) => {
      if (typeof workspaceId !== 'string' || workspaceId.length === 0 || !options.workspaceAuth.isGranted(workspaceId)) {
        return {
          status: 403,
          body: { code: 'workspaceNotGranted', message: `workspace "${String(workspaceId)}" is not granted for execution`, retryable: false },
        }
      }
      let forkAnchor: string | undefined
      if (forkAtMessageId !== undefined) {
        if (typeof forkFromSessionId !== 'string' || typeof forkAtMessageId !== 'string' ||
            !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(forkAtMessageId)) {
          return { status: 400, body: { code: 'invalidForkAnchor', message: '请选择有效的历史回复。', retryable: false } }
        }
        if (!local || !options.upstream.startSession || !await options.upstream.forkAnchorAvailable?.(workspaceId)) {
          return { status: 409, body: { code: 'forkAnchorUnavailable', message: '当前引擎无法从历史节点派生。', retryable: false } }
        }
        forkAnchor = forkAtMessageId
      }
      // W2-T4 settle 窗目标语义（F4 防走样钉）：无会话首轮 = 宿主草稿引用键
      // 的授权态判定——**已确认 Bypass（bypassAuthorizedFor + 授权版本匹配）
      // = 引擎以 bypass 启动（不落 default）**；仅授权不可核（无草稿引用/
      // 版本不符/未接线）= fail-closed default + 明示分列（会话照开——
      // capability 门归 confirm 时点，此处 store 驱动独占）。单次转移：建会
      // 话成功 = 草稿键消费 + 会话键获授权（取消/派生/新草稿不复用——键结
      // 构天然隔离）。
      let appliedMode: PermissionMode = 'default'
      let permissionNotice: string | undefined
      if (mode === 'bypassPermissions') {
        const actor = requestActor ?? options.actorId?.() ?? (options.upstream as { actorId?: () => string }).actorId?.()
        const key = typeof draftKey === 'string' && draftKey.length > 0 ? draftKey : undefined
        const rev = authorizationRevision
        const authorized = options.permissionState !== undefined && key !== undefined
          && typeof actor === 'string' && actor.length > 0
          && options.permissionState.bypassAuthorizedFor(actor, workspaceId, key)
          && typeof rev === 'number' && Number.isSafeInteger(rev) && rev >= 0
          && options.permissionState.get(actor, workspaceId, key).revision === rev
        if (authorized) {
          appliedMode = 'bypassPermissions'
        } else {
          permissionNotice = 'Bypass 授权不可核（未确认 · 按审批呈现）。'
        }
      } else {
        const permission = await permissionSelection(workspaceId, mode, bypassConfirmed, local, model)
        if (permission.error) return rejectPermission(permission.error)
      // W2-T5 rider（L5 清账）：域判前置——models resolve 失败（503）不遮蔽
      // fork fail-closed（域判 400 恒胜；域内 + models 失败照常 503 = 单向）。
      // W-DLV-1 T1：forkFromSessionId host 预验（在场才验；缺省 undefined
      // 零语义）。v1.2/v1.3 类型钉：签名 unknown（httpHost 拆包裸值透传）
      // ——键在场非 string（number/object/bool/null）禁静默降 undefined
      // （200 假新会话缺口），在此 fail-closed 400。首字符禁 '-' = spawn
      // argv 注入钉——`--resume --evil-flag` 形夹带在入口拒，引擎
      // fail-closed 兜底不替代入口钉（§5-3）。
      if (forkFromSessionId !== undefined) {
        if (
          typeof forkFromSessionId !== 'string'
          || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(forkFromSessionId)
        ) {
          return {
            status: 400,
            body: { code: 'invalidRequest', message: 'forkFromSessionId must be a non-empty string matching /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/ (leading "-" forbidden: spawn argv injection pin)', retryable: false },
          }
        }
        // W-MAINT-1 T3（v1.4）：域判 oracle（workspaceId 入判）。
        const known = options.forkTargetInDomain === undefined
          ? false
          : await options.forkTargetInDomain(workspaceId, forkFromSessionId)
        if (known !== true) {
          return {
            status: 400,
            body: { code: 'invalidRequest', message: `forkFromSessionId "${forkFromSessionId}" not found in workspace-domain transcript store (engine projects-leaf layout probe; foreign/deleted/tombstoned session id fail-closed)`, retryable: false },
          }
        }
      }
      // W-DLV-1 T1 L8 裁定（2026-12-06 实勘）：引擎 `-p --resume <miss>
      // --fork-session` 容忍 miss → 降级全新会话（200 假派生，零继承上下文
      // ——工单前提「引擎检索按 cwd 工程目录键天然设界」实勘为假）。fence 收
      // host 侧：W-MAINT-1 T3（v1.4）起 forkTargetInDomain workspace 域判
      // （组合点 launchCli 从 host 布局探针装配——v1.3 勘正 storageRoot =
      // dirname(scope 'main' storageDir)，leaf 唯一可行 scope 形）。外域 id /
      // 已删（tombstone）会话 / 布局漂移（parity 钉拒）→ 400 零 upstream
      // 触达（零引擎 spawn、零降级会话污染）。oracle 缺省 = fail-closed
      // （禁静默放宽缺省形）。
      // （membership 检查并入上方 forkFrom 预验块。）
        appliedMode = permission.mode
      }
      const denied = await modelRejection(workspaceId, model)
      if (denied) return rejectModel(denied)
      // W-UPLOAD-1 T2：首发回合同组（turn.submit/createSession 共组——否则
      // composer 首附件静默丢）。attachments 组 prompt 先于非空校验（空文本
      // + 附件 = 附件块单独首发，图像首发回合可达；双空仍 invalidPayload）。
      // 违例 → 400 invalidAttachment 零 upstream 触达。
      let effectiveText = text
      if (attachments !== undefined) {
        const wsDir = options.workspaceAuth.workspaceDir(workspaceId)
        const composed = composeAttachmentsPrompt({
          workspaceDir: wsDir ?? '',
          text: typeof text === 'string' ? text : '',
          attachments,
        })
        if (!composed.ok) {
          return { status: 400, body: { code: 'invalidAttachment', message: composed.error, retryable: false } }
        }
        effectiveText = composed.prompt
      }
      if (references !== undefined) {
        try {
          effectiveText += await referencePrompt(options.workspaceAuth.workspaceDir(workspaceId) ?? '', references)
        } catch {
          return { status: 400, body: { code: 'invalidReference', message: '引用的工作区文件不可访问', retryable: false } }
        }
      }
      if (typeof effectiveText !== 'string' || effectiveText.trim().length === 0) {
        return {
          status: 400,
          body: { code: 'invalidPayload', message: 'text must be a non-empty string (session creation carries the first turn)', retryable: false },
        }
      }
      try {
        const root = options.workspaceAuth.workspaceDir(workspaceId)
        const files = root && options.deliveryStorage ? await captureAttachments(root, attachments) : []
        const save = (id: string) => { if (root) saveAttachments(options.deliveryStorage, root, id, 'initial', files) }
        // W2-T4 单次转移：bypass 已核 → 建会话成功 = 会话键获授权（引擎该键
        // 按 bypass 启动）+ 草稿键消费（setMode default——同草稿二次不复用）。
        const transferOn = (sessionId: string): void => {
          if (appliedMode !== 'bypassPermissions' || !options.permissionState) return
          const actor = requestActor ?? options.actorId?.() ?? (options.upstream as { actorId?: () => string }).actorId?.()
          if (actor === undefined) return
          options.permissionState.confirmBypass(actor, workspaceId, sessionId)
          if (typeof draftKey === 'string' && draftKey.length > 0) {
            options.permissionState.setMode(actor, workspaceId, draftKey, 'default')
          }
        }
        const permissionEcho = { requested: mode, applied: appliedMode, ...(permissionNotice !== undefined ? { notice: permissionNotice } : {}) }
        if (live && forkFromSessionId === undefined && options.upstream.startSession) {
          const body = await options.upstream.startSession(workspaceId, effectiveText, model as string | undefined, appliedMode)
          save(body.sessionId)
          transferOn(body.sessionId)
          return { status: 202, body: { ...body, permission: permissionEcho } }
        }
        if (forkFromSessionId !== undefined && options.upstream.startSession) {
          // d1-fix 修形 A（0.1.158 在役复用——F4 裁定 ④）：engine restore.ts
          // 解耦 id 指派/转录播种后，fork + forced id = 预派 id 生效**且**父
          // 转录继承完整（engine 侧行号锚 + R-T01–T07 判据在案）。fork 首轮
          // 走 kernel runTurn 全链（审批/增量/decide 自然接通）；W2 store 面
          // 零动（transferOn 授权转移照旧，源授权零继承红线不变）。
          const body = await options.upstream.startSession(workspaceId, effectiveText, model as string | undefined, appliedMode, forkFromSessionId as string, ...(forkAnchor ? [forkAnchor] as const : []))
          save(body.sessionId)
          transferOn(body.sessionId)
          return { status: forkAnchor ? 202 : 200, body: { ...body, permission: permissionEcho } }
        }
        const { sessionId } = await options.upstream.createSession(
          { workspaceId, text: effectiveText, ...(appliedMode !== 'default' ? { permissionMode: appliedMode } : {}), ...(typeof forkFromSessionId === 'string' ? { forkFromSessionId } : {}), ...(typeof model === 'string' ? { model } : {}) },
        )
        save(sessionId)
        transferOn(sessionId)
        return { status: 200, body: { sessionId, permission: permissionEcho } }
      } catch (error) {
        return {
          status: 502,
          body: { code: 'engineSessionCreateFailed', message: (error as Error).message, retryable: false },
        }
      }
    },
    // W2-T2 宿主确认（R2）：capabilities 校验前置——失败 400 store 零变更
    //（保留原选择显原因不自动发送）；成功 = store 确认态（actor 绑）+ 回执
    // mode/revision/bypassAuthorized 分列（R3 显示态单源）。
    confirmPermissionMode: async (actor, workspaceId, sessionKey, mode, confirmed) => {
      if (!options.workspaceAuth.isGranted(workspaceId)) {
        return { status: 403, body: { code: 'workspaceNotGranted', message: `workspace "${workspaceId}" is not granted for execution`, retryable: false } }
      }
      if (!options.permissionState) {
        return { status: 501, body: { code: 'notImplemented', message: 'permission state store not wired', retryable: false } }
      }
      if (mode === 'bypassPermissions' && confirmed !== true) {
        return { status: 400, body: { code: 'permissionModeUnavailable', message: 'Bypass 须显式确认。', retryable: false } }
      }
      if (mode !== 'default') {
        // W2-T6 授权后重读 + 标过期（F4 W1 集成缝裁）：probe 每调用新鲜
        //（零缓存）；probe 失败 = fail-closed 400（最后已确认态保留在 store，
        // 禁未证实高权限——非 500 抛穿）。
        let caps: Awaited<ReturnType<NonNullable<ExecutionUpstream['permissionCapabilities']>>> | undefined
        try {
          caps = await options.upstream.permissionCapabilities?.(workspaceId)
        } catch {
          caps = undefined
        }
        const available = mode === 'auto'
          ? caps?.auto === true
          : (caps?.bypass ?? true) && await (async () => {
            try { return Boolean(await options.upstream.bypassAvailable?.(workspaceId)) } catch { return false }
          })()
        if (!available) {
          return { status: 400, body: { code: 'permissionModeUnavailable', message: mode === 'auto' ? '当前工作区或模型不支持自动模式。' : '当前 AtlasCode 运行环境不支持 Bypass。', retryable: false } }
        }
      }
      const entry = mode === 'bypassPermissions'
        ? options.permissionState.confirmBypass(actor, workspaceId, sessionKey)
        : options.permissionState.setMode(actor, workspaceId, sessionKey, mode)
      return { status: 200, body: { mode: entry.mode, revision: entry.revision, bypassAuthorized: entry.bypassAuthorized } }
    },
    // W2-T2 模式设定（R4/R6）：expectedRevision 乐观锁——陈旧 = 409
    // stalePermissionRevision（多标签冲突面；宿主 revision = 唯一依据）。
    setPermissionMode: async (actor, workspaceId, sessionKey, mode, expectedRevision) => {
      if (!options.workspaceAuth.isGranted(workspaceId)) {
        return { status: 403, body: { code: 'workspaceNotGranted', message: `workspace "${workspaceId}" is not granted for execution`, retryable: false } }
      }
      if (!options.permissionState) {
        return { status: 501, body: { code: 'notImplemented', message: 'permission state store not wired', retryable: false } }
      }
      try {
        const entry = options.permissionState.setMode(actor, workspaceId, sessionKey, mode, { expectedRevision })
        return { status: 200, body: { mode: entry.mode, revision: entry.revision, bypassAuthorized: entry.bypassAuthorized } }
      } catch (error) {
        if ((error as Error).message.includes('stale')) {
          return { status: 409, body: { code: 'stalePermissionRevision', message: (error as Error).message, retryable: false } }
        }
        return { status: 400, body: { code: 'invalidRequest', message: (error as Error).message, retryable: false } }
      }
    },
    terminalSnapshot: (ws, session) => terminals.get(JSON.stringify([ws, session])),
    activitySnapshot(ws) {
      if (!options.workspaceAuth.isGranted(ws)) return []
      const rows = new Map<string, ProjectSessionActivity>()
      function row(sessionId: string) {
        let entry = rows.get(sessionId)
        if (!entry) rows.set(sessionId, entry = { sessionId, running: false, awaitingDecision: 0, questions: 0 })
        return entry
      }
      for (const sessionId of activeSessions.get(ws) ?? []) {
        row(sessionId).running = !!queue.snapshot(ws, sessionId).runningTurnId
      }
      for (const event of pending.values()) {
        if (event.bind.workspaceId === ws) row(event.bind.sessionId).awaitingDecision++
      }
      const prefix = ws + '\u0000'
      for (const [key, questions] of pendingAskView) {
        if (key.startsWith(prefix) && questions.size) row(key.slice(prefix.length)).questions = questions.size
      }
      return [...rows.values()].sort((a, b) => b.awaitingDecision + b.questions - a.awaitingDecision - a.questions).slice(0, 24)
    },
    pendingSnapshot: (ws, session) => [...pending.values()].filter(e => e.bind.workspaceId === ws && e.bind.sessionId === session),
    queueSnapshot: (workspaceId, sessionId) => queue.snapshot(workspaceId, sessionId),
    queuedDrafts(workspaceId, sessionId) {
      return options.upstream.queuedDrafts?.(workspaceId, sessionId, queue.snapshot(workspaceId, sessionId).queuedTurnIds) ?? []
    },
    editQueuedDraft(body) {
      const { workspaceId, sessionId, turnId, draftId, text, expectedRevision } = (body ?? {}) as Record<string, unknown>
      if (typeof workspaceId !== 'string' || !workspaceId || typeof sessionId !== 'string' || !sessionId ||
          typeof turnId !== 'string' || !turnId || typeof draftId !== 'string' || !draftId || typeof text !== 'string' ||
          typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        return { status: 400, body: { error: 'invalidRequest' } }
      }
      if (!options.workspaceAuth.isGranted(workspaceId)) return { status: 403, body: { error: 'workspaceNotGranted' } }
      const result = options.upstream.editQueuedDraft?.({ workspaceId, sessionId, turnId, draftId, text, expectedRevision })
      if (result && typeof result === 'object') return { status: 200, body: result }
      const status = result === 'invalidText' ? 400 : result === 'readOnly' ? 403 : 409
      const current = result === 'stale' ? options.upstream.queuedDrafts?.(workspaceId, sessionId, [turnId])?.[0] : undefined
      return { status, body: { error: result ?? 'started', current } }
    },
    permissionAuthorization: (actor, workspaceId, sessionKey) => {
      if (!options.permissionState) return undefined
      const entry = options.permissionState.get(actor, workspaceId, sessionKey)
      if (!entry.bypassAuthorized || entry.revision <= 0) return undefined
      return { revision: entry.revision, bypassAuthorized: true }
    },
    approvalEvidence: (workspaceId, filter) => evidence.query(workspaceId, filter),
    approvalDenials: (workspaceId, sessionId) => options.upstream.approvalDenials?.(workspaceId, sessionId ?? '') ?? [],
    autoFailureDiagnostics: (workspaceId, sessionId) => options.upstream.autoFailureDiagnostics?.(workspaceId, sessionId ?? '') ?? [],
    replay: (workspaceId, sessionId, cursor) => options.upstream.replaySince(workspaceId, sessionId, cursor),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose: () => {
      offKernel()
      listeners.clear()
    },
  }
}

/** 供 httpHost 复用的决策集（查询面过滤参数校验用）。 */
export type { ApprovalDecision }
