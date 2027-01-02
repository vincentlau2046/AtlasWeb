import { createToolActivityStore } from './toolActivity'
/**
 * B 附表 §1/§2 —— upstream（ExecutionUpstream 薄适配 + spawnCliTurnRunner
 * 真体，f4 裁定 e429130 用户裁定形 + F2 actorId fail-closed）。
 *
 * **单接触点纪律（B 附表 §1，GREEN 自动执法腿机器判）**：本文件是全仓唯一
 * import `@atlaswork/atlascode/web-session-runtime/execution`（execution
 * 出口 module specifier + 具名符号双判）之处；其余文件只经本件薄适配面。
 *
 * runTurn 真体形（用户裁定 2026-11-21 e429130）：
 *  - spawn 已发布 `atlas -p <text> --resume <sessionId>` 子进程
 *    （cwd = 授权 workspace 目录）；stdout 增量 → deps.emitDelta（kernel
 *    emit 权威，stream-json 结构化协议按行解析 assistant text 块）。
 *  - signal → kill 子进程（引擎真中止）→ 'cancelled'；exit 0 →
 *    'completed'；非 0 → 'failed'。spawn seam 注入供单测。
 *  - B2 审批链路必须经 kernel（禁复用 CLI control-request 审批面）——
 *    W1 接线（0.1.129 呈批书 §2，批复 @af5684e9）：runner 消费
 *    approval_request → deps.requestApproval（kernel 权威）→ 四值决策
 *    映射回写 stdin 决策行（voidedByCancel 零写入）；形 A 纪律 = host
 *    approvals 仅证据落档，decide 经 kernel，零 host 直通旁路。
 *  - actorId() 真源 = host 已认证连接身份注入（**必填 fail-closed**：
 *    缺失/空值构造即硬错，不回落 ambient——F2 裁定，'atlas-local-ambient'
 *    仅 CLI 车道零参默认，web 车道不可见）。
 *
 * 格 5 新会话创建（W-USE-1 ④）：pinned 0.1.146 `webExecutionV0` 命令并型
 * 无 session.create 且 bind.sessionId 全命令必填（协议假定会话先存；0.1.131
 * 时点初判，0.1.143 re-pin 复验 @2026-12-04）——
 * 创建路径 = route 层直调 runner 级新入口（kernel 命令并型零触）：spawn
 * `atlas -p <text>` **无 --resume**（新会话语义），stdout result 行回读
 * `session_id` = 新会话 id（引擎写 transcript 编码目录，host 零 transcript
 * 写红线不变）；创建回合无 kernel 审批链 → approval_request 一律 fail-closed
 * deny 决策行回写（引擎侧零工具放行）；exit 0 + id → resolve，否则拒。
 *
 * 组合根恰一次（§7 AtlasWeb 侧对表腿）：同一 workspaceAuthorizer / 同一
 * composition 注入二次构造 = 硬错（WeakSet 守卫）。
 *
 * 上限执法归上游 kernel（合同 §8），本件零重复执法，仅透传边界错误码。
 * 零副作用 at import。
 */
import { spawn as nodeSpawn, type ChildProcess } from 'node:child_process'
import {
  createExecutionComposition,
  type ExecutionComposition,
  type ExecutionReplay,
  type ExecutionTurnOutcome,
  type ExecutionTurnRunner,
  type WebExecutionCommand,
  type WebExecutionEvent,
  type WebExecutionError,
} from '@atlaswork/atlascode/web-session-runtime/execution'
import type { WorkspaceAuthorizer } from './workspaceAuth'
import { createReapRider, type ReapRider } from './reapRider'
import { resolveSpawnTarget } from './spawnTarget'
import {
  launchFailureError, parseLaunchFailure, probeWorkspaceTrust, taskExecutionLaunchArgs,
  streamJsonTaskExecution, streamJsonTaskExecutionResult, triadMatches,
  type TaskExecutionBinding, type TaskExecutionEventProjection, type TaskExecutionLaunchRecord, type TrustProbeResult,
} from './taskExecution'

/** execution 出口事件/错误并型（合同 §2 事件流唯一形态）。 */
export type ExecutionResult = WebExecutionEvent | WebExecutionError
/** 单接触点纪律（§1）：仓内其余域的类型面一律经本薄适配取（re-export），子路径 specifier 不外溢。 */
export type {
  ExecutionTurnRunner,
  ExecutionReplay,
  WebExecutionCommand,
  WebExecutionEvent,
  WebExecutionError,
} from '@atlaswork/atlascode/web-session-runtime/execution'

/** spawn seam：注入供单测（真体 = node:child_process.spawn）。
 *  W-DLV-1 T3：options.detached 加性（POSIX 独立进程组面——收尸 rider 组杀
 *  前提）；缺省 undefined = 注入方零破坏（真体调用点恒传 true）。 */
export type SpawnSeam = (
  command: string,
  args: readonly string[],
  options: { cwd: string; signal?: AbortSignal; stdio?: ['pipe', 'pipe', 'pipe']; detached?: boolean },
) => Pick<ChildProcess, 'stdout' | 'stderr' | 'stdin' | 'on' | 'kill'> & Partial<Pick<ChildProcess, 'pid'>>

import { relative, resolve } from 'node:path'
import { realpath } from 'node:fs/promises'
import { deliveryPath, withTurnDiff } from './turnDiff'
import { randomUUID } from 'node:crypto'
import { refreshPersonalConfig } from '../personalMode'
import { checkCli, startupIssue } from './cliHealth'
import { readPermissionReceipt, queryPermissionCapabilities, permissionCommand, supportsPermissionRules, type PermissionCapabilities, type PermissionMode } from './permissionMode'
import { readAgentPreview, readApprovalPreview, readRuleOffer, type ApprovalPreview, type RuleScope, type RuleResult } from './approvalPreview'
import { readTaskSnapshot, supportsAskChannel, supportsTaskAndApprovalWire, taskSessionId } from './taskSnapshot'
import { observedModels, queryModels, supportsModelContract } from './modelChoices'
import { queryTurnAgentHistory, bindTurnEvidence, queryTurnEvidenceCapabilities, supportsHistoryNodeFork, readTurnEvidence, saveTurnBinding, type AskEngineReceipt } from './webTurnEvidence'

import { createTurnSteering } from './turnSteering'
import { createReviewStore, readReviewFile, readReviewReceipt, supportsReviewReceipt, type Review } from './reviews'

type ReviewBinding = { root: string; entry: Review }
type QueuedPrompt = { text: string; appendix: string }
type QueueDraft = { turnId: string; draftId: string; text: string; revision: number; editable: boolean }
type QueueEdit = { workspaceId: string; sessionId: string; turnId: string; draftId: string; text: string; expectedRevision: number }

export interface ExecutionUpstream {
  actorId?: () => string
  reviews?: ReturnType<typeof createReviewStore>
  deliveryInstance?: string
  turnEvidence?: (workspaceId: string, sessionId: string) => ReturnType<typeof readTurnEvidence>
  turnSteering?: ReturnType<typeof createTurnSteering>
  toolActivity?: ReturnType<typeof createToolActivityStore>['read']
  stopDirectAgent?: ReturnType<typeof createToolActivityStore>['stop']
  turnAgentHistory?: (workspaceId: string, sessionId: string, userMessageId: string) => ReturnType<typeof queryTurnAgentHistory>
  steerAvailable?: (workspaceId: string) => Promise<boolean>
  forkAnchorAvailable?: (workspaceId: string) => Promise<boolean>
  startSession?(workspaceId: string, text: string, model?: string, mode?: PermissionMode, forkFromSessionId?: string, forkAtMessageId?: string): Promise<{ sessionId: string }>
  taskSnapshot?: (workspace: string, session: string) => ReturnType<typeof readTaskSnapshot>
  queryModels?: (workspaceId: string, ref?: string) => ReturnType<typeof queryModels>
  /** W-0140 卡 1：AC-06 ask 事件订阅（onAskRequest 扇出；退订函数返回）。 */
  onAskClosed?: (callback: (workspace: string, session: string, id: string, state?: AskEngineReceipt) => void) => void
  onAskRequests?: (cb: (workspace: string, session: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }) => void) => () => void
  /** W-0140 卡 1：答案回写委派（askId 全局唯一——ws/sid 域校验在 routes）。 */
  answerAsk?: (workspaceId: string, sessionId: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }) => 'settled' | 'alreadyAnswered' | 'unknown'
  permissionCapabilities?: (workspace: string) => Promise<PermissionCapabilities | undefined>
  bypassAvailable?: (workspace: string) => Promise<boolean>
  handleSubmit?: (command: WebExecutionCommand, mode: PermissionMode, model?: string, review?: ReviewBinding, prompt?: QueuedPrompt) => Promise<ExecutionResult>
  queuedDrafts?: (workspaceId: string, sessionId: string, ids: readonly string[]) => QueueDraft[]
  editQueuedDraft?: (edit: QueueEdit) => QueueDraft | 'started' | 'stale' | 'readOnly' | 'invalidText'
  observedPermission?: (workspace: string, session: string, turn?: string) => string | undefined
  permissionRules?: (workspace: string, ruleId?: string) => Promise<unknown>
  stageRule?: (ws: string, session: string, turn: string, ref: string, scope: RuleScope) =>
    { result: Promise<RuleResult>; undo(): void } | undefined
  pendingPreview?: (workspace: string, session: string, turn: string, ref: string) => ApprovalPreview | undefined
  observedModels?: (workspaceId: string, sessionId: string) => string[]
  /** W4-S1：引擎硬拒绝记录（per [ws, session]；展示面——B 卡独立分列源）。 */
  approvalDenials?: (workspaceId: string, sessionId: string) => Array<{ toolName: string; reason?: string; source?: string; ts: number }>
  /** W45 卡 1 CS2b：Auto 分类器异常读数（per [ws, session]；B-form 分立读面——
   *  与 approvalDenials 零归因混域）。 */
  autoFailureDiagnostics?: (workspaceId: string, sessionId: string) => Array<{ turnId: string; counts: { unparseable: number; timeout: number; service_error: number }; ts: number }>
  checkCli?: () => ReturnType<typeof checkCli>
  /** 合同 §2 六命令一一对应（capability.probe 由 routes 域承载，不经 kernel）。 */
  handleCommand(command: WebExecutionCommand): Promise<ExecutionResult>
  /** 事件流订阅（kernel onEvent 权威透传）。 */
  onEvent(cb: (e: WebExecutionEvent) => void): () => void
  /** §6 恢复原语（kernel replaySince 透传）。 */
  replaySince(workspaceId: string, sessionId: string, cursor?: string): ExecutionReplay
  /** 格 5：新会话创建（首发 turn 携带；route 层直调，不经 kernel 命令并型）。
   *  W-DLV-1 T1：forkFromSessionId 在场 = 派生（spawn `--resume <id>
   *  --fork-session`——引擎语义 restore.ts:131-170：保留新启动 session id，
   *  父转录入上下文，父转录零改写；host 零 transcript 写红线不变）。 */
  createSession(input: { workspaceId: string; text: string; forkFromSessionId?: string; model?: string; permissionMode?: PermissionMode }): Promise<{ sessionId: string }>
  /** W-DLV-1 T3 收尸 rider：活引擎全量组杀（宿主优雅退出钩子消费面——
   *  launchCli shutdown 首步）。C 先验实勘引擎零自收口契约（判定单既记）。 */
  reapAll(): Promise<void>
}

/** 格 5：会话创建器 seam（缺省 = createSpawnCliSessionCreator 真体；单测注入）。
 *  W-DLV-1 T1：forkFromSessionId 透传（派生面）。 */
export type SessionCreator = (input: { workspaceId: string; text: string; forkFromSessionId?: string; model?: string; permissionMode?: PermissionMode }) => Promise<string>

export interface ExecutionUpstreamOptions {
  deliveryStorage?: string
  /** 已认证连接身份真源（§5：actorId 服务端解析）——必填 fail-closed（F2）。 */
  actorId: () => string
  /** 授权工作区目录解析（runTurn cwd 消费面；workspaceAuth.workspaceDir）。 */
  workspaceDir: (workspaceId: string) => string | undefined
  /** spawn seam（单测注入；缺省 = node:child_process.spawn 真体）。 */
  spawn?: SpawnSeam
  /** CLI bin（缺省 'atlas' = 已发布面）。 */
  cliPath?: string
  /** 服务端时钟（测试注入；透传 kernel §5）。 */
  now?: () => number
  /** runTurn 覆盖注入（单测；缺省 = spawnCliTurnRunner 真体）。 */
  runTurn?: ExecutionTurnRunner
  /** queryModels 覆盖注入（单测；缺省 = checkCli + 引擎 models resolve 真体——
   *  单测不依赖宿主全局 atlas 版本窗，ambient CLI 升级不翻单测）。 */
  queryModels?: (workspaceId: string, ref?: string) => ReturnType<typeof queryModels>
  /** W-DLV-1 T3 收尸 rider 注入（组合根持有宿主退出钩子面；缺省内部自建）。 */
  reapRider?: ReapRider
  /** 格 5：会话创建器覆盖注入（单测；缺省 = createSpawnCliSessionCreator 真体）。 */
  sessionCreator?: SessionCreator
  /** W-MAINT-1 T5：PDEATHSIG rider 开关（缺省 'auto'——linux ∧ setpriv 可达
   *  时引擎 spawn setpriv 包装；透传 runTurn/creator 双面）。 */
  pdeathsig?: 'auto' | 'off'
  /** W-0144 CE2 卡 4 前置：任务执行意图读面（组合根闭包注入——launchCli
   *  顶层 Map take 语义；makeRunner 双 runner 同源挂载。缺席 = 零臂零回归）。 */
  taskExecutionFor?: (sessionId: string) => TaskExecutionBinding | undefined
  /** CE2 trust 门前置组合根透传（缺省真体 = probeWorkspaceTrust(cliPath)；
   *  单测注入三态——盒态纪律禁 ambient CLI）。 */
  trustProbe?: (cwd: string) => TrustProbeResult | Promise<TrustProbeResult>
  /** W-0140 卡 1：AC-06 ask 请求转发（runner onAskRequest 透传——组合根扇出订阅面）。 */
  onAskRequest?: (workspace: string, session: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }) => void
}

/** 组合根恰一次守卫：同 authorizer/composition 二次注入 = 硬错。 */
const mountedAuthorizers = new WeakSet<object>()

/**
 * spawnCliTurnRunner 真体工厂（e429130 形）。返回 ExecutionTurnRunner 供
 * createExecutionComposition 注入。
 */
export function createSpawnCliTurnRunner(options: {
  capabilities?: (workspace: string) => Promise<PermissionCapabilities | undefined>
  permissionMode?: (bind: Parameters<ExecutionTurnRunner>[0]['bind']) => PermissionMode
  savePermission?: (workspace: string, session: string, mode?: string, turn?: string) => void
  /** W4-S1：引擎硬拒绝注册面（宿主独立读面源——B 卡 approval_denied 分列）。 */
  saveApprovalDenied?: (workspace: string, session: string, entry: { toolName: string; reason?: string; source?: string }) => void
  /** W45 卡 1 CS2b：permission_denials 记账面读数（B-form——auto_failure_kind
   *  聚合三键；approval_denied 零涉守恒）。 */
  saveAutoFailure?: (workspace: string, session: string, entry: { turnId: string; counts: { unparseable: number; timeout: number; service_error: number } }) => void
  /** W-0140 卡 1：AC-06 ask 请求转发面（载荷透传零改写——routes pending 表投影）。 */
  onAskRequest?: (workspace: string, session: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }) => void
  /** W-0140 卡 1：答案回写入口注册（组合根持 settle 函数——routes answer API 委派）。
   *  settle 带 (workspaceId, sessionId) 域绑定 tuple——sink 复核（安全 HIGH 纵深第二层）。 */
  askAnswerer?: (answer: (workspaceId: string, sessionId: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }) => 'settled' | 'alreadyAnswered' | 'unknown') => void
  /** W-0140 卡 1 修形：共享 ask 桥（组合根注入——runner/creator 双面同表）。 */
  askBridge?: AskChannelBridge
  /** 单测 seam（组合根缺省真体——同 F2 形）。 */
  checkCli?: typeof checkCli
  turnEvidenceCapabilities?: typeof queryTurnEvidenceCapabilities
  evidenceStorage?: { directory: string; instance: string }
  livePreviews?: Map<string, ApprovalPreview>
  ruleSavers?: Map<string, (scope: RuleScope) => { result: Promise<RuleResult>; undo(): void } | undefined>
  enableModelMetadata?: boolean
  saveModels?: (workspace: string, session: string, models: string[]) => void
  modelForTurn?: (bind: Parameters<ExecutionTurnRunner>[0]['bind']) => string | undefined
  reviewForTurn?: (bind: Parameters<ExecutionTurnRunner>[0]['bind']) => ReviewBinding | undefined
  reviewStore?: ReturnType<typeof createReviewStore>
  takeNewSession?: (id: string) => boolean
  /** d1-fix 修形 A：fork 首轮感知（id → 源会话）——spawn 携 `--resume <源>
   *  --fork-session --session-id <预派>`（0.1.157 同 consum honoring 实证
   *  2026-12-21）→ kernel runTurn 全链（审批/增量/decide 自然接通）。 */
  forkForSession?: (id: string) => string | undefined
  forkAnchorForSession?: (id: string) => string | undefined
  turnSteering?: ReturnType<typeof createTurnSteering>
  toolActivities?: ReturnType<typeof createToolActivityStore>
  workspaceDir: (workspaceId: string) => string | undefined
  spawn?: SpawnSeam
  cliPath?: string
  /** W-DLV-1 T3 收尸 rider（缺省内部自建——单测注入观测面）。 */
  reapRider?: ReapRider
  /** W-MAINT-1 T5：PDEATHSIG rider 开关（'auto' 缺省 = linux ∧ setpriv
   *  可达时 setpriv --pdeathsig TERM -- 包装；'off' = 直 spawn 原形）。 */
  pdeathsig?: 'auto' | 'off'
  /** W-0144 CE2 卡 1：task_execution 绑定意图读面（taskExecutionFor 命中 =
   *  本回合为任务绑定回合——argv 注入五旗标 + trust 门前置 + launch 失败
   *  分立；缺席 = 零开销零回归）。先例形 = forkForSession/modelForSession。 */
  taskExecutionFor?: (workspaceId: string, sessionId: string) => TaskExecutionBinding | undefined
  /** CE2 trust 门前置 seam（缺省真体 = probeWorkspaceTrust(cliPath)——单测
   *  注入三态）。仅 taskExecutionFor 命中时调用（普通回合零开销）。 */
  trustProbe?: ExecutionUpstreamOptions['trustProbe']
  /** CE2 launch 登记面（卡 2 三元组核对消费基座）：kernel turnId（`turn-<n>`
   *  计数器形，非 uuid）↔ CE2 executionId/turnId（uuid 八段——案 A argv
   *  fail-closed 形）关联。 */
  onTaskExecutionLaunch?: (record: TaskExecutionLaunchRecord) => void
  /** W-0144 CE2 卡 2：事件投影面（pump 分派——三元组比对 + sequence 游标
   *  去重后投影；rejected 形 = fail-closed 审计投影零部分采信）。 */
  onTaskExecutionEvent?: (record: TaskExecutionLaunchRecord, projection: TaskExecutionEventProjection) => void
}): ExecutionTurnRunner {
  const doSpawn = options.spawn ?? nodeSpawn
  const cliPath = options.cliPath ?? 'atlas'
  const rider = options.reapRider ?? createReapRider()
  // W-MAINT-1 T5：单点解析（spawnTarget.ts——fail-open 判形，缺包/异平台直 spawn）。
  const spawnTarget = resolveSpawnTarget(cliPath, { mode: options.pdeathsig ?? 'auto' })
  // W-0140 卡 1 修形：ask 通道桥（runner/creator 共享——组合根注入同一实例；
  // 缺省自建 = 单面兼容）。askAnswerer 保留为旧 seam（单测注入观测面）——
  // settle 委派 bridge（域绑定三防/白名单/一次性全在 bridge 单点）。
  const bridge = options.askBridge ?? createAskChannelBridge()
  if (options.askAnswerer) {
    options.askAnswerer((workspaceId, sessionId, askId, payload) => bridge.settle(workspaceId, sessionId, askId, payload))
  }
  return async (deps): Promise<ExecutionTurnOutcome> => {
    const dir = options.workspaceDir(deps.bind.workspaceId)
    if (dir === undefined) {
      throw new Error(`workspace "${deps.bind.workspaceId}" not granted (runTurn cwd unresolvable)`)
    }
    const model = options.modelForTurn?.(deps.bind)
    const firstTurn = options.takeNewSession?.(deps.bind.sessionId) === true
    const forkFrom = options.forkForSession?.(deps.bind.sessionId)
    const forkAt = options.forkAnchorForSession?.(deps.bind.sessionId)
    if (forkAt && !await supportsHistoryNodeFork(cliPath, dir)) throw new Error('forkAnchorUnavailable')
    const version = options.enableModelMetadata ? (await (options.checkCli ?? checkCli)(cliPath)).version : undefined
    const metadata = supportsModelContract(version)
    // Since 0.1.181, resumed and forked stream-json turns can replay assistant
    // rows from inherited history. Only the result carries this turn's text.
    // checkCli normalizes prereleases to their numeric compatibility version.
    const numericVersion = version?.match(/^(\d+)\.(\d+)\.(\d+)$/)
    const [, major = 0, minor = 0, patch = 0] = numericVersion?.map(Number) ?? []
    const replaysHistory = major > 0 || minor > 1 || (minor === 1 && patch >= 181)
    const useResultText = replaysHistory && (!firstTurn || forkFrom !== undefined)
    const selectedPermission = options.permissionMode?.(deps.bind) ?? 'default'
    const caps = supportsPermissionRules(version) && options.capabilities ? await options.capabilities(deps.bind.workspaceId) : undefined
    if (selectedPermission === 'auto' && (!caps?.auto || (model && caps.model !== model))) throw new Error('permissionModeUnavailable')
    if (selectedPermission === 'bypassPermissions' && (!supportsTaskAndApprovalWire(version) || (supportsPermissionRules(version) && !caps?.bypass))) {
      throw new Error('permissionModeUnavailable')
    }
    const taskOptIn = supportsTaskAndApprovalWire(version) && taskSessionId.test(deps.bind.sessionId)
      && (firstTurn || (await readTaskSnapshot(cliPath, dir, deps.bind.sessionId)).state === 'ready')
    // W-0144 CE2 卡 1：任务绑定回合判定 + trust 门前置（裁定③——非 trusted
    // 分立显文零 spawn，禁静默失败；probe 仅命中时调用，普通回合零开销）。
    const taskExecution = options.taskExecutionFor?.(deps.bind.workspaceId, deps.bind.sessionId)
    let launchRecord: TaskExecutionLaunchRecord | undefined
    if (taskExecution !== undefined) {
      const trust = await (options.trustProbe ?? ((cwd: string) => probeWorkspaceTrust(cliPath, cwd)))(dir)
      if (trust !== 'trusted') throw new Error('taskExecutionTrustRequired')
    }
    const askChannel = supportsAskChannel(version)
    const evidenceCaps = options.turnEvidenceCapabilities
      ? await options.turnEvidenceCapabilities(cliPath, dir) : undefined
    if (deps.signal.aborted) return 'cancelled'
    // CE2 launch 臂（续）：ids 宿主生成（案 A——kernel turnId = `turn-<n>`
    // 计数器形非 uuid，argv turn_id 独立 randomUUID；kernel 关联经登记面）。
    if (taskExecution !== undefined) {
      const executionId = randomUUID()
      const turnId = randomUUID()
      launchRecord = {
        workspaceId: deps.bind.workspaceId, sessionId: deps.bind.sessionId,
        kernelTurnId: deps.bind.turnId, executionId, turnId,
        taskId: taskExecution.taskId, expectedRevision: taskExecution.expectedRevision,
      }
      options.onTaskExecutionLaunch?.(launchRecord)
    }
    options.savePermission?.(deps.bind.workspaceId, deps.bind.sessionId, undefined, deps.bind.turnId)
    options.saveModels?.(deps.bind.workspaceId, deps.bind.sessionId, [])
    options.toolActivities?.clear(deps.bind)
    const review = options.reviewForTurn?.(deps.bind)
    const evidence = bindTurnEvidence(evidenceCaps && {
      diagnostic: askChannel && evidenceCaps.diagnostic, end: askChannel && evidenceCaps.end,
      consumed: askChannel && evidenceCaps.consumed, record: !!options.evidenceStorage && evidenceCaps.record,
      // Review receipts attribute edits to one versioned review instruction.
      toolActivity: !!options.toolActivities && evidenceCaps.toolActivity === true,
      textDelta: evidenceCaps.textDelta === true,
      // Versioned review runs keep their own edit and approval contract.
      agentPreview: !review && evidenceCaps.agentPreview === true,
      directAgents: !review && !!options.toolActivities && evidenceCaps.directAgents === true,
      steer: !review && !!options.turnSteering && evidenceCaps.steer === true,
    }, caps?.workspaceId, deps.bind.sessionId, launchRecord?.turnId)
    if (evidence?.binding && options.evidenceStorage) {
      saveTurnBinding(options.evidenceStorage.directory, dir, {
        ...evidence.binding, instance: options.evidenceStorage.instance, kernelTurnId: deps.bind.turnId,
      })
    }
    const trackActivity = evidenceCaps?.activityHistory && evidence?.directAgents && evidence.toolActivity &&
      !review && !taskExecution && !forkFrom
    const activityMessageId = trackActivity ? randomUUID() : undefined
    const reviewContract = review && await supportsReviewReceipt(cliPath, dir)
    if (deps.signal.aborted) return 'cancelled'
    if (review && (await realpath(dir) !== review.root || !await options.reviewStore?.versionMatches(review.root, review.entry))) {
      options.reviewStore?.finish(review.root, deps.bind.sessionId, review.entry, 'stale', deps.bind.turnId)
      return 'failed'
    }
    if (deps.signal.aborted) return 'cancelled'
    let reviewReceipt: ReturnType<typeof readReviewReceipt>
    const child = doSpawn(
      spawnTarget.command,
      // W1-a（0.1.129 呈批书 §2，批复 @af5684e9）：追加 --approval-channel=
      // stream-json —— ask 权限决断改走结构化 stdout 事件 + stdin 决策行
      // （C1 wire 形；禁复用 SDK control_request 面）。
      // W-MAINT-1 T5：spawnTarget 前缀（有效形 setpriv --pdeathsig TERM --
      // ——argv[0] 后引.cli 原形，同 pid exec；直形零前缀原形）。
      [
        ...spawnTarget.argsPrefix,
        '-p',
        deps.text,
        ...(forkFrom !== undefined
          ? // d1-fix 修形 A：fork 首轮三元组 + 强制 id（宿主预派 = kernel bind
            // 同源——引擎事件全绑预派 id，审批链/回执/会话重绑零分裂）。
            ['--resume', forkFrom, '--fork-session', '--session-id', deps.bind.sessionId, ...(forkAt ? ['--resume-session-at', forkAt] : [])]
          : [firstTurn ? '--session-id' : '--resume', deps.bind.sessionId]),
        ...(model ? ['--model', model] : []),
        ...(selectedPermission !== 'default' ? ['--permission-mode', selectedPermission] : []),
        ...(metadata ? ['--model-metadata-version', '1'] : []),
        ...(taskOptIn ? ['--task-snapshot-version', '1'] : []),
        '--output-format',
        'stream-json',
        '--verbose',
        '--approval-channel',
        'stream-json',
        // W-0140 卡 1：AC-06 答案通道（版本门降级兼容——0.1.162 起有此 flag，
        // 旧引擎 unknown arg 语法错；supportsAskChannel 同族形 cliHealth）。
        ...(askChannel ? ['--ask-channel', 'stream-json'] : []),
        ...(activityMessageId ? ['--web-user-message-id', activityMessageId, '--turn-activity-history-version', '1'] : []),
        ...(evidence?.args ?? []),
        ...(reviewContract ? ['--web-review-request', JSON.stringify({
          v: 1, review_id: review.entry.id, session_id: deps.bind.sessionId,
          path: review.entry.path, expected_sha256: review.entry.expected,
        })] : []),
        // W-0144 CE2 卡 1：task_execution 五旗标（§1 argv 冻结形——纯函数域
        // 原子发射；同现同缺宿主侧保证 + 同 owner 重入幂等 = schema §2）。
        ...(launchRecord !== undefined
          ? taskExecutionLaunchArgs({
              taskId: launchRecord.taskId,
              expectedRevision: launchRecord.expectedRevision,
              executionId: launchRecord.executionId,
              turnId: launchRecord.turnId,
            })
          : []),
      ],
      // W1-a：stdio 改三 pipe——stdin 'pipe' 供审批决策行回写。r-20261122
      // 悬挂定谳的兼容面（防悬挂）：引擎侧 stdin 启动 probe 有 3s peek 超时
      // 支（dispatch.ts getInputPrompt），零字节 pipe 不闭不悬挂；且决策写入
      // 仅在响应已发出的 approval_request 时发生（C1-d pending-gated 对偶，
      // 无审批回合 stdin 零字节）。
      // W-DLV-1 T3 收尸 rider（A 主形，POSIX-only）：detached → 子得独立
      // 进程组（pgid = pid）——abort/宿主退出面 process.kill(-pid) 组杀达
      // 引擎工具孙全树（C 先验实勘引擎零自收口契约，判定单既记）。signal
      // 面保留（node 内建 abort kill 兜底直子层）。
      { cwd: dir, signal: deps.signal, stdio: ['pipe', 'pipe', 'pipe'], detached: true },
    )
    rider.register(child.pid)
    const work = (evidence?.toolActivity || evidence?.directAgents) && evidence.binding
      ? options.toolActivities?.connect(deps.bind, evidence.binding, evidence.directAgents, (line, failed) => {
        if (!child.stdin) { failed(); return }
        child.stdin.write(line, error => { if (error) failed() })
      }) : undefined
    const steering = evidence?.steer && evidence.binding && child.stdin
      ? options.turnSteering?.connect(deps.bind, evidence.binding, (line, failed) => {
        child.stdin?.write(line, error => { if (error) failed() })
      }) : undefined
    // 子进程先死 + 迟到决策行写 → EPIPE 异步事件（uncaught 风险）；消费丢弃
    // ——kernel 已 settle（终态恰一个），决策行丢失方向 = 引擎收不到即
    // fail-closed deny（C1-e），无害。
    child.stdin?.on('error', () => bridge.clearChild(child, evidence?.reportsAskState ? 'channelError' : undefined))
    // stdout 增量 → emitDelta（stream-json 按行解析 assistant text 块；
    // 非法行跳过——CLI stderr 混流不腐蚀回合记录）；approval_request 行
    // → kernel 审批链（W1-b：decide 经 kernel requestApproval 权威，runner
    // 只做 wire ↔ kernel 双向翻译，零 host 直通旁路）。
    const ruleResults = new Map<string, (result: RuleResult) => void>()
    const handleApprovalRequest = async (req: StreamJsonApprovalRequest): Promise<void> => {
      const target = ['Read', 'Write', 'Edit', 'MultiEdit'].includes(req.toolName) ? req.inputDigest.file_path : undefined
      // 0.1.152 silently slices the original input at 200 UTF-16 units.
      // Check before resolving: shortening the absolute path can hide truncation.
      const path = typeof target === 'string' && target.length < 200
        && !/[\\\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/u.test(target)
        && !target.split('/').some(part => part === '..' || part.trim() !== part)
        ? relative(dir, resolve(dir, target)) : ''
      const modern = supportsTaskAndApprovalWire(version)
      const ref = modern && req.v2?.session === deps.bind.sessionId && options.livePreviews ? randomUUID() : undefined
      const key = ref ? JSON.stringify([deps.bind.workspaceId, deps.bind.sessionId, deps.bind.turnId, ref]) : undefined
      const agent = key && req.v2?.kind === 'agent' && req.toolName === 'Agent' &&
        taskSessionId.test(req.approvalId) && taskSessionId.test(req.v2.operation) && evidence?.agentPreview && evidence.binding
        ? readAgentPreview(req.agentPreview, evidence.binding, req.inputDigest, req.reason)
        : undefined
      const preview = agent?.preview ?? (key && req.v2
        ? readApprovalPreview(req.toolName, req.v2.kind, req.inputDigest, req.v2.purpose, req.reason, req.v2.plan, req.filePreview)
        : undefined)
      const offer = selectedPermission === 'default' && caps?.rules && preview?.canApprove && req.toolName === 'WebSearch'
        ? readRuleOffer(req.v2?.ruleOffer) : undefined
      if (key && preview) {
        if (offer) preview.offer = { preview: offer.preview, scopes: offer.scopes }
        options.livePreviews?.set(key, preview)
      }
      let staged: { scope: RuleScope; done: (value: RuleResult) => void } | undefined
      if (key && offer && req.v2 && options.ruleSavers) {
        options.ruleSavers.set(key, scope => {
          if (staged || !offer.scopes.includes(scope) || deps.signal.aborted) return
          const { promise, resolve } = Promise.withResolvers<RuleResult>()
          staged = { scope, done: resolve }
          return { result: promise, undo: () => { staged = undefined; resolve({ state: 'failed', error: 'cancelled' }) } }
        })
      }
      const clear = () => {
        if (key) {
          options.livePreviews?.delete(key)
          options.ruleSavers?.delete(key)
        }
      }
      const cancel = () => {
        clear()
        staged?.done({ state: 'failed', error: 'cancelled' })
      }
      deps.signal.addEventListener('abort', cancel, { once: true })
      child.on('close', cancel)
      const decision = await deps.requestApproval({
        toolName: req.toolName,
        actionDigest: ref ? { previewRef: ref } : !modern && path.length <= 240 && deliveryPath(path) ? { path } : {},
      }).finally(() => {
        clear()
        deps.signal.removeEventListener('abort', cancel)
      })
      // voidedByCancel（回合取消）不走 wire（C1-e）：零写入——引擎 abort→kill
      // 收口，EOF 即 fail-closed deny。
      if (decision === 'approved' && staged && offer && req.v2 && preview?.canApprove) {
        ruleResults.set(JSON.stringify([req.approvalId, req.v2.operation]), staged.done)
        child.stdin?.write(JSON.stringify({ type: 'approval_decide_and_save', approval_id: req.approvalId,
          operation_id: req.v2.operation, offer_id: offer.id, scope: staged.scope, expected_revision: offer.revision }) + '\n')
        return
      }
      if (staged) staged.done({ state: 'failed', error: decision === 'expired' ? 'expired' : 'cancelled' })
      if (decision === 'voidedByCancel') return
      const decisionLine = JSON.stringify({
        type: 'approval_response',
        approval_id: req.approvalId,
        decision: modern && decision === 'approved' && !preview?.canApprove ? 'denied' : decision,
        ...(decision === 'approved' && agent && req.v2 ? {
          session_id: req.v2.session, operation_id: req.v2.operation, input_sha256: agent.digest,
        } : {}),
      })
      child.stdin?.write(`${decisionLine}\n`)
    }
    let issue: string | undefined
    let permissionFailed = false
    let failedResult = false
    let receivedResult = false
    let streamedText = false
    let diagnostics = ''
    let lineBuf = ''
    // W-0144 CE2 卡 2：事件消费臂状态——sequence 游标（schema §3.1 单调递增
    // 去重；per-call 起 0，跨 runner 重连游标归组合根层——投影带 sequence 供
    // 持久化基座）。
    let teLastSequence = 0
    const teEmit = (projection: TaskExecutionEventProjection): void => {
      if (options.onTaskExecutionEvent && launchRecord !== undefined) {
        options.onTaskExecutionEvent(launchRecord, projection)
      } else if (options.onTaskExecutionEvent && launchRecord === undefined) {
        options.onTaskExecutionEvent({ workspaceId: deps.bind.workspaceId, sessionId: deps.bind.sessionId, kernelTurnId: deps.bind.turnId, executionId: '', turnId: '', taskId: '', expectedRevision: -1 }, projection)
      }
    }
    // TextDecoder decode({stream:true}) 形 = StringDecoder('utf8') 等价
    // （跨 chunk 多字节安全续拼；T0 清账：node:string_decoder 未扩单
    // boundary 违规消解，行为零变换用 Web 标准面）。
    const decoder = new TextDecoder('utf8')
    child.stdout?.on('data', (chunk: Buffer | string) => {
      lineBuf += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
      let idx: number
      while ((idx = lineBuf.indexOf('\n')) >= 0) {
        const line = lineBuf.slice(0, idx)
        lineBuf = lineBuf.slice(idx + 1)
        work?.read(line)
        const textDelta = !receivedResult && !deps.signal.aborted ? evidence?.readTextDelta(line) : undefined
        if (textDelta !== undefined) {
          streamedText = true
          deps.emitDelta(textDelta)
          continue
        }
        if (steering?.handleLine(line)) continue
        const approvalReq = streamJsonApprovalRequest(line)
        if (approvalReq !== null) {
          void handleApprovalRequest(approvalReq)
          continue
        }
        // W-0140 卡 1：AC-06 分派（approval 分派后置——双向反集读序）：
        // ask_user_request → pending 表 + onAskRequest 转发（载荷透传零改写）；
        // 答案回写 = askAnswerer 入口（allowedKeys 白名单构造）。
        if (reviewContract && !reviewReceipt) {
          reviewReceipt = readReviewReceipt(line, review.entry, deps.bind.sessionId)
          if (reviewReceipt) continue
        }
        if (evidence?.readAsk(line, (id, state) =>
          !deps.signal.aborted && bridge.onEngineReceipt(child, id, state))) continue
        const askReq = streamJsonAskRequest(line)
        if (askReq !== null) {
          // 域绑定 tuple 存宿主权威 bind（非引擎行回显 session_id——伪造面归零）；
          // close 后零入表（亡进程 stdin 写假 settled 面收口）。
          if (!childClosed && !deps.signal.aborted) {
            if (evidence?.reportsAskState && askReq.sessionId !== deps.bind.sessionId) continue
            if (!bridge.onEngineAsk({ child, workspaceId: deps.bind.workspaceId, sessionId: deps.bind.sessionId, askReq, awaitsReceipt: evidence?.consumed })) continue
            options.onAskRequest?.(deps.bind.workspaceId, deps.bind.sessionId,
              { askId: askReq.askId, toolName: askReq.toolName, questions: askReq.questions, sessionId: askReq.sessionId })
          }
          continue
        }
        // W4-S1：引擎硬拒绝事件 → 注册面（宿主独立读面源；卡/执行结果分列）。
        const denied = streamJsonApprovalDenied(line)
        if (denied !== null) {
          options.saveApprovalDenied?.(deps.bind.workspaceId, deps.bind.sessionId, denied)
          continue
        }
        // W-0144 CE2 卡 2：task_execution 事件族消费（三元组比对 fail-closed
        // → sequence 游标去重 → 投影；rejected = 审计投影零部分采信）。
        const teView = streamJsonTaskExecution(line)
        if (teView !== null) {
          if (launchRecord === undefined || !triadMatches(launchRecord, { executionId: teView.executionId, turnId: teView.turnId })) {
            teEmit({ kind: 'rejected', reason: launchRecord === undefined ? 'unbound' : 'mismatch' })
          } else if (teView.sequence <= teLastSequence) {
            teEmit({ kind: 'rejected', reason: 'duplicate' })
          } else {
            teLastSequence = teView.sequence
            teEmit({ kind: 'task_execution', ...teView })
          }
          continue
        }
        const terView = streamJsonTaskExecutionResult(line)
        if (terView !== null) {
          if (launchRecord === undefined || !triadMatches(launchRecord, { executionId: terView.executionId, taskId: terView.taskId })) {
            teEmit({ kind: 'rejected', reason: launchRecord === undefined ? 'unbound' : 'mismatch' })
          } else {
            teEmit({ kind: 'task_execution_result', ...terView })
          }
          continue
        }
        if (line.includes('"approval_rule_result"')) {
          try {
            const event = JSON.parse(line)
            if (event.type === 'approval_rule_result' && event.v === 1) {
              const key = JSON.stringify([event.approval_id, event.operation_id])
              const resolve = ruleResults.get(key)
              if (resolve) {
                if (event.status === 'committed' && typeof event.rule_id === 'string' && Number.isSafeInteger(event.revision)) {
                  resolve({ state: 'committed' })
                } else {
                  const error = typeof event.error === 'string' && /^[a-z_]{1,40}$/.test(event.error) ? event.error : 'unknown'
                  resolve({ state: 'failed', error })
                }
                ruleResults.delete(key)
              }
            }
          } catch { /* Malformed acknowledgments do not authorize. */ }
        }
        // result 行 = 引擎回合出口（结算仍以 close/exit code 为权威——
        // e429130 预注册形不变）。此刻起 stdin 零用途：end() 释放管道。
        // 根因定谳（2026-11-27 隔离复现 ctl2）：三 pipe 形下 host 若永持
        // stdin，引擎 stdin 句柄持住其事件循环 → result 发出后引擎不退、
        // close 永不 fire、回合悬挂（r-20261122 悬挂同形第二犯）；end()
        // 后引擎 ~7s 自然退 code=0，stdio 'ignore' 形同。0.1.128 时代
        // stdin='ignore' 无此面。
        if (streamJsonResult(line)) {
          const result = JSON.parse(line)
          if ((useResultText || evidence?.textDelta) && result.session_id !== deps.bind.sessionId) continue
          work?.close()
          steering?.close()
          if (metadata) options.saveModels?.(deps.bind.workspaceId, deps.bind.sessionId, observedModels(result.modelMetadata))
          failedResult = result.is_error === true
          if (!receivedResult && !deps.signal.aborted && (useResultText || evidence?.textDelta) && !streamedText &&
              result.session_id === deps.bind.sessionId &&
              result.subtype === 'success' && !failedResult && typeof result.result === 'string' && result.result.trim()) {
            deps.emitDelta(result.result)
          }
          receivedResult = true
          if (failedResult) issue = startupIssue(line.slice(0, 8192))
          // W45 卡 1 CS2b：permission_denials 记账面 additive auto_failure_kind
          // 读数（B-form——approval_denied 零涉守恒，kind 字段不入硬拒绝载荷）。
          // 三值闭集纯分类计数（零总数——裁 C）；闭集外/无 kind 条目 = 条目级
          // 忽略（additive 容忍——n=a+b+c 恒等入账条目数）；正文零泄露（零
          // reason 透传——CS-04）。
          if (Array.isArray(result.permission_denials)) {
            const counts = { unparseable: 0, timeout: 0, service_error: 0 }
            for (const d of result.permission_denials) {
              if (d && typeof d === 'object') {
                if (d.auto_failure_kind === 'unparseable') { counts.unparseable++; continue }
                if (d.auto_failure_kind === 'timeout') { counts.timeout++; continue }
                if (d.auto_failure_kind === 'service_error') { counts.service_error++; continue }
              }
            }
            if (counts.unparseable + counts.timeout + counts.service_error > 0) {
              options.saveAutoFailure?.(deps.bind.workspaceId, deps.bind.sessionId, { turnId: deps.bind.turnId, counts: { ...counts } })
            }
          }
          bridge.clearChild(child)
          child.stdin?.end()
        }
        const receipt = options.savePermission ? readPermissionReceipt(line) : undefined
        if (receipt && !deps.signal.aborted && receipt.sessionId === deps.bind.sessionId
          && (receipt.version === 1 ? caps?.workspaceId === receipt.workspaceId && receipt.requested === selectedPermission : !caps)) {
          if (receipt.failed) {
            permissionFailed = true
            options.savePermission?.(deps.bind.workspaceId, deps.bind.sessionId, 'failed:' + receipt.failed, deps.bind.turnId)
          } else options.savePermission?.(deps.bind.workspaceId, deps.bind.sessionId, receipt.mode, deps.bind.turnId)
        }
        if (!useResultText && !evidence?.textDelta) {
          const text = streamJsonTextDelta(line)
          if (text !== null) deps.emitDelta(text)
        }
      }
    })
    // stderr 消费腿（终审 Issue 2）：--verbose 引擎 stderr 若只 pipe 不读，
    // node 运行时 >64KiB 产出塞满管道 → 子进程写阻塞 → close 永不 firing
    // → 回合悬挂（stdin 事故同形）。消费丢弃（协议面在 stdout；诊断转发
    // 候后续日志面切片）。
    child.stderr?.on('data', chunk => { diagnostics = (diagnostics + String(chunk)).slice(-8192) })
    // W-0140 卡 1：child 亡清 pending ask 表项（EOF/引擎亡 → answer 落
    // unknown——ask 失败随回合亡，无默认代选禁伪装默认答案）。runner 主体
    // 共通域（非 approval 域——ask 无 approval 行时清理仍须生效）。
    // W-0140 安全审查 MEDIUM 修形伴生守卫：close 后 ask 行零入表（亡进程
    // stdin 写假 settled 面收口）。
    let childClosed = false
    child.on('close', () => {
      childClosed = true
      bridge.clearChild(child)
    })
    // signal → kill（引擎真中止）；runner 返回 'cancelled'（终态以 kernel
    // settleTurn 为准，恰一个）。W-DLV-1 T3：组杀单点并列（TERM→宽限→KILL
    // 达工具孙树；child.kill 直子面保留——fake 子无 pid 形零破坏）。
    const onAbort = (): void => {
      work?.close()
      steering?.close()
      bridge.clearChild(child, evidence?.reportsAskState ? 'cancelled' : undefined)
      child.kill?.()
      if (child.pid !== undefined) void rider.killGroup(child.pid)
    }
    deps.signal.addEventListener('abort', onAbort, { once: true })
    const exitCode = await new Promise<number | null>((resolve) => {
      child.on('close', (code) => resolve(code))
      child.on('error', () => resolve(-1))
    })
    deps.signal.removeEventListener('abort', onAbort)
    work?.close()
    steering?.close()
    bridge.clearChild(child)
    rider.unregister(child.pid)
    if (deps.signal.aborted) return 'cancelled'
    if (review) {
      const current = await readReviewFile(review.root, review.entry.path)
      const verified = reviewReceipt?.after && reviewReceipt.after === current?.hash
      const status = reviewReceipt?.status === 'stale' ? 'stale'
        : reviewReceipt?.status === 'failed' ? 'failed'
        : exitCode !== 0 || failedResult ? 'failed'
        : verified ? reviewReceipt!.status : 'unverified'
      options.reviewStore?.finish(review.root, deps.bind.sessionId, review.entry, status, deps.bind.turnId, current?.hash)
    }
    if (permissionFailed) throw new Error('permissionModeUnavailable')
    // W-0144 CE2 卡 1：launch 失败分立（§2 钉 b——exit 1 + stderr 单行 reason
    // 闭集 = 分立错误形，零误判普通 issue；reason→显文映射正典在域内）。
    if (exitCode !== 0) {
      const launchReason = taskExecution !== undefined ? parseLaunchFailure(diagnostics) : null
      if (launchReason !== null) throw launchFailureError(launchReason, diagnostics)
    }
    if (exitCode !== 0) {
      if (forkAt && /history_node_fork:(?:invalid_options|source_unavailable|node_unavailable|target_exists|target_unavailable)\b/.test(diagnostics)) {
        throw new Error('invalidForkAnchor')
      }
      issue ??= startupIssue(diagnostics)
    }
    if (issue) throw new Error(issue)
    return exitCode === 0 && !failedResult ? 'completed' : 'failed'
  }
}

/**
 * stream-json 单行 → 回合出口判定（type === 'result'）。用途 = stdin 释放
 * 时点（result 后 stdin 零用途；end() 让引擎自然退出——见 pump 内注记）。
 * 结算权威不变（close/exit code），本判定不参与终态决定。
 */
export function streamJsonResult(line: string): boolean {
  const trimmed = line.trim()
  if (trimmed.length === 0) return false
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return false
  }
  if (typeof parsed !== 'object' || parsed === null) return false
  return (parsed as Record<string, unknown>).type === 'result'
}

/** 审批通道 wire 请求形（引擎 C1-c：approval_request 五字段的 runner 消费子集）。 */
export interface StreamJsonApprovalRequest {
  approvalId: string
  toolName: string
  inputDigest: Record<string, unknown>
  /** W4-S1：B 卡触发原因四值（engine 0.1.157 在役 wire；enum 外/缺席 =
   *  undefined → 客户端「未报告」面，禁杜撰）。 */
  reason?: 'ordinary_ask' | 'explicit_ask' | 'safety_check' | 'unknown'
  v2?: { session: string; operation: string; kind: unknown; purpose: unknown; ruleOffer: unknown; plan?: unknown }
  /** W47 T2：CD0 file_preview 臂（engine 0.1.177 在役 wire 顶层 additive 键
   *  ——Write/Edit 形；形校验归 approvalPreview.readFilePreviewArm）。 */
  filePreview?: unknown
  agentPreview?: unknown
}

const APPROVAL_REASONS: ReadonlySet<string> = new Set(['ordinary_ask', 'explicit_ask', 'safety_check', 'unknown'])
const readWireReason = (value: unknown): StreamJsonApprovalRequest['reason'] =>
  typeof value === 'string' && APPROVAL_REASONS.has(value) ? value as StreamJsonApprovalRequest['reason'] : undefined

/**
 * stream-json 单行 → approval_request（非审批请求行则 null）。
 * 形（引擎 C1-c 预注册）：{type:'approval_request', approval_id, tool_name,
 * input_digest, session_id}。防御解析：approval_id 缺失/空 → null（无法回写
 * 决策的请求行不触发 kernel 审批——kernel 权威，fail-closed）。
 */
/** W-0140 卡 1：AC-06 答案通道 wire 请求形（P40 §8.2——runner 消费子集：
 *  questions 全量结构化载荷透传零改写；ask_id 缺失/空 fail-closed null——
 *  无法回写答案的请求行不进 pending 表）。 */
export interface StreamJsonAskRequest {
  askId: string
  toolName: string
  questions: ReadonlyArray<Record<string, unknown>>
  sessionId?: string
}

/** W-0140 卡 1 修形：ask 通道桥（runner/creator 双 spawn 面共享——活体 argv
 *  取证实锤首个 turn 走 creator spawn，单 runner 表 = 创建轮 ask 结构性死）。
 *  pending/settled 表 + 白名单回写 + close 清理；域绑定 tuple 存宿主权威
 *  bind（非引擎行回显——sink 复核伪造面归零）。 */
export interface AskChannelBridge {
  /** 引擎 ask 行入表 + 转发（sessionId = 宿主权威 bind sid；creator 轮回执
   *  前唯一域锚 = 引擎行回显 session_id——与回执 sessionId 同值）。 */
  onEngineAsk(input: { child: ReturnType<SpawnSeam>; workspaceId: string; sessionId: string; askReq: StreamJsonAskRequest; awaitsReceipt?: boolean }): boolean
  onEngineReceipt(child: ReturnType<SpawnSeam>, askId: string, state: AskEngineReceipt): boolean
  /** 答案回写（域绑定三防镜像——settled 一次性/tuple 复核/白名单构造）。 */
  settle(workspaceId: string, sessionId: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }): 'settled' | 'alreadyAnswered' | 'unknown'
  /** child close 清 pending（EOF/引擎亡 → ask 失败随回合亡，无默认代选）。 */
  clearChild(child: ReturnType<SpawnSeam>, state?: AskEngineReceipt): void
}

export function createAskChannelBridge(closed?: (ws: string, sid: string, id: string, state?: AskEngineReceipt) => void): AskChannelBridge {
  const pendingAsks = new Map<string, { child: ReturnType<SpawnSeam>; workspaceId: string; sessionId: string; awaitsReceipt?: boolean }>()
  // settled 墓碑带域 tuple——**权威先于 pending**（安全审查 MEDIUM 修形）：
  // settled 后引擎重发同 ask_id（刷新恢复幂等形）→ onEngineAsk 忽略（不回
  // 表）→ settle 恒走 tomb（同域 409 一次性镜像/异域 unknown 零存在性泄漏，
  // routes 层 tombstone 镜像同形）——resolved 集合一次性无回归窗。
  const settledAsks = new Map<string, { workspaceId: string; sessionId: string }>()
  return {
    onEngineAsk({ child, workspaceId, sessionId, askReq, awaitsReceipt }) {
      const existing = pendingAsks.get(askReq.askId)
      if (existing && (existing.child !== child || existing.workspaceId !== workspaceId || existing.sessionId !== sessionId)) return false
      if (settledAsks.has(askReq.askId) || child.stdin?.destroyed || child.stdin?.writableEnded) return false // settled 权威——重发零入表
      pendingAsks.set(askReq.askId, { child, workspaceId, sessionId, awaitsReceipt })
      return true
    },
    onEngineReceipt(child, askId, state) {
      const pending = pendingAsks.get(askId)
      if (pending?.child !== child || (state === 'consumed' && !settledAsks.has(askId))) return false
      pendingAsks.delete(askId)
      closed?.(pending.workspaceId, pending.sessionId, askId, state)
      return true
    },
    settle(workspaceId, sessionId, askId, payload) {
      const tomb = settledAsks.get(askId)
      if (tomb !== undefined) {
        return tomb.workspaceId === workspaceId && tomb.sessionId === sessionId ? 'alreadyAnswered' : 'unknown'
      }
      const pending = pendingAsks.get(askId)
      if (pending === undefined) return 'unknown'
      // sink 域绑定复核（安全 HIGH 纵深第二层）：tuple 不配 = unknown 零 stdin 写。
      if (pending.workspaceId !== workspaceId || pending.sessionId !== sessionId) return 'unknown'
      // allowedKeys 白名单构造（零审批语义字段/零多余键上 wire）。
      const response: Record<string, unknown> = {
        type: 'ask_user_response',
        ask_id: askId,
        answers: payload.answers,
        ...(pending.sessionId !== undefined ? { session_id: pending.sessionId } : {}),
        ...(payload.annotations !== undefined ? { annotations: payload.annotations } : {}),
      }
      // 0.1.40 gate 腿 a（Codex 腿）：stdin 写失败 ≠ 成功报告——definite
      // failure（writableEnded/destroyed/同步 throw）= 引擎未收 → 禁 settled
      // 假成功，pending 保留（close 清理兜底）；**write() 返回 false =
      // backpressure（数据已入缓冲接受，非失败）→ settled 零重试**（exactly-
      // once：false 重试 = 双写违规，安全审查 R3-MEDIUM 修形）。
      const sink = pending.child.stdin
      if (!sink || sink.writableEnded || sink.destroyed) return 'unknown'
      try {
        sink.write(`${JSON.stringify(response)}\n`)
      } catch {
        return 'unknown'
      }
      if (!pending.awaitsReceipt) pendingAsks.delete(askId)
      settledAsks.set(askId, { workspaceId, sessionId })
      return 'settled'
    },
    clearChild(child, state) {
      for (const [askId, p] of pendingAsks) if (p.child === child) {
        pendingAsks.delete(askId)
        closed?.(p.workspaceId, p.sessionId, askId,
          state ?? (settledAsks.has(askId) ? 'unconfirmed' : undefined))
      }
    },
  }
}

/**
 * stream-json 单行 → ask_user_request（非 ask 行则 null——type 精确分派，
 * 双向反集读面：approval_request/approval_response 行零触碰逐字不变）。
 */
export function streamJsonAskRequest(line: string): StreamJsonAskRequest | null {
  const trimmed = line.trim()
  if (trimmed.length === 0) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const rec = parsed as Record<string, unknown>
  if (rec.type !== 'ask_user_request') return null
  if (typeof rec.ask_id !== 'string' || rec.ask_id.length === 0) return null
  if (!Array.isArray(rec.questions)) return null
  return {
    askId: rec.ask_id,
    toolName: typeof rec.tool_name === 'string' ? rec.tool_name : 'unknown',
    questions: rec.questions.filter((q): q is Record<string, unknown> => typeof q === 'object' && q !== null),
    ...(typeof rec.session_id === 'string' ? { sessionId: rec.session_id } : {}),
  }
}

export function streamJsonApprovalRequest(line: string): StreamJsonApprovalRequest | null {
  const trimmed = line.trim()
  if (trimmed.length === 0) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const rec = parsed as Record<string, unknown>
  if (rec.type !== 'approval_request') return null
  if (typeof rec.approval_id !== 'string' || rec.approval_id.length === 0) return null
  const inputDigest =
    typeof rec.input_digest === 'object' && rec.input_digest !== null && !Array.isArray(rec.input_digest)
      ? (rec.input_digest as Record<string, unknown>)
      : {}
  return {
    approvalId: rec.approval_id,
    toolName: typeof rec.tool_name === 'string' ? rec.tool_name : 'unknown',
    inputDigest,
    reason: readWireReason(rec.reason),
    // W47 T2：CD0 file_preview 臂（wire 顶层 additive 键——plan 同位；
    // 形校验归 approvalPreview 域 readFilePreviewArm，此处原样透传）。
    ...(rec.file_preview !== undefined ? { filePreview: rec.file_preview } : {}),
    ...(rec.agent_preview !== undefined ? { agentPreview: rec.agent_preview } : {}),
    ...(typeof rec.operation_id === 'string' && rec.operation_id.length > 0 && typeof rec.session_id === 'string'
      ? { v2: { session: rec.session_id, operation: rec.operation_id, kind: rec.kind, purpose: rec.purpose, ruleOffer: rec.rule_offer, ...(rec.plan !== undefined ? { plan: rec.plan } : {}) } } : {}),
  }
}

/** W4-S1：引擎硬拒绝事件（system/subtype:approval_denied——B 卡 wire 在役
 *  形 2026-12-21 dist 取证）；tool_name 缺席 → null（展示面无源不立）。 */
export interface StreamJsonApprovalDenied {
  toolName: string
  reason?: 'ordinary_ask' | 'explicit_ask' | 'safety_check' | 'unknown'
  source?: string
}

export function streamJsonApprovalDenied(line: string): StreamJsonApprovalDenied | null {
  const trimmed = line.trim()
  if (trimmed.length === 0) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const rec = parsed as Record<string, unknown>
  if (rec.type !== 'system' || rec.subtype !== 'approval_denied') return null
  if (typeof rec.tool_name !== 'string' || rec.tool_name.length === 0) return null
  return {
    toolName: rec.tool_name,
    reason: readWireReason(rec.reason),
    source: typeof rec.source === 'string' && rec.source.length > 0 && rec.source.length <= 256 ? rec.source : undefined,
  }
}

/**
 * stream-json 单行 → assistant text 增量（无增量则 null）。
 * 形：{type:'assistant', message:{content:[{type:'text',text:'…'}]}}。
 * 结构化协议边界注记（合同 §9）：text 块按块发射；其余类型（tool_use 等）
 * B1 不投影。
 */
export function streamJsonTextDelta(line: string): string | null {
  const trimmed = line.trim()
  if (trimmed.length === 0) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const rec = parsed as Record<string, unknown>
  if (rec.type !== 'assistant') return null
  const message = rec.message as Record<string, unknown> | undefined
  const content = message?.content
  if (!Array.isArray(content)) return null
  const texts: string[] = []
  for (const block of content) {
    if (typeof block === 'object' && block !== null) {
      const b = block as Record<string, unknown>
      if (b.type === 'text' && typeof b.text === 'string' && b.text.length > 0) texts.push(b.text)
    }
  }
  return texts.length > 0 ? texts.join('') : null
}

/**
 * stream-json result 行 → session_id（格 5 新会话回读；非 result 行/缺
 * session_id/空值 → null）。形：{type:'result', session_id:'…', …}。
 * 防御解析与 streamJsonResult 同族：id 非非空字符串不采（fail-closed 零杜撰）。
 */
export function streamJsonSessionId(line: string): string | null {
  const trimmed = line.trim()
  if (trimmed.length === 0) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const rec = parsed as Record<string, unknown>
  if (rec.type !== 'result') return null
  const id = rec.session_id
  return typeof id === 'string' && id.length > 0 ? id : null
}

/**
 * 格 5 会话创建器真体工厂：spawn `atlas -p <text>` **无 --resume**（新会话
 * 语义；forkFromSessionId 在场 = W-DLV-1 派生形，头部插 --resume/--fork-session；
 * 其余旗标与 runTurn 形一致——stream-json + verbose + 审批通道），
 * cwd = 授权 workspace 目录。stdout 泵：approval_request → fail-closed deny
 * 决策行回写（创建回合无 kernel 审批链，零工具放行）；result 行 → stdin
 * end()（防悬挂同形，见 runTurn 注记）+ session_id 捕获。结算权威 = close/
 * exit code：exit 0 且 id 已捕获 → resolve；否则 throw（exit 非 0 / 缺 id
 * 两错误面同前缀 'engine session creation failed'，detail 分述）。
 * host 零 transcript 写红线：transcript 落引擎编码目录，本件只读回读 id。
 */
export function createSpawnCliSessionCreator(options: {
  workspaceDir: (workspaceId: string) => string | undefined
  spawn?: SpawnSeam
  cliPath?: string
  /** W-DLV-1 T3 收尸 rider（缺省内部自建——单测注入观测面）。 */
  reapRider?: ReapRider
  /** W-MAINT-1 T5：PDEATHSIG rider 开关（'auto' 缺省 = linux ∧ setpriv
   *  可达时 setpriv --pdeathsig TERM -- 包装；'off' = 直 spawn 原形）。 */
  pdeathsig?: 'auto' | 'off'
  saveModels?: (workspace: string, session: string, models: string[]) => void
  savePermission?: (workspace: string, session: string, mode: string) => void
  /** W4-S1：引擎硬拒绝注册面（fork 首轮同源）。 */
  saveApprovalDenied?: (workspace: string, session: string, entry: { toolName: string; reason?: string; source?: string }) => void
  /** W45 卡 1 CS2b：permission_denials 记账面读数（fork 首轮同源）。 */
  saveAutoFailure?: (workspace: string, session: string, entry: { turnId: string; counts: { unparseable: number; timeout: number; service_error: number } }) => void
  /** W-0140 卡 1 修形：创建轮 ask 通道（活体 argv 取证实锤——首个 turn 走
   *  creator spawn，零 flag = 创建轮 AskUserQuestion 走审批链 → fail-closed
   *  deny 结构性死）。onAskRequest 转发 + askBridge 共享表（组合根同实例）+
   *  askAnswerer 旧 seam（单测观测）。sid 锚：创建轮回执前唯一可用域锚 =
   *  引擎行回显 session_id（与 result 回执 sessionId 同值——宿主 POST 域
   *  即此 id）。 */
  onAskRequest?: (workspace: string, session: string, entry: { askId: string; toolName: string; questions: ReadonlyArray<Record<string, unknown>>; sessionId?: string }) => void
  askBridge?: AskChannelBridge
  askAnswerer?: (answer: (workspace: string, session: string, askId: string, payload: { answers: Record<string, string>; annotations?: Record<string, Record<string, unknown>> }) => 'settled' | 'alreadyAnswered' | 'unknown') => void
  /** capabilities 查询 seam（缺省真体——单测注入零外呼，同 runner capabilities 形）。 */
  capabilitiesQuery?: typeof queryPermissionCapabilities
  /** checkCli seam（缺省真体——单测注入；creator version 行原为模块真体硬调——
   *  seam 缺席 = 单测 5s execFile 外呼挂/误探全局件，同 runner checkCli 形）。 */
  checkCli?: typeof checkCli
  turnEvidenceCapabilities?: typeof queryTurnEvidenceCapabilities
  evidenceStorage?: { directory: string; instance: string }
}): SessionCreator {
  const doSpawn = options.spawn ?? nodeSpawn
  const cliPath = options.cliPath ?? 'atlas'
  const rider = options.reapRider ?? createReapRider()
  // W-MAINT-1 T5：单点解析（同 runTurn 面）。
  const spawnTarget = resolveSpawnTarget(cliPath, { mode: options.pdeathsig ?? 'auto' })
  // W-0140 卡 1 修形：创建轮 ask 桥（共享表——组合根注入同 runner 实例）。
  const bridge = options.askBridge ?? createAskChannelBridge()
  if (options.askAnswerer) {
    options.askAnswerer((workspaceId, sessionId, askId, payload) => bridge.settle(workspaceId, sessionId, askId, payload))
  }
  let refreshOnRetry = false
  return async (input): Promise<string> => {
    const dir = options.workspaceDir(input.workspaceId)
    if (dir === undefined) {
      throw new Error(`workspace "${input.workspaceId}" not granted (session creation cwd unresolvable)`)
    }
    if (refreshOnRetry) {
      try { refreshPersonalConfig(dir) } catch { throw new Error('atlasConfigRefreshFailed') }
      refreshOnRetry = false
    }
    const version = options.saveModels ? (await (options.checkCli ?? checkCli)(cliPath)).version : undefined
    const metadata = supportsModelContract(version)
    const caps = supportsPermissionRules(version) ? await (options.capabilitiesQuery ?? queryPermissionCapabilities)(cliPath, dir) : undefined
    if (input.permissionMode === 'auto' && !caps?.auto) throw new Error('permissionModeUnavailable')
    if (input.permissionMode === 'bypassPermissions' && (!supportsTaskAndApprovalWire(version) || (supportsPermissionRules(version) && !caps?.bypass))) {
      throw new Error('permissionModeUnavailable')
    }
    // W-0140 安全审查 HIGH 修形：宿主预派 session id（ask 门真时）——创建轮
    // ask 域锚 = 宿主权威值（引擎自报 sid 归零；'pending-session' 共享 fallback
    // = 并发创建轮 confused deputy 收口）。0.1.162+ 引擎 --session-id 预派
    // consum（0.1.158+ W-DLV-1 实证同族）→ result 回执 = 预派（mismatch =
    // fail-closed issue）。ask 行域校验：session_id ≠ 预派 = 伪冒/异派 →
    // 零入表零转发。
    const preassignedSid = supportsAskChannel(version) ? randomUUID() : undefined
    const evidenceCaps = preassignedSid && options.turnEvidenceCapabilities
      ? await options.turnEvidenceCapabilities(cliPath, dir) : undefined
    const evidence = bindTurnEvidence(evidenceCaps && {
      ...evidenceCaps, record: !!options.evidenceStorage && evidenceCaps.record,
    }, caps?.workspaceId, preassignedSid)
    if (evidence?.binding && options.evidenceStorage) {
      saveTurnBinding(options.evidenceStorage.directory, dir, {
        ...evidence.binding, instance: options.evidenceStorage.instance,
      })
    }
    const child = doSpawn(
      spawnTarget.command,
      // 无 --resume：新会话语义（格 5）。--output-format/--verbose/
      // --approval-channel 与 runTurn 形一致（结构化 stdout + 结构化审批面）。
      // W-DLV-1 T1：forkFromSessionId 在场 → 头部插 `--resume <id>
      // --fork-session`（§2 钉 args 序：fork 三元组紧跟 -p text；引擎
      // --fork-session 仅与 --resume/--continue 同 consum（parse.ts:287），
      // 语义 = 保留新 session id + 父转录入上下文 + 父转录零改写）。
      // W-MAINT-1 T5：spawnTarget 前缀（同 runTurn 面——argv[0] 后引 cli 原形）。
      [
        ...spawnTarget.argsPrefix,
        '-p', input.text,
        ...(input.permissionMode && input.permissionMode !== 'default' ? ['--permission-mode', input.permissionMode] : []),
        ...(input.model ? ['--model', input.model] : []),
        ...(metadata ? ['--model-metadata-version', '1'] : []),
        ...(supportsTaskAndApprovalWire(version) ? ['--task-snapshot-version', '1'] : []),
        ...(input.forkFromSessionId !== undefined ? ['--resume', input.forkFromSessionId, '--fork-session'] : []),
        '--output-format', 'stream-json', '--verbose', '--approval-channel', 'stream-json',
        // W-0140 卡 1 修形：创建轮 ask 通道（版本门降级兼容同 runTurn 面——
        // 漏 flag = 创建轮 AskUserQuestion 结构性死，pw 活体 argv 实锤）。
        // 安全审查 HIGH 修形：ask 门真时预派 --session-id（域锚宿主权威）。
        ...(supportsAskChannel(version) ? ['--ask-channel', 'stream-json'] : []),
        ...(preassignedSid !== undefined ? ['--session-id', preassignedSid] : []),
        ...(evidence?.args ?? []),
      ],
      // W-DLV-1 T3：detached 同 runTurn 形（创建回合同属收尸面——宿主退出
      // 钩子经注册表组杀，创建中引擎不漏）。POSIX-only 既设。
      { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], detached: true },
    )
    rider.register(child.pid)
    child.stdin?.on('error', () => bridge.clearChild(child, evidence?.reportsAskState ? 'channelError' : undefined))
    // W-0140 安全审查 MEDIUM 修形伴生守卫：close 后 ask 行零入表（同 runner 形）。
    let childClosed = false
    child.on('close', () => { childClosed = true })
    let sessionId: string | null = null
    let models: string[] = []
    let receipt: ReturnType<typeof readPermissionReceipt>
    let diagnostics = ''
    let issue: string | undefined
    const handleApprovalRequest = (req: StreamJsonApprovalRequest): void => {
      // 创建回合无 kernel 审批链（会话尚不存在，kernel bind.sessionId 无从
      // 绑）→ 一律 fail-closed deny（引擎侧零工具放行；EOF 同向兜底）。
      // W-0140 卡 1 修形注记：AskUserQuestion 已改走 ask 通道（--ask-channel
      // 在场 + ask 分派前置）——本 deny 面只余审批语义工具（Write 族等）。
      const decisionLine = JSON.stringify({
        type: 'approval_response',
        approval_id: req.approvalId,
        decision: 'denied',
      })
      child.stdin?.write(`${decisionLine}\n`)
    }
    let lineBuf = ''
    child.stdout?.on('data', (chunk: Buffer | string) => {
      lineBuf += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      let idx: number
      while ((idx = lineBuf.indexOf('\n')) >= 0) {
        const line = lineBuf.slice(0, idx)
        lineBuf = lineBuf.slice(idx + 1)
        const approvalReq = streamJsonApprovalRequest(line)
        if (approvalReq !== null) {
          handleApprovalRequest(approvalReq)
          continue
        }
        // W-0140 卡 1 修形：创建轮 ask 分派（approval 分派后置同 runTurn 形）。
        // 安全审查 HIGH 修形：域锚 = 宿主预派 sid；引擎行 session_id ≠ 预派
        //（伪冒/异派/旧引擎自派）→ fail-closed 零入表零转发。
        if (evidence?.readAsk(line, (id, state) =>
          !childClosed && bridge.onEngineReceipt(child, id, state))) continue
        const askReq = streamJsonAskRequest(line)
        if (askReq !== null) {
          if (childClosed) continue // close 后零入表（亡进程 stdin 写假 settled 面收口）
          if (preassignedSid !== undefined && askReq.sessionId === preassignedSid) {
            if (!bridge.onEngineAsk({ child, workspaceId: input.workspaceId, sessionId: preassignedSid, askReq, awaitsReceipt: evidence?.consumed })) continue
            options.onAskRequest?.(input.workspaceId, preassignedSid,
              { askId: askReq.askId, toolName: askReq.toolName, questions: askReq.questions, sessionId: askReq.sessionId })
          }
          continue
        }
        // W4-S1：fork 首轮硬拒绝同源注册（auto-deny 语义不动的旁记面——
        // 派生审批流修复卡另行落；本行只保证 denial 展示零漏）。
        const deniedReq = streamJsonApprovalDenied(line)
        if (deniedReq !== null) {
          if (sessionId !== null) options.saveApprovalDenied?.(input.workspaceId, sessionId, deniedReq)
          continue
        }
        receipt = readPermissionReceipt(line) ?? receipt
        const id = streamJsonSessionId(line)
        if (id !== null && sessionId === null) sessionId = id
        // result 行（id 有无皆然）即 stdin 出口：end() 释放管道（引擎 stdin
        // 句柄持住事件循环 → 不退/悬挂——runTurn 侧 2026-11-27 定谳同形）。
        // 终审 S1：end 若只在 id 分支，无 id result 后 stdin 永持 → close
        // 不 fire → no-session_id 拒面不可达、POST 悬挂。first-wins（终审
        // 4）：首个带 id 的 result 行定谳，后到 id 不覆写。
        if (streamJsonResult(line)) {
          const result = JSON.parse(line)
          if (metadata) models = observedModels(result.modelMetadata)
          if (result.is_error === true) issue ??= startupIssue(line.slice(0, 8192))
          bridge.clearChild(child)
          child.stdin?.end()
        }
      }
    })
    child.stderr?.on('data', chunk => { diagnostics = (diagnostics + String(chunk)).slice(-8192) })
    const exitCode = await new Promise<number | null>((resolve) => {
      child.on('close', (code) => resolve(code))
      child.on('error', () => resolve(-1))
    })
    rider.unregister(child.pid)
    bridge.clearChild(child) // W-0140 修形：EOF/引擎亡 → 创建轮 pending ask 清（随回合亡）
    if (exitCode !== 0) issue ??= startupIssue(diagnostics)
    if (issue) {
      refreshOnRetry = true
      throw new Error(issue)
    }
    if (exitCode !== 0) {
      throw new Error(`engine session creation failed: exit ${exitCode ?? 'null'}`)
    }
    if (sessionId === null) {
      throw new Error('engine session creation failed: no session_id in result (exit 0)')
    }
    // W-0140 安全审查 HIGH 修形：预派 honoring 校验（ask 表域 = 预派——回执
    // 异值 = 域锚分裂 → fail-closed 拒面，零跨域错配窗）。
    if (preassignedSid !== undefined && sessionId !== preassignedSid) {
      throw new Error('engine session creation failed: result session_id != preassigned (ask domain anchor split)')
    }
    options.saveModels?.(input.workspaceId, sessionId, models)
    if (receipt?.sessionId === sessionId && !receipt.failed && (receipt.version === 1 ? receipt.workspaceId === caps?.workspaceId && receipt.requested === (input.permissionMode ?? 'default') : !caps)) options.savePermission?.(input.workspaceId, sessionId, receipt.mode)
    return sessionId
  }
}

/**
 * ExecutionUpstream 薄适配构造（单接触点）。actorId 必填 fail-closed
 * （F2）；组合根恰一次（§7）。
 */
export function createExecutionUpstream(options: ExecutionUpstreamOptions): ExecutionUpstream {
  if (typeof options?.actorId !== 'function') {
    throw new Error('actorId provider is required (web lane fail-closed, F2) — ambient fallback is CLI-lane only')
  }
  let probe: string
  try {
    probe = options.actorId()
  } catch (e) {
    throw new Error(`actorId provider must resolve the authenticated connection identity: ${(e as Error).message}`)
  }
  if (typeof probe !== 'string' || probe.length === 0) {
    throw new Error('actorId() must return a non-empty string (web lane fail-closed, F2)')
  }
  if (typeof options?.workspaceDir !== 'function') {
    throw new Error('workspaceDir resolver is required (runTurn cwd = authorized workspace dir)')
  }
  if (mountedAuthorizers.has(options)) {
    throw new Error('execution upstream already mounted for this identity (§7 组合根恰一次)')
  }
  mountedAuthorizers.add(options)

  // W-DLV-1 T3 收尸 rider：组合根显式注入（launchCli 持宿主退出钩子）或内部
  // 自建（abort 面单飞也组杀——runTurn/creator 共享同实例，注册表单一真源）。
  const reapRider = options.reapRider ?? createReapRider()
  const livePreviews = new Map<string, ApprovalPreview>()
  const ruleSavers = new Map<string, (scope: RuleScope) => { result: Promise<RuleResult>; undo(): void } | undefined>()
  const observedPermissions = new Map<string, { mode: string; turn?: string }>()
  const savePermission = (ws: string, session: string, mode?: string, turn?: string) => {
    const key = JSON.stringify([ws, session])
    observedPermissions.delete(key)
    if (mode) observedPermissions.set(key, { mode, turn })
    if (observedPermissions.size > 512) observedPermissions.delete(observedPermissions.keys().next().value!)
  }
  const recentModels = new Map<string, string[]>()
  const saveModels = (ws: string, session: string, models: string[]) => {
    const key = JSON.stringify([ws, session])
    recentModels.delete(key)
    if (models.length) recentModels.set(key, models)
    if (recentModels.size > 512) recentModels.delete(recentModels.keys().next().value!)
  }
  const newSessions = new Set<string>()
  type TurnSelection = {
    mode: PermissionMode
    model?: string
    review?: ReviewBinding
    draft?: QueuedPrompt & { id: string; revision: number; prompt?: string }
  }
  const submitting = new Map<string, TurnSelection>()
  const queuedSelections = new Map<string, TurnSelection>()
  const waiting = new Set<string>()
  const queueDraft = (turnId: string, selection: TurnSelection): QueueDraft | undefined =>
    selection.draft && {
      turnId, draftId: selection.draft.id, text: selection.draft.text, revision: selection.draft.revision,
      editable: !selection.review && selection.mode !== 'bypassPermissions',
    }
  const selectionKey = (bind: { workspaceId: string; sessionId: string }, id?: string) =>
    JSON.stringify([bind.workspaceId, bind.sessionId, id])
  const permissionCapabilities = async (ws: string) => {
    const cwd = options.workspaceDir(ws)
    const cli = options.cliPath ?? 'atlas'
    return cwd && supportsPermissionRules((await checkCli(cli)).version) ? queryPermissionCapabilities(cli, cwd) : undefined
  }
  // W-0140 卡 1 修形：ask 通道桥单例（runner/creator 双 spawn 面共享——
  // 活体 argv 实锤首个 turn 走 creator 面，单 runner 表 = 创建轮 ask 结构性
  // 死）。answerAsk 委派 bridge.settle 单点（域绑定三防/白名单/一次性）。
  let notifyClosed: ((ws: string, sid: string, id: string, state?: AskEngineReceipt) => void) | undefined
  const askBridge = createAskChannelBridge((ws, sid, id, state) => notifyClosed?.(ws, sid, id, state))
  const evidenceStorage = options.deliveryStorage ? { directory: options.deliveryStorage, instance: randomUUID() } : undefined
  const deliveryInstance = evidenceStorage?.instance
  const turnSteering = createTurnSteering()
  const toolActivities = createToolActivityStore()
  const reviews = evidenceStorage && createReviewStore(evidenceStorage.directory, evidenceStorage.instance)
  const makeRunner = (first: boolean) => createSpawnCliTurnRunner({
    takeNewSession: () => first,
    ...(!options.spawn ? { capabilities: permissionCapabilities, turnEvidenceCapabilities: queryTurnEvidenceCapabilities, evidenceStorage, toolActivities } : {}),
    permissionMode: bind => queuedSelections.get(selectionKey(bind, bind.turnId))?.mode ?? 'default',
    modelForTurn: bind => queuedSelections.get(selectionKey(bind, bind.turnId))?.model,
    reviewStore: reviews,
    reviewForTurn: bind => queuedSelections.get(selectionKey(bind, bind.turnId))?.review,
    ...(!options.spawn ? { enableModelMetadata: true, saveModels, livePreviews, ruleSavers, savePermission } : {}),
    saveApprovalDenied: recordApprovalDenied,
    saveAutoFailure: recordAutoFailure,
    // 活读闭包（同 creator 形——firstTurn/resumeTurn 在构造期 prepare 建定，
    // 快照 = routes 订阅 mutate 前的 undefined 键缺席，runner ask 转发死链）。
    onAskRequest: (ws, sid, entry) => options.onAskRequest?.(ws, sid, entry),
    askBridge,
    forkForSession: id => forkTurns.get(id)?.source,
    forkAnchorForSession: id => forkTurns.get(id)?.at,
    turnSteering,
    // W-0144 CE2 卡 4 前置：任务执行意图读面（组合根 take 闭包——两 runner
    // 同源挂载；runner 侧 session 参数对齐）。
    ...(options.taskExecutionFor !== undefined
      ? { taskExecutionFor: (_ws: string, sessionId: string) => options.taskExecutionFor!(sessionId) }
      : {}),
    ...(options.trustProbe !== undefined ? { trustProbe: options.trustProbe } : {}),
    workspaceDir: options.workspaceDir,
    ...(options.spawn !== undefined ? { spawn: options.spawn } : {}),
    ...(options.cliPath !== undefined ? { cliPath: options.cliPath } : {}),
    ...(options.pdeathsig !== undefined ? { pdeathsig: options.pdeathsig } : {}),
    reapRider,
  })
  // d1-fix 修形 A：fork 首轮注册表（预派 id → 源会话）——kernel runTurn
  // 全链载体（spawn 形由 runner forkForSession 消费；turn 终态清理）。
  const forkTurns = new Map<string, { source: string; at?: string }>()
  // W4-S1：引擎硬拒绝注册表（per [ws, session]；帽 64 条——展示面非证据面，
  // 证据七字段零涉）。B 卡 approval_denied 独立分列的宿主读面源。
  const approvalDenials = new Map<string, Array<{ toolName: string; reason?: string; source?: string; ts: number }>>()
  const recordApprovalDenied = (workspaceId: string, sessionId: string, entry: { toolName: string; reason?: string; source?: string }): void => {
    const key = JSON.stringify([workspaceId, sessionId])
    const list = approvalDenials.get(key) ?? []
    list.push({ ...entry, ts: Date.now() })
    if (list.length > 64) list.shift()
    approvalDenials.set(key, list)
  }
  // W45 卡 1 CS2b：Auto 分类器异常读数注册表（per [ws, session]；帽 64——
  // 展示面；与 approvalDenials 分立——B-form 零归因混域）。
  const autoFailures = new Map<string, Array<{ turnId: string; counts: { unparseable: number; timeout: number; service_error: number }; ts: number }>>()
  const recordAutoFailure = (workspaceId: string, sessionId: string, entry: { turnId: string; counts: { unparseable: number; timeout: number; service_error: number } }): void => {
    const key = JSON.stringify([workspaceId, sessionId])
    const list = autoFailures.get(key) ?? []
    list.push({ ...entry, counts: { ...entry.counts }, ts: Date.now() })
    if (list.length > 64) list.shift()
    autoFailures.set(key, list)
  }
  // 格 5：会话创建器（缺省真体；route 层直调入口，不经 kernel 命令并型）。
  // onAskRequest 活读闭包（routes onAskRequests 订阅 mutate options 后生效——
  // 构造时快照 = 订阅前 undefined 键缺席，creator ask 转发死链——pw 表空
  // 分叉信号实锤的最后一环）。
  const sessionCreator = options.sessionCreator ?? createSpawnCliSessionCreator({
    ...(!options.spawn ? { saveModels, savePermission, turnEvidenceCapabilities: queryTurnEvidenceCapabilities, evidenceStorage } : {}),
    saveApprovalDenied: recordApprovalDenied,
    onAskRequest: (ws, sid, entry) => options.onAskRequest?.(ws, sid, entry),
    askBridge,
    workspaceDir: options.workspaceDir,
    ...(options.spawn !== undefined ? { spawn: options.spawn } : {}),
    ...(options.cliPath !== undefined ? { cliPath: options.cliPath } : {}),
    ...(options.pdeathsig !== undefined ? { pdeathsig: options.pdeathsig } : {}),
    reapRider,
  })
  const prepare = (first: boolean) => {
    const runner = options.runTurn ?? makeRunner(first)
    return options.deliveryStorage ? withTurnDiff(runner, options.deliveryStorage, options.workspaceDir, deliveryInstance) : runner
  }
  const firstTurn = prepare(true)
  const resumeTurn = prepare(false)
  const composition: ExecutionComposition = createExecutionComposition({
    // Consume the first-turn marker before asynchronous file capture and submit cleanup.
    async runTurn(deps) {
      const id = deps.bind.sessionId
      const prompt = queuedSelections.get(selectionKey(deps.bind, deps.bind.turnId))?.draft?.prompt
      if (!newSessions.delete(id)) return resumeTurn(prompt === undefined ? deps : { ...deps, text: prompt })
      try { return await firstTurn(deps) } finally { forkTurns.delete(id) }
    },
    actorId: options.actorId,
    ...(options.now !== undefined ? { now: options.now } : {}),
  })
  composition.kernel.onEvent(event => {
    const key = selectionKey(event.bind, event.bind.turnId)
    if (event.type === 'turn.accepted') {
      const submitKey = selectionKey(event.bind, event.payload.submitId)
      const selection = submitting.get(submitKey)
      if (selection) {
        queuedSelections.set(key, selection)
        waiting.add(key)
      }
      submitting.delete(submitKey)
    } else if (event.type === 'turn.started') {
      waiting.delete(key)
    } else if (event.type === 'turn.completed' || event.type === 'turn.failed' || event.type === 'turn.cancelled') {
      const review = queuedSelections.get(key)?.review
      waiting.delete(key)
      queuedSelections.delete(key)
      if (review) reviews?.finish(review.root, event.bind.sessionId, review.entry,
        event.type === 'turn.failed' ? 'failed' : 'unverified', event.bind.turnId)
    }
  })
  async function handleSubmit(command: WebExecutionCommand, mode: PermissionMode, model?: string, review?: ReviewBinding, prompt?: QueuedPrompt) {
    if (command.type !== 'turn.submit') return composition.kernel.handleCommand(command)
    const key = selectionKey(command.bind, command.payload.submitId)
    if (!submitting.has(key)) submitting.set(key, {
      mode, model, review, draft: prompt && { ...prompt, id: randomUUID(), text: review ? '版本化行评审' : prompt.text, revision: 0 },
    })
    try { return await composition.kernel.handleCommand(command) }
    finally { submitting.delete(key) }
  }
  return {
    deliveryInstance,
    reviews,
    async turnEvidence(ws, session) {
      const dir = options.workspaceDir(ws)
      if (dir && evidenceStorage) return readTurnEvidence(options.cliPath ?? 'atlas', dir, evidenceStorage.directory, session, deliveryInstance)
    },
    permissionCapabilities,
    approvalDenials: (workspaceId: string, sessionId: string) => (approvalDenials.get(JSON.stringify([workspaceId, sessionId])) ?? []).map(e => ({ ...e })),
    autoFailureDiagnostics: (workspaceId: string, sessionId: string) => (autoFailures.get(JSON.stringify([workspaceId, sessionId])) ?? []).map(e => ({ turnId: e.turnId, counts: { ...e.counts }, ts: e.ts })),
    bypassAvailable: async ws => {
      if (/^(1|true|yes|on)$/i.test(process.env.ATLAS_RESTRICTED ?? '')) return false
      const version = (await checkCli(options.cliPath)).version
      return supportsPermissionRules(version) ? (await permissionCapabilities(ws))?.bypass === true
        : supportsTaskAndApprovalWire(version)
    },
    handleSubmit,
    queuedDrafts: (workspaceId, sessionId, ids) => ids.flatMap(turnId => {
      const key = selectionKey({ workspaceId, sessionId }, turnId)
      const selection = queuedSelections.get(key)
      const draft = selection && waiting.has(key) && queueDraft(turnId, selection)
      return draft ? [draft] : []
    }),
    editQueuedDraft(edit) {
      const key = selectionKey(edit, edit.turnId)
      const selection = queuedSelections.get(key)
      if (!selection?.draft || selection.draft.id !== edit.draftId || !waiting.has(key)) return 'started'
      const current = queueDraft(edit.turnId, selection)!
      if (!current.editable) return 'readOnly'
      if (current.revision !== edit.expectedRevision) return 'stale'
      const prompt = [edit.text, selection.draft.appendix].filter(Boolean).join('\n\n')
      if (!prompt.trim() || Buffer.byteLength(prompt, 'utf8') > 2 * 1024 * 1024) return 'invalidText'
      selection.draft = { ...selection.draft, text: edit.text, prompt, revision: current.revision + 1 }
      return queueDraft(edit.turnId, selection)!
    },
    turnSteering,
    toolActivity: toolActivities.read,
    stopDirectAgent: toolActivities.stop,
    async turnAgentHistory(workspaceId, sessionId, userMessageId) {
      const cwd = options.workspaceDir(workspaceId)
      const caps = cwd ? await permissionCapabilities(workspaceId) : undefined
      if (cwd && caps) return queryTurnAgentHistory(options.cliPath ?? 'atlas', cwd, caps.workspaceId, sessionId, userMessageId)
    },
    async steerAvailable(workspaceId) {
      const cwd = options.workspaceDir(workspaceId)
      return !!cwd && (await queryTurnEvidenceCapabilities(options.cliPath ?? 'atlas', cwd))?.steer === true
    },
    async forkAnchorAvailable(workspaceId) {
      const cwd = options.workspaceDir(workspaceId)
      return !!cwd && await supportsHistoryNodeFork(options.cliPath ?? 'atlas', cwd)
    },
    startSession: async (workspaceId, text, model, mode = 'default', forkFromSessionId?, forkAtMessageId?) => {
      const dir = options.workspaceDir(workspaceId)
      if (!dir) throw new Error('workspaceNotGranted')
      refreshPersonalConfig(dir)
      const sessionId = randomUUID()
      newSessions.add(sessionId)
      // d1-fix 修形 A：fork 首轮 = kernel turn（审批卡接通；auto-deny 占位淘汰）
      if (forkFromSessionId !== undefined) forkTurns.set(sessionId, { source: forkFromSessionId, at: forkAtMessageId })
      try {
        const result = await handleSubmit({ v: 0, ts: Date.now(), id: randomUUID(), type: 'turn.submit', bind: { workspaceId, sessionId }, payload: { text, submitId: randomUUID() } }, mode, model)
        if (!('type' in result)) throw new Error(result.message)
        // 成功路径 forkTurns 零删（kernel 受理即返——runner 于 checkCli await
        // 窗后读条目；dispatcher finally 拥有清理）。startSession 侧删 = 竞态
        // （L1 实证：fork 三元组消失 → 派生丢继承）。
        return { sessionId }
      } catch (error) {
        // 失败路径（turn 未跑/派发拒）：条目自清（dispatcher finally 不达）。
        if (forkFromSessionId !== undefined) forkTurns.delete(sessionId)
        throw error
      } finally { newSessions.delete(sessionId) }
    },
    observedPermission: (ws, session, turn) => {
      const receipt = observedPermissions.get(JSON.stringify([ws, session]))
      return receipt && (!turn || receipt.turn === turn) ? receipt.mode : undefined
    },
    stageRule: (ws, session, turn, ref, scope) => ruleSavers.get(JSON.stringify([ws, session, turn, ref]))?.(scope),
    permissionRules: async (ws, ruleId) => {
      const cwd = options.workspaceDir(ws)
      if (!cwd) return { v: 1, error: 'scope_denied' }
      const cli = options.cliPath ?? 'atlas'
      if (!(await permissionCapabilities(ws))?.rules) return { v: 1, error: 'unavailable' }
      const raw = await permissionCommand(cli, cwd, ['rules', 'list']) as { v?: unknown; revision?: unknown; rules?: unknown } | undefined
      if (raw?.v !== 1 || !Number.isSafeInteger(raw.revision) || !Array.isArray(raw.rules)) return { v: 1, error: 'unavailable' }
      const rules = raw.rules.flatMap(rule => {
        if (typeof rule?.rule_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(rule.rule_id)
          || typeof rule.display_name !== 'string' || rule.display_name.length > 256
          || !['session', 'workspace'].includes(rule.scope)) return []
        return [{ id: rule.rule_id, name: rule.display_name, scope: rule.scope }]
      })
      if (ruleId === undefined) return { v: 1, rules, revision: raw.revision }
      if (!rules.some(rule => rule.id === ruleId)) return { v: 1, error: 'not_found' }
      const result = await permissionCommand(cli, cwd, ['rules', 'revoke', '--rule-id', ruleId]) as { v?: number; revoked?: boolean; error?: string } | undefined
      return result?.v === 1 && result.revoked === true ? { v: 1, revoked: true }
        : { v: 1, error: result?.error === 'stale' ? 'stale' : 'unavailable' }
    },
    pendingPreview: (ws, session, turn, ref) => livePreviews.get(JSON.stringify([ws, session, turn, ref])),
    taskSnapshot: async (ws, session) => {
      const dir = options.workspaceDir(ws)
      return dir ? readTaskSnapshot(options.cliPath ?? 'atlas', dir, session) : { state: 'unavailable' }
    },
    observedModels: (ws, session) => recentModels.get(JSON.stringify([ws, session])) ?? [],
    queryModels: options.queryModels ?? (async (ws, ref) => {
      const dir = options.workspaceDir(ws)
      if (!dir) return { state: 'failed' }
      try { refreshPersonalConfig(dir) } catch { return { state: 'failed' } }
      return queryModels(options.cliPath ?? 'atlas', dir, ref)
    }),
    checkCli: () => checkCli(options.cliPath),
    // W-0140 卡 1：AC-06 ask 事件订阅面（onAskRequest 扇出）+ 答案回写委派
    // （askId 全局 uuid 唯一——ws/sid 域校验在 routes pending 表；runner
    // askAnswerer 注册的 settle 函数由组合根闭包持有）。
    onAskClosed: cb => { notifyClosed = cb },
    onAskRequests: cb => {
      const prev = options.onAskRequest
      options.onAskRequest = prev === undefined
        ? cb
        : (ws, sid, entry) => { prev(ws, sid, entry); cb(ws, sid, entry) }
      return () => { options.onAskRequest = prev }
    },
    answerAsk: (workspaceId, sessionId, askId, payload) => askBridge.settle(workspaceId, sessionId, askId, payload),
    handleCommand: (command) => composition.kernel.handleCommand(command),
    onEvent: (cb) => composition.kernel.onEvent(cb),
    replaySince: (ws, sess, cursor) => composition.kernel.replaySince(ws, sess, cursor),
    createSession: async (input) => ({ sessionId: await sessionCreator(input) }),
    reapAll: () => reapRider.reapAll(),
  }
}
