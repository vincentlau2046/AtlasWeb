import { permissionReason, permissionLabels, usePermissionMode, type PermissionSelection } from './execution/permissionMode'
import { launchFailedFace } from './execution/taskExecutionFace'
import { ModeSlot, modeDraftKey, type ModeSlotProps } from './views/ModeSlot.tsx'
import { FilePreviewDialog } from './views/WorkspaceFiles'
import { AtlasWorkMark } from './views/brandMark.tsx'
// T6-A Task 8: web-code entry 模块面——loader entry（apply 插件形）+ 接线。
// 职责：① 连接引导（config.connection → AtlasConnection）；② 根 runtime 供给
// （provideRoot hooks.sessions = SessionTitleState 源——web-layout 的
// useSessions 标准 prop 契约，Task 7 session-face 冻结形）；③ 槽位注册
// （sidebar 单槽 = NavigationColumn；main keyed 'conversation' =
// ConversationView）；④ 会话服务暴露（ctx.reflect.provide('conversation')）。
// 只读红线（T6-A）：默认零写路径。B 附表 §3 B2 开启门控例外：config.execution
// 注入时挂 ExecutionController + Composer（排队区/待批卡/输入面），probe=off
// 或未注入 → 执行面零渲染（纯只读回归腿保持）。
// W-UI-V G-B：web-code-* 视图类样式表（dsh token 词汇）——此前 0 样式命中。
import { createPortal } from 'react-dom'
import { createSnapshotStore } from '@atlasweb/web-store'
import { QueueList } from './views/QueueList.tsx'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import './views/views.css'
import type { ThemeSettingsLike } from './settings/settingsPanel.tsx'
import type { ObservableSnapshot } from '@atlasweb/web-store'
import type { SlotScopeAdapter } from '@atlasweb/web-slots'
import type { FileDragActions, FileDragSource, PreparedFileDrag } from '@atlasweb/web-primitives'
import { MarkdownDelegateProvider } from '@atlasweb/web-primitives'
import { connect, type AtlasConnection, type AtlasConnectionConfig } from '@atlasweb/web-connection'
import { WebCodeController,
  type OpenTarget, type SearchModel, type SessionListModel,
  type SessionTitleState, type SidebarModel, type TargetMessageState, type SessionModelRef, type PendingAskEntry,
  type ProjectTasksPayload } from './controller.ts'
import type { ConversationModel } from './projection.ts'
import { createSessionScopeAdapter } from './sessionScope.ts'
import { readAnchor } from './readingAnchor.ts'
import { displayStream, ExecutionController,
  type ExecutionStatusModel, type ExecutionTransport, type PlanArmView } from './execution/executionController.ts'
import { NavigationColumnView } from './views/NavigationColumnView.tsx'
import { SidebarColumnView } from './views/SidebarColumnView.tsx'
import { ConversationView } from './views/ConversationView.tsx'
import { LiveToolTrail, useConversationActivity } from './views/ConversationToolTrail'
import { Composer, type AttachmentUploader, type TaskDraft, approvalLabels } from './views/Composer.tsx'
import { ComposerModel, useModelCatalog } from './views/ComposerModel'
import { StatusStrip } from './views/StatusStrip.tsx'
import { TaskListPanel } from './views/TaskListPanel'
import type { LineReview } from './views/LineReviews'
import { TurnReceipt } from './views/TurnReceipt'
import { DeliverablesCard, type Delivery } from './views/DeliverablesCard.tsx'
import { ProjectMenu } from './views/ProjectMenu'
import { WorkspaceListPanel } from './views/WorkspaceListPanel.tsx'
import { NewSessionPanel } from './views/NewSessionPanel.tsx'
import { SettingsPanel, SettingsTrigger } from './settings/settingsPanel.tsx'

export { WebCodeController } from './controller.ts'
export type {
  NavSection, OpenTarget, SessionListModel, SessionRowVM, SearchModel, SearchResultVM,
  SessionTitleEntry, SessionTitleState, SidebarModel, TargetMessageState,
} from './controller.ts'
export { ExecutionController, createHttpExecutionTransport } from './execution/executionController.ts'
export type {
  ExecutionBinding, ExecutionDecision, ExecutionPhase, ExecutionQueueVM,
  ExecutionStatusModel, ExecutionTransport, PendingApprovalVM, SettledApprovalVM,
  SettledDecision,
} from './execution/executionController.ts'
export { applyFollowEvent, emptyConversation, modelFromProjection } from './projection.ts'
export type { ActivityBlockVM, AnnotationVM, BlockVM, ConversationModel, MessageVM, TextBlockVM } from './projection.ts'
export { computeVisibleRange, REPLAY_OVERSCAN, REPLAY_WINDOW_SIZE } from './windowing.ts'
export type { WindowRange } from './windowing.ts'
export { NavigationColumnView } from './views/NavigationColumnView.tsx'
export { ConversationView } from './views/ConversationView.tsx'
export { Composer } from './views/Composer.tsx'
export { QueueList } from './views/QueueList.tsx'
export { ApprovalCard } from './views/ApprovalCard.tsx'
export { StatusStrip } from './views/StatusStrip.tsx'
export { DeliverablesCard } from './views/DeliverablesCard.tsx'
export { WorkspaceListPanel } from './views/WorkspaceListPanel.tsx'
export { NewSessionPanel } from './views/NewSessionPanel.tsx'
export { SettingsPanel } from './settings/settingsPanel.tsx'
export type { ThemeSettingsLike } from './settings/settingsPanel.tsx'
export { LaunchRecoveryScreen } from './recovery.tsx'
export type { LaunchRecoveryScreenProps } from './recovery.tsx'

/** Entry configuration (cordis plugin config channel; Task 9 wires the real values). */
export interface WebCodeConfig {
  connection: AtlasConnectionConfig
  /** Test/storage injection seam forwarded to the connection. */
  fetch?: typeof fetch
  /** Product mode id (web-mode registry); defaults to Code. */
  modeId?: string
  /** A3 URL ?session=<id>（当前选择提示；读取不等于授权——凭据面独立裁决）。 */
  /** W1/243 意图预选豁免信号（main.tsx 传）：mount URL 带 token = redeem 深链
   *  → session 意图立即消费（不暂存）。 */
  initialSessionImmediate?: boolean
  initialSessionId?: string
  initialMessageId?: string
  side?: string
  /** A3 阅读锚持久化面（浏览器 = sessionStorage；缺省/null = 不读写）。 */
  anchorStorage?: Storage | null
  /**
   * B2 执行通道（可选；缺省 = 纯只读，执行面零渲染）。transport 注入 +
   * binding 闭包 = 组合根 workspace 意图（`{ workspaceId } | null`——workspace
   * 发现面在组合根解决，workspaceAuth 无 list 面本包不猜；会话维由本包以
   * 当前选中会话组装成完整 ExecutionBinding，attach 时点读快照）。
   */
  execution?: {
    transport: ExecutionTransport
    binding(): { workspaceId: string } | null
    /** W43e：计划臂按需取回（connection.fetchPlanArm 注入——单源 connection）。 */
    fetchPlanArm?: (workspaceId: string, sessionId: string, approvalId: string) => Promise<{ status: 'ready' | 'unavailable'; view?: PlanArmView; approvalChannel?: { kind: string } }>
    /**
     * B3 收尾波工单增量①：workspace 发现列表（已授权集，组合根经
     * GET /execution/workspaces 预取；launch 期冻结）。在场 → 列表选择面
     * 挂载 + 选中项优先于 binding()（深链 hint 回退）；缺席 → 零列表钩子
     * （行为回到纯 hint 形）。选择 ≠ 授权：服务端逐命令对表不变（E1）。
     */
    projectId?: string
    workspaces?: Array<{ workspaceId: string }>
  }
  /**
   * B3 设置注入（F9 无空壳开关）：受支持设置面由组合根供给（现唯一族 =
   * 主题 ThemeSettingsStore）；缺席 → 面板零渲染 fail-closed。
   */
  settings?: {
    themeHost: ThemeSettingsLike | null
    version?: string
    mode?: ModeSlotProps
  }
}

/** The controller service face registered as ctx 'conversation'. */
export interface ConversationService {
  sessionList: ObservableSnapshot<SessionListModel>
  searchState: ObservableSnapshot<SearchModel>
  conversation: ObservableSnapshot<ConversationModel>
  titleState: ObservableSnapshot<SessionTitleState>
  refreshSessions(): Promise<void>
  search(query: string): Promise<void>
  openSession(sessionId: string): Promise<void>
  openTarget(target: OpenTarget): Promise<void>
  /** A4 手动重试（connectionLost 后经 openSession 同一机制重开当前会话）。 */
  retry(): Promise<void>
  /** W-SIDE-1 T4：pin/group 动作面（T1-T2 路由族——connection 派发 + 刷新收敛）。 */
  setPinned(sessionId: string, pinned: boolean): Promise<void>
  createGroup(title: string): Promise<{ groupId: string }>
  renameGroup(groupId: string, title: string): Promise<void>
  deleteGroup(groupId: string): Promise<void>
  setSessionGroup(sessionId: string, groupId: string | null): Promise<void>
  dispose(): Promise<void>
}

/**
 * W-DLV-1 T2：fileDrag URL 透传桩（工单 §2 v1.1 建议 4 钉形）。v0 域内
 * 零上传传输面——prepare 即备即返：url 源透传原始 URL（text/uri-list +
 * text/plain 双 flavor），blob 源（web-code 域内不产出，LoadedMarkdownImage
 * 恒 url 源）降级文件名文本。noop stub 会 preventDefault 吞原生拖拽 =
 * 回归禁形，故 start 返 true 放行浏览器拖拽。
 */
const urlPassthroughFileDrag: FileDragActions = {
  prepare: async (source: FileDragSource): Promise<PreparedFileDrag> => {
    const url = source.kind === 'url' ? source.url : source.name ?? ''
    return {
      start(transfer: DataTransfer): boolean {
        transfer.setData('text/uri-list', url)
        transfer.setData('text/plain', url)
        return true
      },
      release(): void {},
    }
  },
  reportFailure(): void {},
}

/** W-FILE-1 T1：图片族 ext = 服务端 EXT_CONTENT_TYPES 图片 8 键（§5-5 no-op 面）。 */

/** Slot-injected standard hooks for the sidebar component. */
interface NavStandardProps {
  useSessionList: <S>(sel: (snapshot: SessionListModel) => S) => S
  useSearch: <S>(sel: (snapshot: SearchModel) => S) => S
  useSelectedSession: <S>(sel: (snapshot: string | null) => S) => S
  /** W-SIDE-1 T3：侧栏 pin/group 状态（sections 派生源；refreshSessions 并行拉）。 */
  useSidebar: <S>(sel: (snapshot: SidebarModel) => S) => S

}

/** Slot-injected standard hooks for the conversation component. */
interface ConversationStandardProps {
  useSessionList: NavStandardProps['useSessionList']
  useConversation: <S>(sel: (snapshot: ConversationModel) => S) => S
  useTargetMessage: <S>(sel: (snapshot: TargetMessageState | null) => S) => S
  /** W-0139 卡 2：G2 会话持久态只读投影（session.model 历史事实）。 */
  useSessionModel: <S>(sel: (snapshot: SessionModelRef | null) => S) => S
  /** W-0140 卡 1：AC-06 pending ask 投影（当前会话域）。 */
  useAsks: <S>(sel: (snapshot: PendingAskEntry[]) => S) => S
  /** W-0141 卡 1：项目列（CLI/TUI 共列）轮询投影（工作区作用域）。 */
  useProjectTasks: <S>(sel: (snapshot: ProjectTasksPayload) => S) => S
  /** W-0144 CE2 卡 3：执行记录轮询投影（工作区作用域——projectTasks 同族形）。 */
  useTaskExecutions: <S>(sel: (snapshot: { state: string; records?: Array<Record<string, unknown>> }) => S) => S
  /** B2：执行面状态（config.execution 注入时才有）。 */
  useExecution?: <S>(sel: (snapshot: ExecutionStatusModel) => S) => S
  /** B3 增量①：workspace 列表选择（config.execution.workspaces 在场时才有）。 */
  useWorkspaceSelection?: <S>(sel: (snapshot: string | null) => S) => S
}

/** Minimal context face the entry needs (stub-friendly structural form). */
export interface WebCodeContext {
  slots: {
    provideRoot(contribution: { hooks: Record<string, unknown> }): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
    /** session scope 适配器安装（运行时 SlotRegistry 实有；stub 可缺省）。 */
    installScope?(scope: 'session', adapter: SlotScopeAdapter): void
  }
  /** 生命周期挂载（cordis ctx 实有；stub 可缺省）。 */
  effect?(fn: () => (() => void) | void): () => void
  reflect: { provide(name: string, service: unknown): unknown }
}

/**
 * Entry plugin body: bootstrap the connection, bind the controller, supply
 * the root sessions hook, and register the two views.
 * @param ctx - client root context (entry context).
 * @param config - connection + mode configuration.
 */
export async function apply(ctx: WebCodeContext, config: WebCodeConfig): Promise<void> {
  const fetchImpl = config.fetch ?? config.connection.fetch
  let connection: AtlasConnection
  try {
    connection = await connect({ ...config.connection, fetch: fetchImpl })
  } catch (error) {
    if (config.connection.launchToken === undefined) throw error
    // 重入/reload 形：单次 launch token 已消费（redeem 非 2xx）→ ambient
    // cookie 面续命（浏览器 cookie jar 已持有会话，headers() 零 Bearer；
    // web-host readCredential cookie 优先序兜住）。真无凭据面原样抛。
    connection = await connect({ ...config.connection, launchToken: undefined, credential: '', fetch: fetchImpl })
  }
  // Keep workspace actions bound to the live conversation (draft, fork, selection).
  const settingsEntry = createSnapshotStore<HTMLButtonElement | null>(null)
  const workspaceSlot = createSnapshotStore<HTMLDivElement | null>(null)
  const projectName = createSnapshotStore<string | null>(null)
  const controller = new WebCodeController(connection)
  await controller.refreshSessions()

  // B3 增量① workspace 列表选择 store（config.execution.workspaces 在场时才
  // 建）：面板 onSelect 与 inject 钩子同一写入口；select 幂等同值短路；选择
  // 变化触发 execution.attach() 换绑（同会话切换重 attach 先例）。选择 ≠ 授权：
  // 仅改客户端 binding 意图，服务端逐命令 workspaceAuth（E1）不变。
  let workspaceSelection: {
    getSnapshot(): string | null
    subscribe(fn: () => void): () => void
    select(workspaceId: string): void
  } | null = null
  if (config.execution?.workspaces !== undefined) {
    let selectedWorkspace: string | null = null
    const listeners = new Set<() => void>()
    workspaceSelection = {
      getSnapshot: (): string | null => selectedWorkspace,
      subscribe(fn: () => void) {
        listeners.add(fn)
        return () => { listeners.delete(fn) }
      },
      select(workspaceId: string) {
        if (selectedWorkspace === workspaceId) return
        selectedWorkspace = workspaceId
        for (const listener of listeners) listener()
      },
    }
    // W-0144 发布后链 live 活体发现（0.1.44 段 L——单工作区读面轮询零装配，
    // w0141 起潜伏）：单工作区（列表恰一）自动选中——与 fileApiWsId 的
    // `list.length === 1` fallback 语义对齐（无选择面可绕——豁免集② 同源：
    // 单工作区无选择面）。修复形 = selectedWorkspace 初始 null 时页面级
    // 轮询壳 `ws !== null` 恒跳过 → live 读面（tasks-list/task-executions/
    // asks）恒「暂不可用」（写面 refresh 路径掩盖——w0141 双向环走
    // afterWriteRefresh 不经 timer gate）。**hint 显式意图优先**（豁免集④：
    // binding() 非空 = URL 显式命名已授权工作区——自动 select 仅 hint 缺席
    // 时落位，深链回退序不变 = B3 钉形）。
  }

  // B2 执行通道：可选注入，缺省零渲染。绑定组装：workspace 维 = 选中项优先
  //（增量①列表选择），回退组合根意图（config.execution.binding() = URL hint
  // 深链）；会话维 = 当前选中会话（controller.sessionId 唯一真源，attach 时点
  // 读快照——无 URL 回读竞态）；任一维缺 → null → disabled。会话切换即重
  // attach（probe → 按新绑定重开事件流）。
  let execution: ExecutionController | null = null
  if (config.execution !== undefined) {
    execution = new ExecutionController(config.execution.transport, {
      ...(config.execution!.fetchPlanArm !== undefined ? { fetchPlanArm: config.execution!.fetchPlanArm } : {}),
      binding: () => {
        const selected = workspaceSelection?.getSnapshot() ?? null
        const list = config.execution!.workspaces
        const workspace = selected !== null ? { workspaceId: selected }
          : config.execution!.binding() ?? (list?.length === 1 ? list[0]! : null)
        const sessionId = controller.sessionId.getSnapshot()
        if (workspace === null || sessionId === null) return null
        return { workspaceId: workspace.workspaceId, sessionId }
      },
    })
    await execution.attach()
    const unsubscribeExecution = controller.sessionId.subscribe(() => { void execution?.attach() })
    ctx.effect?.(() => unsubscribeExecution)
    const unsubscribeSelection = workspaceSelection?.subscribe(() => { void execution?.attach() }) ?? null
    if (unsubscribeSelection !== null) ctx.effect?.(() => unsubscribeSelection)
  }

  // A3 刷新恢复 → **W1/243 意图预选**（04 工单 + review 裁示「URL = 意图预选
  // 不绕工作区选择」）：bare ?session=<id> = 意图暂存不自动开——mount 暂存，
  // 工作区选择确认后一次性消费（零 hint 零选择 fail-closed 不变）。豁免集
  // （review：豁免不得成为「URL 绕选择」后门——各豁免 = 选择面已被授权本体
  // 覆盖或不存在）：① token redeem 深链（initialSessionImmediate = main.tsx
  // takeLaunchToken 实证，一次性 token 消费 = 授权本体）；② personal（projectId
  // 在场 = 单工作区无选择面可绕）；③ 零选择面装配（workspaceSelection 缺）；
  // ④ workspace hint 深链（binding() 非空 = URL 显式命名已授权工作区）。锚恢
  // 复在读时点取（消费时锚仍指向原消息 → anchorMissed 明示面不变）。
  const initialSessionId = config.initialSessionId
  if (initialSessionId !== undefined) {
    const openWithAnchor = (): void => {
      const anchor = readAnchor(config.anchorStorage ?? null, 'main', initialSessionId)
      const messageId = config.initialMessageId
      const hasMessage = !!messageId && messageId.length <= 512
      void controller.openTarget({
        sessionId: initialSessionId,
        ...(hasMessage ? { messageId } : anchor !== null ? { messageId: anchor.messageId, offsetPx: anchor.offsetPx } : {}),
      })
    }
    if (config.initialSessionImmediate === true || config.execution?.projectId !== undefined
        || workspaceSelection === null || config.execution!.binding() !== null) {
      openWithAnchor()
    } else {
      let consumed = false
      const unsubscribeIntent = workspaceSelection.subscribe(() => {
        if (consumed || workspaceSelection!.getSnapshot() === null) return
        consumed = true
        unsubscribeIntent()
        openWithAnchor()
      })
      ctx.effect?.(() => unsubscribeIntent)
    }
  }

  // A3 URL 同步：当前选择回写 ?session=<id>（null 选择剥除参数）。
  if (typeof window !== 'undefined' && typeof window.history !== 'undefined') {
    const syncSessionUrl = (sessionId: string | null): void => {
      const url = new URL(window.location.href)
      if (sessionId !== url.searchParams.get('session')) url.searchParams.delete('message')
      if (sessionId === null) url.searchParams.delete('session')
      else {
        url.searchParams.set('session', sessionId)
        // Keep an explicit selection on reload. Bare session links still require
        // the existing workspace confirmation, and the host rechecks each grant.
        const selected = workspaceSelection?.getSnapshot()
        if (selected && config.execution?.workspaces?.some(ws => ws.workspaceId === selected)) {
          url.searchParams.set('workspace', selected)
        }
      }
      if (url.toString() !== window.location.href) window.history.replaceState(null, '', url.toString())
    }
    if (initialSessionId === undefined || controller.sessionId.getSnapshot() !== null) syncSessionUrl(controller.sessionId.getSnapshot())
    const unsubscribeUrl = controller.sessionId.subscribe(() => {
      syncSessionUrl(controller.sessionId.getSnapshot())
    })
    // cordis effect 语义：execute 立即执行，**返回值**才是 dispose——传函数
    // 本身（不调用）。`(() => unsubscribeUrl())` 会把退订当场执行（A3 e2e
    // 实测定谳：URL 永不回写）。
    const unsubscribeWorkspaceUrl = workspaceSelection?.subscribe(() => syncSessionUrl(controller.sessionId.getSnapshot()))
    ctx.effect?.(() => () => { unsubscribeUrl(); unsubscribeWorkspaceUrl?.() })
  }

  // session scope 适配器（ui-session 等价件）：renderRoot 全树包
  // ScopeProvider('session-maybe')，'session' 适配器须恒安装——缺失即整树
  // SlotAssemblyError（浏览器首启现形，2026-11-20）。订阅生命周期挂 ctx.effect。
  const sessionAdapter = createSessionScopeAdapter(controller)
  ctx.slots.installScope?.('session', sessionAdapter)
  // 同上：传 dispose 本身（不调用）——`(() => adapter.dispose())` 会在
  // apply 当场注销 controller 订阅（与 URL 同步同形 bug，一并修正）。
  ctx.effect?.(() => sessionAdapter.dispose)

  const rootHandle = ctx.slots.provideRoot({
    hooks: { sessions: controller.titleState },
  })

  const firstTurns = new Map<string, TaskDraft>()
  async function createAndOpen(workspaceId: string, text: string, forkFromSessionId?: string, attachments?: string[], submitted?: TaskDraft, model?: string, permission?: PermissionSelection, forkAtMessageId?: string) {
    if (!execution) throw new Error('当前工作区无法执行任务')
    const selection = workspaceSelection?.getSnapshot()
    const { sessionId, live } = await execution.createSession({ live: !forkFromSessionId, workspaceId, text, forkFromSessionId, forkAtMessageId, attachments, references: submitted?.references, model, permission })
    if (!live) await controller.refreshSessions()
    // createAndOpen 修复卡（F4 裁升阻塞随 0.1.38）：用户显式提交的新建必
    // 开新会话（输入区呈现 + data-selected 落 + 默认审批态）——旧
    // 「sessionId 非 null 即 return」守卫令预开/已有会话时新建后停留旧
    // 会话（first-wave 六腿同根实证，RED @e2e/first-wave-execution:617
    // 等）。工作区切换守卫保留（用户创建期间切走工作区 = 不抢）。
    if (workspaceSelection?.getSnapshot() !== selection) return
    workspaceSelection?.select(workspaceId)
    if (live) {
      firstTurns.set(sessionId, submitted ?? { text })
      controller.openPending(sessionId)
    }
    else await controller.openSession(sessionId)
    return sessionId
  }

  const disposeNav = ctx.slots.register({
    name: 'sidebar',
    id: 'web-code.nav',
    label: 'Sessions',
    inject: (): { hooks: { sessionList: ObservableSnapshot<SessionListModel>; search: ObservableSnapshot<SearchModel>; selectedSession: ObservableSnapshot<string | null>; sidebar: ObservableSnapshot<SidebarModel> } } => ({
      hooks: {
        sessionList: controller.sessionList,
        search: controller.searchState,
        selectedSession: controller.sessionId,
        // W-SIDE-1 T3：侧栏状态源直供（sections 派生 + 订阅驱动重渲染）。
        sidebar: controller.sidebar,
      },
    }),
  }, function NavigationColumn(standard: NavStandardProps) {
    const list = standard.useSessionList(snapshot => snapshot)
    const search = standard.useSearch(snapshot => snapshot)
    const selectedId = standard.useSelectedSession(snapshot => snapshot)
    const currentStatus = useSyncExternalStore(fn => {
      const stopExec = execution?.status.subscribe(fn)
      const stopAsk = controller.asks.subscribe(fn)
      return () => { stopExec?.(); stopAsk() }
    }, () => {
      const state = execution?.status.getSnapshot()
      if (!state) return ''
      if (state.streamError || state.reconnecting) return '待核实'
      if (controller.asks.getSnapshot().length) return '待回答'
      if (state.pendingApprovals.length) return '待审批'
      if (state.queue.runningTurnId) return '执行中'
      return state.terminal?.type === 'turn.failed' ? '执行失败' : ''
    }, () => '')
    const settingsOpen = useSyncExternalStore(settingsEntry.subscribe, settingsEntry.getSnapshot, settingsEntry.getSnapshot) !== null
    const sidebar = standard.useSidebar(snapshot => snapshot)
    // W-SIDE-1 T3：分节接线——pins/groups 任一在场才传 sections（缺省
    // undefined = 扁平现状，零回归判据 S10）；sections() 纯派生随渲染重算
    // （list + sidebar 双 hook 订阅驱动；sidebar error 态保持既有 pins/groups
    // 派生不空抛）。
    const hasSidebarState = sidebar.status === 'ready' && (sidebar.pins.size > 0 || sidebar.groups.length > 0)
    // W-USE-2 T2：删除确认框 / 行内重命名 = 装配面持有的交互态（视图纯展示）。
    // 先清态再派发：错误吞进 .catch（sidecar 失败面 = 列表原样，零 toast 面）。
    const [archivePending, setArchivePending] = useState<string>()
    const [archiveError, setArchiveError] = useState(false)
    const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null)
    const [renamingId, setRenamingId] = useState<string | null>(null)
    // W-FILE-1 T3：「新建分组并移入」行内输入态（window.prompt 拆除——词表
    // row 7 自毁兑现；交互态归装配面，setRenamingId 受控先例同族）。
    const [creatingGroupFor, setCreatingGroupFor] = useState<string | null>(null)
    return (
      <SidebarColumnView inert={settingsOpen}
        header={<>
          <span className='web-code-sidebar-brand'><AtlasWorkMark /><span>AtlasWeb<small>@AtlasWork</small></span></span>
          {config.settings?.mode && <ModeSlot {...config.settings.mode} />}
        </>}
        footer={config.settings?.themeHost && <SettingsTrigger onOpen={settingsEntry.set} />}
      >
        {(!config.execution?.projectId || config.side) && <div ref={workspaceSlot.set} className="workspace-slot" />}
        <NavigationColumnView
          renderProjects={config.execution?.projectId && !config.side ? children => (
            <ProjectMenu onCurrent={projectName.set} onOpenCurrent={sessionId => {
              const anchor = readAnchor(config.anchorStorage ?? null, 'main', sessionId)
              void controller.openTarget({ sessionId, ...anchor })
            }} controls={<div ref={workspaceSlot.set} className="workspace-slot" />}>{children}</ProjectMenu>
          ) : config.execution?.workspaces?.length ? children => (
            <section className="project-session-group" data-project-group="current">
              <h2 className="project-group-label">项目会话</h2>
              {children}
            </section>
          ) : undefined}
          sessions={list.rows.filter(row => !sidebar.archives?.has(row.id))}
          archived={list.rows.filter(row => sidebar.archives?.has(row.id))}
          archivePending={archivePending}
          archiveError={archiveError}
          onArchive={connection.setArchived ? (id, archived) => {
            if (archivePending) return
            setArchivePending(id)
            setArchiveError(false)
            void controller.archiveSession(id, archived).catch(() => setArchiveError(true))
              .finally(() => setArchivePending(undefined))
          } : undefined}
          currentStatus={currentStatus}
          sections={hasSidebarState ? controller.sections() : undefined}
          listStatus={list.status}
          listError={list.error}
          searchResults={search.results}
          searchQuery={search.query}
          selectedId={selectedId}
          onOpenSession={target => {
            const anchor = target.messageId === undefined ? readAnchor(config.anchorStorage ?? null, 'main', target.sessionId) : null
            void controller.openTarget(anchor ? { ...target, ...anchor } : target)
          }}
          onSearch={query => { void controller.search(query) }}
          onRequestDelete={sessionId => { setPendingDeleteId(sessionId) }}
          pendingDeleteId={pendingDeleteId}
          onConfirmDelete={() => {
            if (pendingDeleteId === null) return
            const target = pendingDeleteId
            setPendingDeleteId(null)
            void controller.deleteSession(target).catch(() => {})
          }}
          onCancelDelete={() => { setPendingDeleteId(null) }}
          onRequestRename={sessionId => { setRenamingId(sessionId) }}
          renamingId={renamingId}
          onRenameSubmit={(sessionId, title) => {
            setRenamingId(null)
            void controller.renameSession(sessionId, title).catch(() => {})
          }}
          onRenameCancel={() => { setRenamingId(null) }}
          // W-SIDE-1 T4：pin/分组菜单面（受控派发；错误吞进 .catch 零 toast，
          // 与 delete/rename 同族）。groupChoices = 组数组序（= 子菜单展示序）。
          onTogglePin={(sessionId, pinned) => { void controller.setPinned(sessionId, pinned).catch(() => {}) }}
          groupChoices={sidebar.groups.map(group => ({ groupId: group.groupId, title: group.title }))}
          onSetGroup={(sessionId, groupId) => { void controller.setSessionGroup(sessionId, groupId).catch(() => {}) }}
          onCreateGroup={sessionId => { setCreatingGroupFor(sessionId) }}
          creatingGroupId={creatingGroupFor}
          onGroupCreateSubmit={(sessionId, title) => {
            // W-FILE-1 T3：原两步链不变（createGroup → setSessionGroup）；
            // 错误吞 .catch 家规（sidecar 失败面 = 列表原样，零 toast 面）。
            setCreatingGroupFor(null)
            void (async () => {
              const { groupId } = await controller.createGroup(title)
              await controller.setSessionGroup(sessionId, groupId)
            })().catch(() => {})
          }}
          onGroupCreateCancel={() => { setCreatingGroupFor(null) }}
          onRenameGroup={(groupId, title) => { void controller.renameGroup(groupId, title).catch(() => {}) }}
          onDeleteGroup={groupId => { void controller.deleteGroup(groupId).catch(() => {}) }}
        />
      </SidebarColumnView>
    )
  })

  // W-0140 卡 1：AC-06 ask 轮询壳（F4 裁①轮询投影——3s 间隔；workspace
  // 绑定随 workspaceSelection；execution 未挂载 = 零轮询零请求。apply =
  // 页面级装配（非组件上下文）——subscribe/setInterval 直挂零卸载面）。
  if (workspaceSelection !== null && execution !== null) {
    // W-0144 发布后链 live 活体发现（0.1.44 段 L——单工作区读面轮询零装配，
    // w0141 起潜伏）：轮询域源 = 选中项 ?? 单工作区 fallback——与
    // fileApiWsId 解析语义对齐（`list.length === 1` 同形）。原形域源 = 裸
    // selectedWorkspace（初始 null，选择面仅 createAndOpen/hint 消费路径
    // 落位）→ live 持久用户形（刷新/点旧会话）轮询壳 `ws !== null` 恒跳过
    // → 读面（tasks-list/task-executions/asks）恒「暂不可用」（写面 refresh
    // 路径掩盖——w0141 双向环走 afterWriteRefresh 不经 timer gate）。
    // B3 钉形不动：hint 显式意图优先序在 binding 源，零涉。
    const pollWs = (): string | null => {
      const selected = workspaceSelection!.getSnapshot()
      if (selected !== null) return selected
      const list = config.execution!.workspaces ?? []
      return list.length === 1 ? list[0]!.workspaceId : null
    }
    controller.setAskPollWorkspace(pollWs())
    controller.setProjectTasksWorkspace(pollWs()) // W-0141 卡 1：项目列域绑定同壳
    controller.setTaskExecutionsWorkspace(pollWs()) // W-0144 CE2 卡 3：执行记录域绑定同壳
    workspaceSelection.subscribe(() => {
      controller.setAskPollWorkspace(pollWs())
      controller.setProjectTasksWorkspace(pollWs())
      controller.setTaskExecutionsWorkspace(pollWs())
    })
    const askTimer = setInterval(() => {
      const ws = pollWs()
      if (ws !== null) {
        void controller.pollPendingAsks(ws)
        void controller.pollProjectTasks(ws) // W-0141 卡 1：项目列轮询同壳同拍
        void controller.pollTaskExecutions(ws) // W-0144 CE2 卡 3：执行记录轮询同壳同拍
      }
    }, 3000)
    askTimer.unref?.() // 测试面：interval 不持事件循环（bun test 不悬挂；浏览器无此面零涉）
  }

  const disposeMain = ctx.slots.register({
    name: 'main',
    key: 'conversation',
    id: 'web-code.conversation',
    label: 'Conversation',
    inject: (): { hooks: { sessionList: ObservableSnapshot<SessionListModel>; conversation: ObservableSnapshot<ConversationModel>; targetMessage: ObservableSnapshot<TargetMessageState | null>; sessionModel: ObservableSnapshot<SessionModelRef | null>; asks: ObservableSnapshot<PendingAskEntry[]>; projectTasks: ObservableSnapshot<ProjectTasksPayload>; taskExecutions: WebCodeController['taskExecutions']; execution?: ObservableSnapshot<ExecutionStatusModel>; workspaceSelection?: { getSnapshot(): string | null; subscribe(fn: () => void): () => void; select(workspaceId: string): void } } } => ({
      hooks: {
        sessionList: controller.sessionList,
        conversation: controller.conversation,
        targetMessage: controller.targetMessage,
        // W-0139 卡 2：G2 会话持久态只读投影（session.model 历史事实）。
        sessionModel: controller.sessionModel,
        // W-0140 卡 1：AC-06 pending ask 投影（轮询面 F4 裁①）。
        asks: controller.asks,
        // W-0141 卡 1：项目列（CLI/TUI 共列）轮询投影（R-4 双列分节分列）。
        projectTasks: controller.projectTasks,
        // W-0144 CE2 卡 3：执行记录轮询投影（projectTasks 同族形）。
        taskExecutions: controller.taskExecutions,
        ...(execution !== null ? { execution: execution.status } : {}),
        ...(workspaceSelection !== null ? { workspaceSelection } : {}),
      },
    }),
  }, function Conversation(standard: ConversationStandardProps) {
    const conversation = standard.useConversation(snapshot => snapshot)
    const sessionModel = standard.useSessionModel(snapshot => snapshot)
    const asks = standard.useAsks(snapshot => snapshot)
    const feedback = useSyncExternalStore(fn => controller.askFeedback.subscribe(fn),
      () => controller.askFeedback.getSnapshot(), () => controller.askFeedback.getSnapshot())
    const projectTasks = standard.useProjectTasks(snapshot => snapshot) // W-0141 卡 1：项目列投影（面板分节消费）
    const taskExecutions = standard.useTaskExecutions(snapshot => snapshot) // W-0144 CE2 卡 3：执行记录投影（关联区消费）
    const title = standard.useSessionList(list => list.rows.find(row => row.id === conversation.sessionId)?.title)
    const [derive, setDerive] = useState<{ sessionId: string; title: string; workspaceId: string; messageId?: string; draftKey?: string } | null>(null)
    // W3 会话级权限态（宿主持有——模型类失败零复位 = 正交判据本体；Bypass
    // 开启跨会话常驻直到退出/切回）。会话级权限控件受控源。T06-B 显示单源
    // 化的 pending 轴在 fileApiWsId 定义后（此三 handler 闭包引用其 setter，
    // 事件期已初始化）。
    const [sessionPermission, setSessionPermission] = useState<{ mode: string; bypassEnabled: boolean }>({ mode: 'default', bypassEnabled: false })
    // W2-T7 宿主授权版本（bypass 提交携带 fail-closed 面）+ 草稿引用键
    //（settle 窗——client uuid 即键柄 v1，宿主 store 绑定语义不变）。
    const [permissionRevision, setPermissionRevision] = useState<number>()
    const [permissionDraftKey] = useState(() => globalThis.crypto?.randomUUID?.() ?? 'draft-' + Math.random().toString(36).slice(2) + Date.now().toString(36))
    const onPermissionSelect = (mode: string) => { setSessionPermission({ mode, bypassEnabled: false }); setPermissionEchoPending(false) }
    const onBypassConfirm = () => {
      // W2-T3 宿主确认（R2）：POST permission-mode → revision 落局；失败保留
      // 原选择（不切换、permissionUnconfirmed 明示面照显——禁未证实高权限）。
      const sessionKey = conversation.sessionId ?? permissionDraftKey
      const workspaceId = fileApiWsId
      if (!workspaceId) return
      void (async () => {
        try {
          const res = await fetch('/execution/permission-mode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, sessionKey, mode: 'bypassPermissions', confirmed: true }) })
          const value = await res.json() as { revision?: number }
          if (res.ok && typeof value.revision === 'number') {
            setPermissionRevision(value.revision)
            setSessionPermission({ mode: 'bypassPermissions', bypassEnabled: true })
            setPermissionEchoPending(false)
          }
        } catch { /* fail-closed 保留原选择 */ }
      })()
    }
    const onBypassExit = () => {
      setSessionPermission({ mode: 'default', bypassEnabled: false }); setPermissionEchoPending(false)
      // W2-T2/R4 退出：宿主面同步降权（best-effort——store 判定在服务端兜底）。
      const sessionKey = conversation.sessionId ?? permissionDraftKey
      const workspaceId = fileApiWsId
      if (!workspaceId || permissionRevision === undefined) return
      void fetch('/execution/permission-mode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId, sessionKey, mode: 'default', set: true, expectedRevision: permissionRevision }) }).catch(() => {})
      setPermissionRevision(undefined)
    }
    const projectId = config.execution?.projectId
    const storageKey = config.side ? 'atlasweb.side-draft.' + config.side
      : config.execution && modeDraftKey(projectId ?? 'host', config.modeId)
    const [drafts] = useState(() => {
      const result = new Map<string, TaskDraft>()
      if (storageKey) {
        try {
          const saved = sessionStorage.getItem(storageKey)
          if (saved) for (const [key, value] of JSON.parse(saved)) {
            if (typeof key !== 'string') continue
            if (typeof value === 'string') { result.set(key, { text: value }); continue }
            if (!value || typeof value.text !== 'string') continue
            const references = Array.isArray(value.references)
              ? value.references.filter((path: unknown) => typeof path === 'string' && path.length <= 1024).slice(0, 24)
              : undefined
            const attachments = Array.isArray(value.attachments)
              ? value.attachments.filter((item: NonNullable<TaskDraft['attachments']>[number]) =>
                item && typeof item.key === 'string' && typeof item.name === 'string' &&
                Number.isFinite(item.size) && typeof item.rel === 'string' && item.rel.startsWith('uploads/'))
              : undefined
            const pendingSteer = value.pendingSteer
            const steering = pendingSteer && typeof pendingSteer.turnId === 'string' &&
              typeof pendingSteer.id === 'string' && typeof pendingSteer.text === 'string'
              ? { turnId: pendingSteer.turnId, id: pendingSteer.id, text: pendingSteer.text } : undefined
            result.set(key, { text: value.text, references, attachments, pendingSteer: steering })
          }
        } catch { /* Storage may be disabled. */ }
      }
      return result
    })
    useEffect(() => {
      if (!storageKey) return
      function save() {
        try {
          const entries = [...drafts].filter(([, draft]) => draft.text || draft.references?.length || draft.attachments?.length)
          if (entries.length) sessionStorage.setItem(storageKey!, JSON.stringify(entries))
          else sessionStorage.removeItem(storageKey!)
        } catch { /* Keep the in-memory draft if the browser refuses storage. */ }
      }
      window.addEventListener('pagehide', save, true)
      return () => window.removeEventListener('pagehide', save, true)
    }, [drafts, storageKey])
    const target = standard.useTargetMessage(snapshot => snapshot)
    const exec = standard.useExecution !== undefined ? standard.useExecution(snapshot => snapshot) : null
    const [startupError, setStartupError] = useState<string>()
    const wsSelected = standard.useWorkspaceSelection !== undefined ? standard.useWorkspaceSelection(snapshot => snapshot) : null
    // W-USE-3 T4（S4）：编辑预填代际态（编辑钮 → 代际递增 → Composer 输入
    // 覆写 + 聚焦；同代际重渲染不覆写用户编辑）。
    const [sent, setSent] = useState<{ key: string; generation: number } | null>(null)
    const [sideConversation, setSideConversation] = useState<{ url: string; source: OpenTarget; open: boolean }>()
    const sideTrigger = useRef<HTMLElement>()
    const [draftBeforeEdit, setDraftBeforeEdit] = useState<{ key: string; text: string }>()
    const [editPrefill, setEditPrefill] = useState<{ text: string; generation: number; draftKey: string; revealDraft?: boolean } | null>(null)
    // W-FILE-1 T1：文本查看态（openFile 派发落点；null = 关闭。URL 由渲染面
    // 以 fileApiWsId 同款构造——openFile 只存 {path, line}，零 URL 拷贝漂移）。
    const [fileText, setFileText] = useState<{ path: string; line?: number } | null>(null)
    // W-DLV-1 T2 + W-FILE-1 T1：/api/file 装配公共前置 memo——execution 在场 ∧
    // 工作区可解析（wsSelected 在列表 ?? 单工作区）才解析出 wsId；null = 只读
    // 宿主/不可解析 → fileImages 与 openFile 双双缺省（fail-closed 同族：
    // 图片面回落纯 img、文件链接保持纯文本 = 0.1.13 前行为逐字节）。
    const fileApiWsId = useMemo(() => {
      if (execution === null || exec === null) return null
      const list = config.execution?.workspaces ?? []
      const wsId = wsSelected !== null && list.some(w => w.workspaceId === wsSelected)
        ? wsSelected
        : list.length === 1 ? list[0]!.workspaceId : null
      return wsId
    }, [exec, wsSelected])
    // T06-B 显示单源化（0.1.38 阻塞缺陷修）：会话绑定/切换/刷新后，显示态
    // 不以本地记忆为据——回执未达 = 「未确认」按低权限呈现（fail-closed），
    // 引擎 permission-mode 回显到达即 hydrate 一次；pending 窗内用户交互即
    // 接管显示（引擎态下一 turn.submit 提交）。引擎侧 persisted 授权语义
    // 零动（W2「模式按已确认的生命周期恢复」）。
    const [conversationCapabilities, setConversationCapabilities] = useState<{ workspace: string; resumeAt: boolean; steer: boolean }>()
    useEffect(() => {
      if (!fileApiWsId || config.side) return
      const abort = new AbortController()
      const query = new URLSearchParams({ workspaceId: fileApiWsId })
      void fetch('/execution/conversation-capabilities?' + query, { signal: abort.signal })
        .then(response => response.ok ? response.json() : undefined)
        .then(data => {
          if (!abort.signal.aborted) setConversationCapabilities({ workspace: fileApiWsId, resumeAt: data?.resumeSessionAt === true, steer: data?.turnSteer === true })
        }).catch(() => {})
      return () => abort.abort()
    }, [fileApiWsId, config.side])
    const [permissionEchoPending, setPermissionEchoPending] = useState(false)
    useEffect(() => {
      if (conversation.sessionId === null) { setPermissionEchoPending(false); return }
      setPermissionEchoPending(true)
    }, [conversation.sessionId, fileApiWsId])
    // bind 窗内 1s 轮询（hydrate 即停）；回合进行中会话态未 settle 不 hydrate
    //（submit payload 落会话态与回合启动竞态——settle 前回显不可作显示据）。
    const bindEcho = usePermissionMode(fileApiWsId ?? undefined, conversation.sessionId, undefined, permissionEchoPending)
    useEffect(() => {
      if (!permissionEchoPending) return
      if (exec !== null && exec.queue.runningTurnId !== null) return
      const effective = bindEcho?.effective
      if (typeof effective !== 'string') return
      setSessionPermission({ mode: effective, bypassEnabled: effective === 'bypassPermissions' })
      // W2-T7 hydrate：引擎生效 = bypass ∧ 宿主授权态在场 → 版本柄落局
      // （刷新续接后 bypass 提交仍携版本）；零授权态（legacy 会话/已退出）
      // = 版本清零 → 载荷 fail-closed（宿主提交门对表兜底）。
      setPermissionRevision(effective === 'bypassPermissions' && typeof bindEcho?.revision === 'number' ? bindEcho.revision : undefined)
      setPermissionEchoPending(false)
    }, [permissionEchoPending, bindEcho, exec])
    const displayPermission = permissionEchoPending ? { mode: 'default', bypassEnabled: false } : sessionPermission
    // W-DLV-1 T2：fileImages 装配（工单 §2 verbatim）——resolve 映射 workspace
    // 相对路径 → /api/file 查询（双层 encodeURIComponent = id 与 path 各自编码）。
    const branchDraftKey = !conversation.sessionId && derive?.workspaceId === fileApiWsId ? derive?.draftKey : undefined
    const draftKey = branchDraftKey ?? JSON.stringify([fileApiWsId, conversation.sessionId])
    const [modelsBySession, setModelsBySession] = useState<Record<string, string>>({})
    const nextModel = modelsBySession[draftKey] ?? ''
    const modelCatalog = useModelCatalog(config.execution?.transport, conversation.sessionId ? fileApiWsId : null)
    const nextModelUnavailable = Boolean(nextModel && !modelCatalog?.choices?.some(
      choice => choice.selectable && choice.ref === nextModel,
    ))
    useEffect(() => { setEditPrefill(null); setDraftBeforeEdit(undefined); setFileText(null) }, [draftKey])
    const draft = useMemo(() => {
      let value = drafts.get(draftKey)
      if (!value) {
        let text = ''
        if (config.side && !conversation.sessionId) {
          try {
            const seedKey = 'atlasweb.side-seed.' + config.side
            text = sessionStorage.getItem(seedKey) ?? ''
            sessionStorage.removeItem(seedKey)
          } catch { /* The user can still start with an empty prompt. */ }
        }
        value = { text }
      }
      drafts.set(draftKey, value)
      return value
    }, [draftKey, drafts, config.side, conversation.sessionId])
    const firstPendingAskId = asks[0]?.askId
    useEffect(() => {
      const id = conversation.sessionId
      if (!firstPendingAskId || !id || controller.sessionId.getSnapshot() !== id) return
      if (!controller.sessionList.getSnapshot().rows.some(row => row.id === id)) {
        void controller.refreshSessions()
      }
    }, [firstPendingAskId, conversation.sessionId])
    useEffect(() => {
      const id = conversation.sessionId
      if (!exec?.terminal || !id || controller.sessionId.getSnapshot() !== id) return
      const original = firstTurns.get(id)
      if (exec.terminal.type !== 'turn.completed') firstTurns.delete(id)
      void controller.refreshSessions()
      if (original && exec.terminal.type !== 'turn.completed' && !conversation.messages.length && !feedback.id && !asks.length) {
        const key = JSON.stringify([fileApiWsId, null])
        if (!drafts.get(key)?.text && !drafts.get(key)?.attachments?.length) drafts.set(key, original)
        setStartupError(exec.terminal.type === 'turn.cancelled' ? 'cancelled' : exec.terminal.message ?? 'failed')
        controller.startNewSession()
      } else if (exec.terminal.type === 'turn.completed' && (original || conversation.status === 'error')) {
        void controller.openSession(id).then(() => {
          if (controller.conversation.getSnapshot().sessionId === id &&
              controller.conversation.getSnapshot().messages.length > 0) firstTurns.delete(id)
        })
      }
    }, [exec?.terminal?.id])
    const [observed, setObserved] = useState<{ key: string; models: string[] }>()
    useEffect(() => {
      const transport = config.execution?.transport
      if (!transport || !fileApiWsId || !conversation.sessionId) return
      let active = true
      const key = draftKey
      void transport.post('/execution/observed-models', { workspaceId: fileApiWsId, sessionId: conversation.sessionId })
        .then(({ status, body }) => {
          if (!active || status !== 200) return
          const models = (body as { models?: unknown })?.models
          if (Array.isArray(models)) setObserved({ key, models: models.filter((value): value is string => typeof value === 'string') })
        }).catch(() => {})
      return () => { active = false }
    }, [fileApiWsId, conversation.sessionId, draftKey, exec?.terminal?.id, exec?.queue?.runningTurnId])
    const running = exec?.queue.runningTurnId
    const activityRecords = useConversationActivity(execution ? fileApiWsId : null, conversation.sessionId, exec?.terminal?.id, !!running)
    const permissions = usePermissionMode(fileApiWsId ?? undefined, conversation.sessionId, running ?? exec?.terminal?.turnId, !!running)
    const effectivePermission = permissions?.effective
    const permissionStatus = exec?.streamError ? undefined : permissions?.failure
      ? '自动审批未启用 · ' + permissionReason(permissions.failure) : effectivePermission
      ? '实际生效 · ' + (permissionLabels[effectivePermission] ?? effectivePermission)
      : running ? '等待 AtlasCode 回执' : exec?.terminal ? '本轮未收到权限模式回执' : undefined
    const [taskView, setTaskView] = useState<{ key: string; snapshot: unknown }>()
    useEffect(() => {
      const session = conversation.sessionId
      if (!fileApiWsId || !session || exec?.phase !== 'ready') return
      const params = new URLSearchParams({ workspaceId: fileApiWsId, sessionId: session })
      const abort = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      async function read() {
        try {
          const res = await fetch('/execution/task-snapshot?' + params, { signal: abort.signal })
          const result = await res.json()
          if (abort.signal.aborted) return
          setTaskView(previous => {
            if (res.ok && result.state === 'ready') return { key: draftKey, snapshot: result.snapshot }
            return previous?.key === draftKey && result.state !== 'unsupported'
              ? { key: draftKey, snapshot: undefined } : undefined
          })
        } catch {
          if (!abort.signal.aborted) setTaskView(previous =>
            previous?.key === draftKey ? { key: draftKey, snapshot: undefined } : undefined)
        } finally {
          if (!abort.signal.aborted && exec?.queue.runningTurnId) timer = setTimeout(read, 2000)
        }
      }
      void read()
      return () => { abort.abort(); clearTimeout(timer) }
    }, [fileApiWsId, conversation.sessionId, draftKey, exec?.phase, exec?.terminal?.id, exec?.queue.runningTurnId])
    const fileImages = useMemo(() => {
      if (fileApiWsId === null) return undefined
      return {
        fileDrag: urlPassthroughFileDrag,
        resolve: (path: string) =>
          `/api/file?workspaceId=${encodeURIComponent(fileApiWsId)}&path=${encodeURIComponent(path)}`,
        labels: {
          dialog: '图片预览', close: '关闭', open: '打开图片',
          loading: '正在加载图片…', failed: '无法显示图片',
        },
      }
    }, [fileApiWsId])
    // W-UPLOAD-1 T3：上传注入装配（fileApiWsId 同族前置——execution 在场 ∧
    // workspace 可解析；null = 只读宿主 → Composer 附件面零渲染 fail-closed）。
    // POST /api/upload?filename&ws（raw body = File 本体；cookie 同源自带）；
    // 错误映射 zh 短文案（413/415/422 语义面 + 网络兜底），chip 内联明示。
    const uploadAttachment = useMemo<AttachmentUploader | undefined>(() => {
      if (fileApiWsId === null) return undefined
      return async (file: File) => {
        let res: Response
        try {
          res = await fetch(
            `/api/upload?filename=${encodeURIComponent(file.name)}&ws=${encodeURIComponent(fileApiWsId)}`,
            { method: 'POST', body: file },
          )
        } catch {
          throw new Error('网络错误，上传失败')
        }
        const body = await res.json().catch(() => null) as { path?: unknown; kind?: unknown; name?: unknown; size?: unknown; error?: unknown } | null
        if (res.status !== 200 || body === null || typeof body.path !== 'string' || body.path.length === 0) {
          const fallback = typeof body?.error === 'string' && body.error.length > 0 ? body.error : `HTTP ${res.status}`
          const detail = res.status === 413 ? '文件超过 8MB 上限'
            : res.status === 415 ? '不支持的文件类型'
            : res.status === 422 ? '空文件'
            : `上传失败（${fallback}）`
          throw new Error(detail)
        }
        return {
          rel: body.path,
          name: typeof body.name === 'string' && body.name.length > 0 ? body.name : file.name,
          size: typeof body.size === 'number' ? body.size : file.size,
          kind: body.kind === 'text' || body.kind === 'pdf' ? body.kind : 'image',
        }
      }
    }, [fileApiWsId])
    // W-FILE-1 T1：openFile 文本查看 v1（consumer-owned navigation——
    // MarkdownDelegate 文档原义；渲染器零改动，render.tsx v0 钩子已预建）。
    // 图片族 ext（服务端图片 8 键，§5-5）→ no-op——图片独立打开面已内置于
    // markdown 图渲染（HoverCard + ImageLightbox）；文本族 → 存 {path, line}
    // （line 行位后缀由 parseFileLink 解出经 options 透传）。
    const openFile = useMemo(() => {
      if (fileApiWsId === null) return undefined
      return (path: string, options?: { line?: number }): void => {
        // 约定耦合同步（T0-pw 2026-12-21）：旧 IMAGE_EXTENSIONS no-op 白名单
        // 已随直推波退场（WorkspacePreview 原生图像支持）——renderer 侧
        // aria-disabled 图像谓词同步撤除（web-primitives render.tsx 互引
        // 注释同钉），图像族锚与文本锚同面直开预览。
        setFileText({ path, line: options?.line })
      }
    }, [fileApiWsId])
    // 目标与会话绑定：只把属于当前会话的定位锚传给视图（不跨会话泄露）。
    const bound = target !== null && target.sessionId === conversation.sessionId
    const workspaceTarget = useSyncExternalStore(workspaceSlot.subscribe, workspaceSlot.getSnapshot)
    const currentProjectName = useSyncExternalStore(projectName.subscribe, projectName.getSnapshot)
    const thread = useRef<HTMLDivElement>(null)
    const [details, setDetails] = useState<{ key: string; source: HTMLButtonElement; turn?: NonNullable<typeof exec>['terminal'] }>()
    const [reviewSelection, setReviewSelection] = useState<{ key: string; review: LineReview }>()
    const activeReview = reviewSelection?.key === draftKey ? reviewSelection.review : undefined
    useEffect(() => { setDetails(undefined); setReviewSelection(undefined) }, [draftKey])
    const settingsSource = useSyncExternalStore(settingsEntry.subscribe, settingsEntry.getSnapshot, settingsEntry.getSnapshot)
    const pendingCount = asks.length + (exec?.phase === 'ready' ? exec.pendingApprovals.length : 0)
    // Restore keyboard focus only when a focused card was removed. A user
    // already typing or reading elsewhere keeps their current position.
    const wasPending = useRef(false)
    useEffect(() => {
      if (wasPending.current && !pendingCount && document.activeElement === document.body) {
        thread.current?.querySelector<HTMLElement>('[data-exec-input]')?.focus()
      }
      if (!pendingCount) wasPending.current = false
    }, [pendingCount])
    const jumpToPending = () => {
      const card = thread.current?.querySelector<HTMLElement>('[data-ask-card], [data-exec-approval]')
      card?.focus({ preventScroll: true })
      card?.scrollIntoView({ block: 'nearest' })
    }
    const [delivery, setDelivery] = useState<{ key: string; data?: Delivery }>()
    const deliveryKey = JSON.stringify([draftKey, exec?.terminal?.id])
    const report = delivery?.key === deliveryKey ? delivery.data : undefined
    const finishedTurn = exec?.terminal?.turnId
    const receipt = finishedTurn ? report?.turns?.find(t => t.turnId === finishedTurn) : undefined
    const history = !exec?.terminal && !running ? report?.turns?.[0] : undefined
    const engineTurn = report?.engineTurn
    const continueTask = (text: string) => {
      if (!draft.text.trim()) setEditPrefill(current => ({ draftKey, generation: (current?.generation ?? 0) + 1, text }))
      thread.current?.querySelector<HTMLTextAreaElement>('[data-exec-input]')?.focus()
    }
    const appendToDraft = (text: string) => {
      const previous = draft.text
      const next = previous.trim() ? previous + '\n\n' + text : text
      draft.text = next
      setDetails(undefined)
      setEditPrefill(current => ({ draftKey, generation: (current?.generation ?? 0) + 1, text: next, revealDraft: true }))
    }
    const currentSide = sideConversation?.source.sessionId === conversation.sessionId ? sideConversation : undefined
    const startSide = (text: string, messageId: string, source: HTMLButtonElement) => {
      if (!fileApiWsId || !conversation.sessionId) return
      const side = crypto.randomUUID()
      const url = new URL(window.location.pathname, window.location.origin)
      url.search = new URLSearchParams({ workspace: fileApiWsId, side }).toString()
      try { sessionStorage.setItem('atlasweb.side-seed.' + side, text + '\n\n') }
      catch { appendToDraft(text); return }
      sideTrigger.current = source
      setDetails(undefined)
      setSideConversation({ url: url.toString(), source: { sessionId: conversation.sessionId, messageId }, open: true })
    }
    const closeSide = () => {
      setSideConversation(current => current && { ...current, open: false })
      requestAnimationFrame(() => sideTrigger.current?.focus())
      void controller.refreshSessions()
    }
    const newThread = (messageId?: string, revisedText?: string) => {
      const branchKey = messageId && conversation.sessionId
        ? JSON.stringify([fileApiWsId, conversation.sessionId, messageId]) : undefined
      if (branchKey && revisedText && !drafts.get(branchKey)?.text.trim()) drafts.set(branchKey, { text: revisedText })
      setDerive(exec?.phase === 'ready' && conversation.sessionId && fileApiWsId
        ? { sessionId: conversation.sessionId, title: title || '当前会话', workspaceId: fileApiWsId, messageId, draftKey: branchKey }
        : null)
      setEditPrefill(null)
      setFileText(null)
      controller.startNewSession()
      requestAnimationFrame(() => thread.current?.querySelector<HTMLTextAreaElement>('[data-new-session-input]')?.focus())
    }
    useEffect(() => {
      const keydown = (event: KeyboardEvent) => {
        if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey ||
            !(event.ctrlKey || event.metaKey) || settingsSource || document.querySelector('[aria-modal="true"], dialog[open]')) return
        const key = event.key.toLowerCase()
        if (key === 'k' && !event.shiftKey) {
          const search = document.querySelector<HTMLInputElement>('input[aria-label="搜索会话"]')
          if (!search) return
          event.preventDefault()
          if (search.closest('[inert]')) document.querySelector<HTMLButtonElement>('[data-sessions-toggle]')?.click()
          requestAnimationFrame(() => { search.focus(); search.select() })
        } else if (event.shiftKey && key === 'o' && execution) {
          event.preventDefault()
          newThread()
        } else if (event.shiftKey && key === 'l') {
          const input = thread.current?.querySelector<HTMLTextAreaElement>('[data-exec-input], [data-new-session-input]')
          if (input && !input.closest('[inert]')) { event.preventDefault(); input.focus() }
        }
      }
      window.addEventListener('keydown', keydown)
      return () => window.removeEventListener('keydown', keydown)
    }, [conversation.sessionId, exec?.phase, fileApiWsId, title, settingsSource])
    const useReview = (review: LineReview) => {
      setReviewSelection({ key: draftKey, review })
      setDetails(undefined)
      requestAnimationFrame(() => thread.current?.querySelector<HTMLTextAreaElement>('[data-exec-input]')?.focus())
    }
    const decisions = exec && finishedTurn ? exec.settledApprovals.filter(item => item.turnId === finishedTurn) : []
    // A3 锚缺席明示：恢复目标（绑定了消息）在已加载消息中不存在 → 提示
    // 面（不静默跳位、不跳其他会话）。搜索命中目标同样适用（应不存在）。
    const anchorMissed = bound && conversation.messages.length > 0
      && !conversation.messages.some(message => message.id === target.messageId)
    return (
      <>
      {settingsSource && <SettingsPanel themeHost={config.settings?.themeHost ?? null}
        source={settingsSource} onClose={(pending) => {
          settingsEntry.set(null)
          requestAnimationFrame(() => {
            if (pending && thread.current?.querySelector('[data-ask-card], [data-exec-approval]')) jumpToPending()
            else if (!settingsSource.closest('[inert]') && settingsSource.isConnected) settingsSource.focus()
            else document.querySelector<HTMLElement>('[data-sessions-toggle]')?.focus()
          })
        }} transport={config.execution?.transport} workspaceId={fileApiWsId ?? undefined}
        workspaces={config.execution?.workspaces} onWorkspace={id => workspaceSelection?.select(id)}
        sessionModel={sessionModel?.status === 'resolved' ? sessionModel.ref : undefined}
        nextModel={nextModel} nextModelUnavailable={nextModelUnavailable}
        pendingCount={pendingCount} version={config.settings?.version} />}
      <div className="atlas-workbench" hidden={!!settingsSource} {...{ inert: settingsSource ? '' : undefined }}>
        <div className="atlas-thread" ref={thread} onFocusCapture={event => {
          wasPending.current = !!event.target.closest('[data-ask-card], [data-exec-approval]')
        }}>
        {/* B3 增量①：workspace 发现列表选择面——仅列表在场时渲染（无列表
            回归腿 = 零渲染）；选择 ≠ 授权（服务端逐命令对表 E1）。 */}
        {workspaceSelection !== null && config.execution?.workspaces !== undefined
          && config.execution.workspaces.length > 0 && workspaceTarget && createPortal(
          <WorkspaceListPanel
            workspaces={config.execution.workspaces}
            insideProject={!!projectId}
            selectedId={wsSelected}
            onSelect={workspaceId => {
              setEditPrefill(null)
              setFileText(null)
              workspaceSelection.select(workspaceId)
            }}
            onNew={conversation.sessionId === null ? undefined : () => newThread()}
          />, workspaceTarget
        )}
        {/* W-USE-3 T3（S3）：重新生成 = 既有 POST turn 同路（onCancel 家规
            同形——吞 rejection，错误面归 status.error）；执行通道缺席 = 零钮
            （只读宿主零回归）。turnInFlight = queue 准信号（首 delta 前提交
            窗禁用判据补齐，工单 §1 S3「回合运行中禁用」）。 */}
        {/* W-DLV-1 T2：MarkdownDelegateProvider 包 ConversationView——
            fileImages 在场 → 本地路径图片渲染 lightbox 钮（图独立打开 v0）。
            W-FILE-1 T1：openFile 文本查看 v1 在场（文本族链接 → FileTextDialog）；
            图片族 anchor no-op（§5-5）；只读宿主/工作区不可解析 → 双缺省
            纯文本（零回归）。 */}
        <MarkdownDelegateProvider fileImages={fileImages} openFile={openFile}>
          <ConversationView
            activityRecords={activityRecords} openActivityFile={openFile}
            liveActivity={running && fileApiWsId && conversation.sessionId &&
              <LiveToolTrail key={draftKey + running} workspaceId={fileApiWsId} sessionId={conversation.sessionId} turnId={running} />}
            conversation={conversation}
            sessionModelRef={sessionModel?.status === 'resolved' ? sessionModel.ref
              : observed?.key === draftKey ? observed.models.at(-1) : undefined}
            observedModelRefs={observed?.key === draftKey ? observed.models : undefined}
            pendingAsks={asks}
            askDraftScope={fileApiWsId && conversation.sessionId
              ? JSON.stringify([projectId, fileApiWsId, conversation.sessionId]) : undefined}
            askFeedback={feedback}
            onContinueAsk={() => continueTask('请重新提出刚才未完成的问题。')}
            onAskAnswer={(askId, answers, annotations) => { void controller.answerAsk(askId, answers, annotations) }}
            sentGeneration={sent?.key === draftKey ? sent.generation : 0}
            pendingTask={conversation.sessionId ? firstTurns.get(conversation.sessionId) : undefined}
            sessionTitle={title ?? undefined}
            workspaceLabel={fileApiWsId === 'main' ? currentProjectName ?? '主工作区' : fileApiWsId ?? undefined}
            headerActions={<>
              {exec?.phase === 'ready' && <QueueList runningTurnId={exec.queue.runningTurnId}
                progress={exec.streamError || exec.reconnecting ? '正在重连，执行状态待核实'
                  : feedback.offline ? '正在核实提问状态' : asks.length ? '等待你回答'
                  : exec.pendingApprovals.some(a => a.toolName === 'ExitPlanMode') ? '等待你确认方案'
                  : exec.pendingApprovals.length ? '等待你授权' : undefined}
                queuedTurnIds={[]} onCancel={turnId => { void execution?.cancel(turnId).catch(() => {}) }} />}
              {currentSide && !currentSide.open && <button type="button" aria-controls="atlas-side-conversation"
                onClick={() => { setDetails(undefined); setSideConversation({ ...currentSide, open: true }) }}>旁支会话</button>}
              {pendingCount > 0 && <button type="button" data-pending-jump onClick={jumpToPending}>
                待处理 {pendingCount} 项
              </button>}
              {(fileApiWsId || conversation.messages.length > 0) && (
                <button type="button" className="web-code-deliverables-title" aria-expanded={!!details}
                  aria-controls="workbench-details" onClick={event => setDetails(details ? undefined : { key: draftKey, source: event.currentTarget })}>
                  {fileApiWsId ? '任务与交付' : '会话摘要'}
                </button>
              )}
            </>}
            resultAction={exec && !running && fileApiWsId && (exec.terminal || history || engineTurn || report?.interruptions) && (
              <section className="turn-receipt" aria-label="回合结果">
                <header className="turn-receipt-header">
                <strong>{exec.terminal?.type === 'turn.completed' ? '本轮已完成'
                  : exec.terminal?.type === 'turn.failed' ? '执行失败'
                  : exec.terminal?.type === 'turn.cancelled' ? '本轮已停止'
                  : history?.outcome === 'cancelled' ? '历史记录 · 最近回合已停止'
                  : history?.outcome === 'failed' ? '历史记录 · 最近回合失败'
                  : engineTurn?.state === 'completed' ? '引擎记录 · 最近登记回合已完成'
                  : engineTurn?.state === 'failed' ? '引擎记录 · 最近登记回合失败'
                  : '历史记录 · 当前执行状态未确认'}</strong>
                {!exec.terminal && !!report?.interruptions?.questions && <span>历史提问中断 {report.interruptions.questions} 次</span>}
                {!exec.terminal && !!report?.interruptions?.plans && <span>曾因未处于计划模式而无法批准方案</span>}
                {decisions.length > 0 && <span data-turn-decisions>
                  {Object.entries(decisions.reduce<Record<string, number>>((counts, item) => {
                    counts[item.decision] = (counts[item.decision] ?? 0) + 1
                    return counts
                  }, {})).map(([decision, count]) => `${approvalLabels[decision as keyof typeof approvalLabels]} ${count} 项`).join(' · ')}
                </span>}
                </header>
                {(receipt || history) && <TurnReceipt key={deliveryKey} workspace={fileApiWsId}
                  turn={(receipt ?? history)!} openFile={openFile} />}
                {report && !receipt && !history && report.tools?.length ? <span>未找到可归属到本轮的文件记录。</span> : null}
                <footer className="turn-receipt-actions">
                <button type="button" data-latest-delivery onClick={event => setDetails({ key: draftKey, source: event.currentTarget, turn: exec.terminal })}>
                  {exec.terminal ? '查看本轮交付' : '查看历史交付'}
                </button>
                <button type="button" onClick={() => continueTask('请先核实已有成果和未完成项，再继续完善。')}>继续完善</button>
                </footer>
              </section>
            )}
            startPanel={conversation.status === 'idle' && exec && config.execution?.workspaces?.length
              ? <NewSessionPanel
                  key={draftKey}
                  draft={draft}
                  derive={derive?.workspaceId === fileApiWsId ? derive : null}
                  upload={uploadAttachment}
                  workspaces={config.execution.workspaces}
                  selectedWorkspaceId={wsSelected}
                  createError={exec.error?.operation === 'createSession' ? exec.error : startupError ? {code: startupError, message: startupError, httpStatus: 502} : undefined}
                  transport={config.execution.transport}
                  onCreate={(ws, text, fork, files, model, permission, forkAt) => {
                    setStartupError(undefined)
                    return createAndOpen(ws, text, fork, files, { ...draft, text }, model, permission, forkAt).then(id => {
                      draft.references = []
                      if (id && model) setModelsBySession(previous => ({ ...previous, [JSON.stringify([ws, id])]: model }))
                    })
                  }}
                  permissionValue={displayPermission.mode}
                  bypassEnabled={displayPermission.bypassEnabled}
                  permissionUnconfirmed={permissionEchoPending || undefined}
                  onPermissionSelect={onPermissionSelect}
                  onBypassConfirm={onBypassConfirm}
                  authorizationRevision={permissionRevision}
                  draftKey={permissionDraftKey}
                  onBypassExit={onBypassExit}
                />
              : undefined}
            targetMessageId={bound ? target.messageId : undefined}
            targetGeneration={bound ? target.generation : undefined}
            targetOffsetPx={bound ? target.offsetPx : undefined}
            anchorMissed={anchorMissed || undefined}
            anchorStorage={config.anchorStorage ?? null}
            streaming={displayStream(exec?.stream)}
            completing={exec?.completing}
            onRetry={() => { void controller.retry() }}
            onRegenerate={execution !== null && exec !== null && !nextModelUnavailable
              ? (text: string) => { void execution!.submit(text, { model: nextModel || undefined }).catch(() => {}) }
              : undefined}
            onEditPrefill={execution !== null && exec !== null
              ? (text: string) => {
                if (draft.text.trim() && draft.text !== text) setDraftBeforeEdit(previous => previous?.key === draftKey ? previous : { key: draftKey, text: draft.text })
                setEditPrefill(current => ({ text, draftKey, generation: (current?.generation ?? 0) + 1 }))
              }
              : undefined}
            onQuoteDraft={execution && exec && conversation.sessionId ? appendToDraft : undefined}
            onForkAt={conversationCapabilities?.workspace === fileApiWsId && conversationCapabilities?.resumeAt && !running ? newThread : undefined}
            onForkEdit={conversationCapabilities?.workspace === fileApiWsId && conversationCapabilities?.resumeAt && !running ? newThread : undefined}
            onSideDraft={!config.side && execution && exec?.phase === 'ready' ? startSide : undefined}
            messageLink={conversation.sessionId && fileApiWsId ? { workspaceId: fileApiWsId, sessionId: conversation.sessionId } : undefined}
            turnInFlight={exec !== null && (exec.queue.runningTurnId !== null || exec.queue.queuedTurnIds.length > 0) || undefined}
          />
        </MarkdownDelegateProvider>
        {/* W-FILE-1 T1：文本查看对话框（Provider 同层；openFile 派发 → 挂，
            onClose → 撤。图片 no-op 不落此态；只读宿主 openFile 缺省零挂）。 */}
        {fileText && fileApiWsId && <FilePreviewDialog key={fileText.path}
          workspace={fileApiWsId} path={fileText.path} line={fileText.line}
          close={() => setFileText(null)}
          reference={path => {
            draft.references = [...new Set([...(draft.references ?? []), path])].slice(0, 24)
            setFileText(null)
          }} />}
        {activeReview && <div className="file-actions active-review" aria-label="本轮关联评审">
          <strong>本轮评审</strong>
          <span data-active-review={activeReview.id}>{activeReview.path} · 第 {activeReview.first} 行 · {activeReview.note}</span>
          <button type="button" onClick={() => setReviewSelection(undefined)}>移除评审关联</button>
        </div>}
        {draftBeforeEdit?.key === draftKey && <div className="file-actions">
          <button type="button" onClick={() => {
            setEditPrefill(current => ({ text: draftBeforeEdit.text, draftKey, generation: (current?.generation ?? 0) + 1 }))
            setDraftBeforeEdit(undefined)
          }}>恢复编辑前的草稿</button>
        </div>}
        {exec?.streamError && <div role="alert">执行连接已断开。<button type="button" disabled={exec.reconnecting} onClick={() => execution?.reconnect()}>{exec.reconnecting ? '正在重新连接…' : '重新连接'}</button></div>}
        {exec?.terminal?.type === 'turn.cancelled' && <div role="status">任务已取消</div>}
        {exec?.streamError?.code === 'workspaceUnauthorized' && (
          <div className="webcode-exec-command-error" data-exec-workspace-unauthorized role="alert">
            未授权工作区。请在工作区列表中选择已授权的工作区，或取得授权后重试。
            <button type="button" onClick={() => { void execution?.reconnect() }}>重试连接</button>
          </div>
        )}
        {exec?.terminal?.type === 'turn.failed' && <div role="alert">{launchFailedFace(exec.terminal.message) ?? (exec.terminal.message === 'atlasModelRequired' ? '模型尚未配置。请配置 Atlas 后重新发起任务。' : exec.terminal.message === 'atlasAuthRequired' ? '认证失败，请更新 Atlas 登录配置后重新发起任务。' : '任务执行失败。')}</div>}
        {execution !== null && exec !== null && (
          <Composer
            key={draftKey}
            draft={draft}
            phase={exec.phase}
            queue={exec.queue}
            disconnected={!!exec.streamError || exec.reconnecting}
            steeringAvailable={conversationCapabilities?.workspace === fileApiWsId && conversationCapabilities?.steer}
            approvalScope={fileApiWsId && conversation.sessionId
              ? { workspaceId: fileApiWsId, sessionId: conversation.sessionId } : undefined}
            rulesAvailable={permissions?.rules}
            modelControl={fileApiWsId && <ComposerModel catalog={modelCatalog} value={nextModel} running={!!running}
              onChange={model => setModelsBySession(previous => ({ ...previous, [draftKey]: model }))} />}
            modelUnavailable={nextModelUnavailable}
            autoAvailable={permissions?.auto && (!nextModel || nextModel === permissions.model)}
            autoDiagnostic={permissions?.autoDiagnostic}
            autoReason={nextModel && nextModel !== permissions?.model ? '所选模型未经验证' : permissionReason(permissions?.reason)}
            bypassAvailable={permissions?.bypass}
            permissionStatus={permissionStatus}
            pendingApprovals={exec.pendingApprovals}
            settledApprovals={exec.settledApprovals}
            planArms={exec.planArms}
            planDecisions={exec.planDecisions}
            onLoadPlanArm={approvalId => { void execution?.loadPlanArm(approvalId) }}
            modeLabel={permissions?.effective}
            hasReview={!!activeReview}
            commandError={exec.error?.operation === 'createSession' ? undefined : exec.error}
            prefill={editPrefill?.draftKey === draftKey ? editPrefill : undefined}
            // submit 拒绝透传给 Composer（保输入 + status.error 明示面）；
            // 其余命令错误面由 status.error 承载，此处防 unhandled rejection。
            onSubmit={async (text, attachments, permission) => {
              try {
                await execution!.submit(text, { attachments, references: draft.references, permission,
                  model: nextModel || undefined, reviewId: activeReview?.id })
              } catch (error) {
                if (activeReview && (error as { code?: string }).code === 'staleReview') {
                  const source = thread.current?.querySelector<HTMLButtonElement>('[data-latest-delivery], .web-code-deliverables-title')
                  if (source) setDetails({ key: draftKey, source })
                }
                throw error
              }
              if (activeReview) setReviewSelection(current => current?.review.id === activeReview.id ? undefined : current)
              if (controller.sessionId.getSnapshot() === conversation.sessionId) controller.clearAskFeedback()
              draft.references = []
              setDraftBeforeEdit(undefined)
              setSent(prev => ({ key: draftKey, generation: (prev?.generation ?? 0) + 1 }))
            }}
            onRemove={turnId => { void execution!.remove(turnId).catch(() => {}) }}
            onDecide={(approvalId, decision) => { void execution!.decide(approvalId, decision).catch(() => {}) }}
            upload={uploadAttachment}
            permissionValue={displayPermission.mode}
            bypassEnabled={displayPermission.bypassEnabled}
            permissionUnconfirmed={permissionEchoPending || undefined}
            authorizationRevision={permissionRevision}
            draftKey={conversation.sessionId ?? permissionDraftKey}
            onPermissionSelect={onPermissionSelect}
            onBypassConfirm={onBypassConfirm}
            onBypassExit={onBypassExit}
          />
        )}
        </div>
        {sideConversation && <aside id="atlas-side-conversation" className="atlas-side-conversation"
          aria-label="旁支会话" hidden={!currentSide?.open}>
          <header>
            <strong>旁支会话</strong>
            <div>
              <button type="button" onClick={() => { void controller.openTarget(sideConversation.source) }}>定位原文</button>
              <button type="button" onClick={closeSide}>收起</button>
            </div>
          </header>
          <iframe key={sideConversation.url} title="旁支会话内容" src={sideConversation.url} />
        </aside>}
        <DeliverablesCard key={'delivery:' + draftKey} conversation={conversation} workspace={fileApiWsId}
          revision={exec?.terminal?.id} reconnecting={conversation.status === 'reconnecting' || exec?.reconnecting} openFile={openFile}
          onReviewDraft={execution && exec && conversation.sessionId && fileApiWsId ? appendToDraft : undefined}
          onUseReview={execution && exec && conversation.sessionId && fileApiWsId ? useReview : undefined}
          onReport={data => setDelivery({ key: deliveryKey, data })}
          request={details?.key === draftKey ? details : undefined} onClose={() => setDetails(undefined)}
          contextRevision={exec?.phase === 'ready' ? exec.pendingApprovals.length + exec.settledApprovals.length : undefined}
          tasks={taskView?.key === draftKey && conversation.sessionId &&
          <TaskListPanel sessionId={conversation.sessionId} snapshot={taskView.snapshot} projectList={projectTasks} executions={taskExecutions}
            {...(fileApiWsId !== null && execution !== null ? {
              // W-0144 CE2 卡 4 前置：任务执行发起链（意图 POST → 回合提交——
              // take 语义 = 提交回合即绑定；false = 登记未成零 submit 零 spawn）。
              onExecuteTask: (taskId: string, expectedRevision: number) => {
                const sessionId = conversation.sessionId
                if (sessionId === null) return
                void controller.launchTaskExecution(fileApiWsId, sessionId, taskId, expectedRevision).then(ok => {
                  if (ok) void execution!.submit(`执行任务 #${taskId}`).catch(() => {})
                })
              },
            } : {})}
            {...(fileApiWsId !== null ? {
              // W-0142 卡 1（W42c）：写 face 装配（controller 消费——回读纪律由
              // controller 承载；refresh = 即时轮询拉取；workspaceId = fileApiWsId
              // 解析域——服务端绑定根零涉 body cwd）。
              write: {
                create: (input: { expectedRevision: number; subject: string; description?: string; owner?: string; blockedBy?: string[] }) => controller.createProjectTask(fileApiWsId!, input),
                update: (input: { expectedRevision: number; taskId: string; patch: { subject?: string; description?: string; owner?: string; status?: string } }) => controller.updateProjectTask(fileApiWsId!, input),
                refresh: () => { void controller.pollProjectTasks(fileApiWsId!) },
              },
            } : {})} />}
        />
      </div>
      </>
    )
  })

  // B3 状态条（shell.bottom 单槽）：仅 execution 通道注入时挂载（只读红线）。
  const disposeStrip = execution !== null
    ? ctx.slots.register({
        name: 'shell.bottom',
        id: 'web-code.status',
        label: 'Status',
        inject: (): { hooks: { execution: ObservableSnapshot<ExecutionStatusModel> } } => ({
          hooks: { execution: execution.status },
        }),
      }, function Status(standard: { useExecution: <S>(sel: (snapshot: ExecutionStatusModel) => S) => S }) {
        const exec = standard.useExecution(snapshot => snapshot)
        return <StatusStrip status={exec} />
      })
    : undefined

  ctx.reflect.provide('conversation', {
    sessionList: controller.sessionList,
    searchState: controller.searchState,
    conversation: controller.conversation,
    titleState: controller.titleState,
    refreshSessions: () => controller.refreshSessions(),
    search: (query: string) => controller.search(query),
    openSession: (sessionId: string) => controller.openSession(sessionId),
    openTarget: (target: OpenTarget) => controller.openTarget(target),
    retry: () => controller.retry(),
    setPinned: (sessionId: string, pinned: boolean) => controller.setPinned(sessionId, pinned),
    createGroup: (title: string) => controller.createGroup(title),
    renameGroup: (groupId: string, title: string) => controller.renameGroup(groupId, title),
    deleteGroup: (groupId: string) => controller.deleteGroup(groupId),
    setSessionGroup: (sessionId: string, groupId: string | null) => controller.setSessionGroup(sessionId, groupId),
    dispose: () => {
      disposeNav()
      disposeMain()
      disposeStrip?.()
      rootHandle()
      execution?.dispose()
      return controller.dispose()
    },
  } satisfies ConversationService & { dispose(): Promise<void> })
}
