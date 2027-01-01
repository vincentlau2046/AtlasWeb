// T6-A Task 8: web-code 控制器——四面对（list/search/replay/follow）消费
// AtlasConnection，维持可观察模型（ObservableSnapshot 形——web-slots
// HostObservable 契约）。follow 切换即 abort 在途流（RF4）；一切适配器
// fail-closed 语义经 projection.ts。
import type { AskReceiptState, AtlasConnection, AtlasConnectionError, AtlasFollowHandle, TaskWriteOutcome } from '@atlasweb/web-connection'
import type { ObservableSnapshot } from '@atlasweb/web-store'
import { applyFollowEvent, emptyConversation, mergeProjectionPage, modelFromProjection, type ConversationModel } from './projection.ts'

/** One sidebar session row (structural slice of the session summary). */
export interface SessionRowVM {
  id: string
  title: string | null
  messageCount: number | null
  updatedAt: string
}

/** W-0141 卡 1：项目列（CLI/TUI 共列）轮询投影载荷——连接面透传形（R-4 双
 *  列禁跨店合并：本载荷与 snapshot 会话列分节分列）；白名单校验归面板
 *  projectTasksFor（per-task revision 禁形等），控制器零改写。 */
export type ProjectTasksPayload =
  | { state: 'ready'; revision: number; tasks: Array<Record<string, unknown>> }
  | { state: 'scope_denied' }
  | { state: 'unavailable' }

/** Session list model. */
export interface SessionListModel {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: { code: string; message: string }
  rows: SessionRowVM[]
}

/** W-SIDE-1 T1：侧栏 pin/group 状态模型（pins = Map<sessionId, pinnedAt>）。 */
export interface SidebarModel {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error?: { code: string; message: string }
  archives?: ReadonlySet<string>
  pins: Map<string, string>
  groups: Array<{ groupId: string; title: string; members: string[] }>
}

/** W-SIDE-1 T3：侧栏分节派生形（sections() 输出；视图 NavSection 契约源）。 */
export interface NavSection {
  kind: 'pinned' | 'group' | 'rest'
  key: string
  title?: string
  rows: SessionRowVM[]
}

/** One search hit. */
export interface SearchResultVM {
  sessionId: string
  messageId: string
  snippet: string
}

/** Search model. */
export interface SearchModel {
  status: 'idle' | 'loading' | 'ready' | 'error'
  query: string
  results: SearchResultVM[]
  error?: { code: string; message: string }
}

/** A2 打开目标：会话必带；搜索命中再带消息锚；A3 锚恢复再带偏移。 */
export interface OpenTarget {
  sessionId: string
  messageId?: string
  offsetPx?: number
}

/** A2 定位目标态：绑定目标与会话；generation 供重复命中重触发滚动。 */
export interface TargetMessageState {
  sessionId: string
  messageId: string
  generation: number
  /** A3 对齐偏移（锚恢复保持阅读位；缺省顶对齐）。 */
  offsetPx?: number
}

/**
 * W-0139 卡 2：G2 会话持久态只读投影（session.model 契约 v1 Resolution 逐字
 * 透传——引擎披露门同源；P-T01 判据 = 历史事实非 resume 期预测）。
 */
export type SessionModelRef =
  | { status: 'resolved'; ref: string; source: string }
  | { status: 'unavailable'; reasonCode: string }

/** W-0140 卡 1：AC-06 pending ask 行（wire ask_user_request 消费子集——载荷透传零改写）。 */
export interface PendingAskEntry {
  askId: string
  toolName: string
  questions: ReadonlyArray<Record<string, unknown>>
  sessionId?: string
}

/** Structural session title state (web-layout session-face 契约形——duck-typed). */
export interface SessionTitleEntry {
  id: string
  title: string | null
  retainedBy: { mainView?: number }
}

export interface SessionTitleState {
  byId: Record<string, SessionTitleEntry>
}

/** Minimal observable source (HostObservable contract). */
class Source<T> implements ObservableSnapshot<T> {
  private snapshot: T
  private readonly listeners = new Set<() => void>()

  constructor(initial: T) {
    this.snapshot = initial
  }

  getSnapshot(): T {
    return this.snapshot
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }

  set(next: T): void {
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }
}

/** Extract {code,message} from an adapter error without importing its class shape. */
function errorFace(error: unknown): { code: string; message: string } {
  const candidate = error as { code?: unknown; message?: unknown; status?: unknown } | null
  if (candidate !== null && typeof candidate === 'object') {
    const rawCode = typeof candidate.code === 'string' ? candidate.code : 'unknown'
    // A1 安装错误视图区分面：会话请求 401（httpHost 非 envelope 401 → 适配器
    // 'httpError' + status 401）提升为 'unauthorized' 专用码——视图据此渲染
    // 「重开链接」指引，与 boot 兑换失败恢复面（main.tsx）同词汇族。
    const is401 = candidate.status === 401
    return {
      code: is401 ? 'unauthorized' : rawCode,
      message: typeof candidate.message === 'string' ? candidate.message : String(error),
    }
  }
  return { code: 'unknown', message: String(error) }
}

/**
 * The web-code conversation controller. Owns the four faces over one
 * connection and the derived session title state; the entry plugin binds its
 * observables into the slot runtime.
 */
export class WebCodeController {
  readonly sessionList: ObservableSnapshot<SessionListModel>
  readonly searchState: ObservableSnapshot<SearchModel>
  readonly conversation: ObservableSnapshot<ConversationModel>
  readonly titleState: ObservableSnapshot<SessionTitleState>
  /** 选中会话 id（session scope 适配器的侧写源；null = 无选中）。 */
  readonly sessionId: ObservableSnapshot<string | null>
  /** A2 定位目标（null = 无；换会话即清——标记不跨会话泄露）。 */
  readonly targetMessage: ObservableSnapshot<TargetMessageState | null>
  /** W-SIDE-1 T1：侧栏 pin/group 状态（refreshSessions 并行拉；失败非阻断）。 */
  readonly sidebar: ObservableSnapshot<SidebarModel>
  /** W-0139 卡 2：G2 会话持久态只读投影（session.model 历史事实——P-T01 非
   *  resume 期预测；null = 无报/披露门拒/查询失败，禁猜测填充）。 */
  readonly sessionModel: ObservableSnapshot<SessionModelRef | null>
  /** W-0140 卡 1：AC-06 pending ask 投影（当前会话域——载荷透传零改写；
   *  刷新恢复 = 引擎重发同 ask_id → 模型层同 id 覆盖不重建）。 */
  readonly asks: ObservableSnapshot<PendingAskEntry[]>
  /** W-0141 卡 1：项目列（CLI/TUI 共列）轮询投影（工作区作用域非会话域——
   *  换会话零清；载荷透传零改写，白名单校验归面板）。 */
  readonly projectTasks: ObservableSnapshot<ProjectTasksPayload>
  /** W-0144 CE2 卡 3：执行记录投影（pollTaskExecutions 轮询面——载荷零改写，
   *  白名单校验归面板）。 */
  readonly taskExecutions: ObservableSnapshot<{ state: string; records?: Array<Record<string, unknown>> }>

  private readonly list: Source<SessionListModel>
  private readonly sidebarModel: Source<SidebarModel>
  private readonly searchModel: Source<SearchModel>
  private readonly model: Source<ConversationModel>
  private readonly titles: Source<SessionTitleState>
  private readonly sessionIdSource = new Source<string | null>(null)
  private readonly targetMessageSource = new Source<TargetMessageState | null>(null)
  private readonly sessionModelSource = new Source<SessionModelRef | null>(null)
  private readonly asksSource = new Source<PendingAskEntry[]>([])
  private readonly projectTasksSource = new Source<ProjectTasksPayload>({ state: 'unavailable' })
  private readonly taskExecutionsSource = new Source<{ state: string; records?: Array<Record<string, unknown>> }>({ state: 'unavailable' })
  private askPollWorkspace: string | null = null
  readonly askFeedback = new Source<{ offline?: boolean; id?: string; status?: AskReceiptState | 'sending' | 'unknown' | 'invalid' | 'unavailable' }>({})
  private askSequence = 0
  private askApplied = 0
  private dismissedAskReceipt?: string
  private resetQuestions() {
    ++this.askPollGeneration
    this.dismissedAskReceipt = undefined
    this.askFeedback.set({})
    this.asksSource.set([])
  }
  private askPollGeneration = 0 // W-0140 安全 MEDIUM 修形：ask 域代际（域变更推进——陈旧响应弃置）
  private projectTasksWorkspace: string | null = null
  private projectTasksGeneration = 0 // W-0141 卡 1：项目列域代际（同 ask 面形）
  private taskExecutionsWorkspace: string | null = null
  private taskExecutionsGeneration = 0 // W-0144 CE2 卡 3：执行记录域代际（同族形）
  private targetGeneration = 0
  private rows: SessionRowVM[] = []
  private currentSessionId: string | null = null
  private currentHandle: AtlasFollowHandle | undefined
  private handleStateUnsub: (() => void) | undefined
  private pumpGeneration = 0
  private searchGeneration = 0

  constructor(private readonly connection: AtlasConnection) {
    this.list = new Source<SessionListModel>({ status: 'idle', rows: [] })
    this.sidebarModel = new Source<SidebarModel>({ status: 'idle', pins: new Map(), groups: [] })
    this.searchModel = new Source<SearchModel>({ status: 'idle', query: '', results: [] })
    this.model = new Source<ConversationModel>(emptyConversation())
    this.titles = new Source<SessionTitleState>({ byId: {} })
    this.sessionList = this.list
    this.sidebar = this.sidebarModel
    this.searchState = this.searchModel
    this.conversation = this.model
    this.sessionId = this.sessionIdSource
    this.sessionModel = this.sessionModelSource
    this.asks = this.asksSource
    this.projectTasks = this.projectTasksSource
    this.taskExecutions = this.taskExecutionsSource
    this.titleState = this.titles
    this.targetMessage = this.targetMessageSource
  }

  private listGeneration = 0

  /** Reload the session list (paged first page). */
  async refreshSessions(): Promise<void> {
    const generation = ++this.listGeneration
    this.list.set({ ...this.list.getSnapshot(), status: 'loading' })
    this.pullSidebar() // W-SIDE-1 T1：并行拉（不 await——侧栏状态非阻断面）
    try {
      const { sessions } = await this.connection.listSessions()
      if (generation !== this.listGeneration) return
      this.rows = sessions.map(row => {
        const record = row as Record<string, unknown>
        return {
          id: String(record.sessionId),
          title: typeof record.title === 'string' ? record.title.split(/用户附加了文件\s+\x60uploads\//)[0]!.trim() || '附件任务' : null,
          messageCount: typeof record.messageCount === 'number' ? record.messageCount : null,
          updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
        }
      })
      this.list.set({ status: 'ready', rows: this.rows })
      this.republishTitles()
    } catch (error) {
      const e = error as AtlasConnectionError
      if (generation === this.listGeneration) this.list.set({ status: 'error', error: errorFace(e), rows: this.rows })
    }
  }

  /**
   * W-SIDE-1 T1：侧栏状态并行拉取（refreshSessions 触发）。失败 → sidebar
   * error 态而列表本体照常（工单 §2：侧栏状态非阻断面）；既有 pins/groups
   * 保留（瞬态失败不空抛已投影面）。
   */
  private sidebarGeneration = 0

  private async pullSidebar(): Promise<void> {
    const generation = ++this.sidebarGeneration
    this.sidebarModel.set({ ...this.sidebarModel.getSnapshot(), status: 'loading' })
    try {
      const state = await this.connection.getSidebarState()
      if (generation !== this.sidebarGeneration) return
      this.sidebarModel.set({
        status: 'ready',
        archives: new Set(state.archives ?? []),
        pins: new Map(state.pins.map(pin => [pin.sessionId, pin.pinnedAt])),
        groups: state.groups,
      })
    } catch (error) {
      const e = error as AtlasConnectionError
      if (generation !== this.sidebarGeneration) return
      const prev = this.sidebarModel.getSnapshot()
      this.sidebarModel.set({ ...prev, status: 'error', error: errorFace(e) })
    }
  }

  /**
   * W-SIDE-1 T3：侧栏分节纯派生（工单 §2 钉）。pinned = pinnedAt 倒序（同
   * 毫秒 tiebreak = sessionId 字典序升，v1.1 建议 4）；groups = 组数组序 ×
   * members 并入序（组区不排除已 pin 行——pin 与分组正交，v1.1 建议 2；空组
   * 保留——管理面可见）；rest = 未 pin ∧ 未分组（carrier 序）。行 id 不在
   * 当前列表行集（时序偏斜）→ 跳过（外域剥除 host 已双保险，此处防御式）。
   * 零 pins 零 groups → 单 rest 区（装配面据此回落 undefined 扁平渲染）。
   */
  sections(): NavSection[] {
    const { pins, groups, archives } = this.sidebar.getSnapshot()
    const rows = this.list.getSnapshot().rows.filter(row => !archives?.has(row.id))
    const byId = new Map(rows.map(row => [row.id, row]))
    const grouped = new Set<string>()
    for (const group of groups) {
      for (const member of group.members) grouped.add(member)
    }
    const out: NavSection[] = []
    const pinnedRows = [...pins.entries()]
      .filter(([sessionId]) => byId.has(sessionId))
      .sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([sessionId]) => byId.get(sessionId)!)
    if (pinnedRows.length > 0) out.push({ kind: 'pinned', key: 'pinned', rows: pinnedRows })
    for (const group of groups) {
      out.push({
        kind: 'group',
        key: group.groupId,
        title: group.title,
        rows: group.members.map(member => byId.get(member)).filter(row => row !== undefined),
      })
    }
    const restRows = rows.filter(row => !pins.has(row.id) && !grouped.has(row.id))
    if (restRows.length > 0) out.push({ kind: 'rest', key: 'rest', rows: restRows })
    return out
  }

  // —— W-SIDE-1 T4：pin/group 动作面（connection 派发 + 刷新——refreshSessions
  // 同链重拉列表与侧栏，投影即收敛；错误面 = 调用方 .catch 收口，零 toast）。

  /** 置顶/取消（host pins.json；重 pin 刷新 pinnedAt = 最近置顶在上）。 */
  async setPinned(sessionId: string, pinned: boolean): Promise<void> {
    await this.connection.setPinned(sessionId, pinned)
    await this.refreshSessions()
  }

  /** 新建分组（groups.json 尾部追加；创建序 = 展示序）。返回 groupId 供
   * 「新建分组并移入」两步链（装配面 onCreateGroup 消费）。 */
  async createGroup(title: string): Promise<{ groupId: string }> {
    const created = await this.connection.createGroup(title)
    await this.refreshSessions()
    return created
  }

  /** 组重命名（缺组 → error 面）。 */
  async renameGroup(groupId: string, title: string): Promise<void> {
    await this.connection.renameGroup(groupId, title)
    await this.refreshSessions()
  }

  /** 删组（缺组幂等零错；成员回落 rest 区）。 */
  async deleteGroup(groupId: string): Promise<void> {
    await this.connection.deleteGroup(groupId)
    await this.refreshSessions()
  }

  /** 会话归属（单归属强执；null = 移出）。 */
  async setSessionGroup(sessionId: string, groupId: string | null): Promise<void> {
    await this.connection.setSessionGroup(sessionId, groupId)
    await this.refreshSessions()
  }

  /** Run a search; the latest call wins (generation guard). */
  async search(query: string): Promise<void> {
    const generation = ++this.searchGeneration
    this.searchModel.set({ status: 'loading', query, results: [] })
    try {
      const { results } = await this.connection.searchSessions(query)
      if (generation !== this.searchGeneration) return // a newer search superseded this one
      this.searchModel.set({
        status: 'ready',
        query,
        results: results.map(row => {
          const record = row as Record<string, unknown>
          return {
            sessionId: String(record.sessionId),
            messageId: String(record.messageId),
            snippet: typeof record.snippet === 'string' ? record.snippet : '',
          }
        }),
      })
    } catch (error) {
      if (generation !== this.searchGeneration) return
      this.searchModel.set({ status: 'error', query, results: [], error: errorFace(error) })
    }
  }

  /**
   * W-USE-2 T2（S2）：会话删除——connection 派发（host tombstone sidecar）+
   * 列表即时刷新 + 活跃搜索即时刷新（验收判据：删除后列表/搜索即时消失，
   * 用户零手动重搜）。
   */
  async deleteSession(sessionId: string): Promise<void> {
    await this.connection.deleteSession(sessionId)
    await this.refreshSessions()
    const search = this.searchModel.getSnapshot()
    if (search.query.length > 0 && search.status !== 'idle') {
      await this.search(search.query)
    }
  }

  async archiveSession(sessionId: string, archived: boolean): Promise<void> {
    if (!this.connection.setArchived) throw new Error('archive unavailable')
    await this.connection.setArchived(sessionId, archived)
    await this.pullSidebar()
  }

  /** W-USE-2 T2（S3）：会话重命名——connection 派发 + 列表即时刷新。 */
  async renameSession(sessionId: string, title: string): Promise<void> {
    await this.connection.renameSession(sessionId, title)
    await this.refreshSessions()
  }

  /** Leave the current transcript without cancelling its server-side task. */
  startNewSession(): void {
    ++this.pumpGeneration
    this.currentHandle?.abort()
    this.currentHandle = undefined
    this.handleStateUnsub?.()
    this.handleStateUnsub = undefined
    this.currentSessionId = null
    this.targetMessageSource.set(null)
    this.sessionIdSource.set(null)
    this.sessionModelSource.set(null) // W-0139 卡 2：换会话即清（不跨会话泄露）
    this.resetQuestions() // W-0140 安全 MEDIUM 修形：新会话入口旧域卡面零残留（openPending 链同享）
    this.republishTitles()
    this.model.set(emptyConversation())
  }

  /**
   * Open a session: abort any in-flight follow (RF4), load the replay
   * projection, then start the follow stream. Resolves once the stream is
   * live; stream events keep converging into the model in the background
   * (the pump runs detached under the generation guard).
   */
  openPending(sessionId: string): void {
    this.startNewSession()
    this.currentSessionId = sessionId
    this.sessionIdSource.set(sessionId)
    this.sessionModelSource.set(null)
    void this.fetchSessionModel(sessionId)
    this.model.set({ ...emptyConversation(), sessionId, status: 'replay', loading: true })
  }

  /**
   * W-0139 卡 2：G2 会话持久态只读投影拉取（fire-and-forget 非阻断面）。
   * 代际守卫（pumpGeneration）——响应落地时会话已切 = 陈旧应答弃置（防串
   * 会话，forkTurns 证据课同形）；任何失败静默置 null（禁猜测零炸面）。
   */
  private async fetchSessionModel(sessionId: string): Promise<void> {
    const generation = this.pumpGeneration
    try {
      const { model } = await this.connection.getSessionModel(sessionId)
      if (this.pumpGeneration !== generation) return // 陈旧应答弃置
      this.sessionModelSource.set(model)
    } catch {
      if (this.pumpGeneration !== generation) return
      this.sessionModelSource.set(null)
    }
  }

  /**
   * W-0140 卡 1：AC-06 pending ask 轮询拉取（单次——定时器壳由装配面驱动；
   * 去重不重建 = 表同 ask_id 覆盖（快照长度恒 + 载荷更新，review 注记②）。
   * 代际双守卫（安全 MEDIUM 修形）：会话 id + ask 域代际——响应落地时会话已
   * 切或域已换 = 陈旧应答弃置（防跨会话/跨域串写）。
   * 脱敏：载荷零入日志（本面零 console）。
   */
  async pollPendingAsks(workspaceId: string): Promise<void> {
    const sessionId = this.currentSessionId
    const generation = this.askPollGeneration
    if (!sessionId || this.askPollWorkspace !== workspaceId) return
    const sequence = ++this.askSequence
    const current = () => this.currentSessionId === sessionId && generation === this.askPollGeneration && sequence > this.askApplied
    try {
      const receipts = new Map<string, AskReceiptState>()
      const asks = await this.connection.listPendingAsks(workspaceId, sessionId, (id, state) => receipts.set(id, state))
      if (!current()) return
      this.askApplied = sequence
      const feedback = this.askFeedback.getSnapshot()
      const disappeared = this.asksSource.getSnapshot().find(q => !asks.some(a => a.askId === q.askId))
      const latest = asks.length === 0 ? [...receipts.keys()].at(-1) : undefined
      const id = disappeared?.askId ?? feedback.id ?? (latest !== this.dismissedAskReceipt ? latest : undefined)
      const status = id && receipts.get(id)
      if (id && status) this.askFeedback.set({ id, status })
      else if (disappeared && feedback.status !== 'submitted') this.askFeedback.set({ id, status: 'unknown' })
      else if (feedback.offline) this.askFeedback.set({ ...feedback, offline: false })
      this.asksSource.set(asks)
    } catch {
      if (!current()) return
      this.askApplied = sequence
      this.askFeedback.set({ ...this.askFeedback.getSnapshot(), offline: true })
    }
  }

  /** W-0140 卡 1：轮询工作区绑定（执行面挂载域调；null = 停）。
   *  域变更 = 清位 + 代际推进（安全 MEDIUM 修形：旧域卡面零残留 + 在途陈旧
   *  响应落地零写）；同值重挂幂等零副作用。 */
  setAskPollWorkspace(workspaceId: string | null): void {
    if (this.askPollWorkspace === workspaceId) return
    this.askPollWorkspace = workspaceId
    this.resetQuestions()
  }

  /** W-0140 卡 1：答案提交（成功即收敛拉取——表清投影即时消失；scope 快照
   *  常量——收敛 poll 用提交时域，防中途域切错配）。 */
  clearAskFeedback() {
    const { id, status, offline } = this.askFeedback.getSnapshot()
    if (status && !['sending', 'unknown', 'invalid'].includes(status)) {
      this.dismissedAskReceipt = id
      this.askFeedback.set({ offline })
    }
  }

  async answerAsk(askId: string, answers: Record<string, string>, annotations?: Record<string, Record<string, unknown>>): Promise<void> {
    const ws = this.askPollWorkspace
    const sid = this.currentSessionId
    if (ws === null || sid === null) throw new Error('ask polling not attached')
    const feedback = this.askFeedback.getSnapshot()
    if (feedback.offline || feedback.status === 'sending' ||
        (feedback.id === askId && feedback.status !== 'invalid') ||
        !this.asksSource.getSnapshot().some(q => q.askId === askId)) return
    const generation = this.askPollGeneration
    this.askApplied = ++this.askSequence
    this.askFeedback.set({ id: askId, status: 'sending' })
    let status: 'submitted' | 'invalid' | 'unknown' | 'unavailable'
    try {
      await this.connection.answerAsk(ws, sid, askId, { answers, annotations })
      status = 'submitted'
    } catch (error) {
      const http = (error as { status?: number } | null)?.status
      status = http === 409 ? 'submitted' : http === 400 ? 'invalid' : http === 404 ? 'unavailable' : 'unknown'
    }
    if (generation !== this.askPollGeneration) return
    this.askApplied = ++this.askSequence
    this.askFeedback.set({ id: askId, status })
    await this.pollPendingAsks(ws)
  }

  /**
   * W-0141 卡 1：项目列（CLI/TUI 共列）轮询拉取（单次——定时器壳由装配面
   * 驱动；R-4 双列禁跨店合并：本载荷独立于 snapshot 会话列）。代际守卫同
   * ask 面形——响应落地时域已换 = 陈旧响应弃置（防跨域串写）。载荷零改写
   * 透传（白名单校验归面板 projectTasksFor）；throw 静默保留现快照
   * （fail-closed 非阻断——轮询面自愈）。
   */
  async pollProjectTasks(workspaceId: string): Promise<void> {
    const generation = this.projectTasksGeneration
    if (this.projectTasksWorkspace === null) return
    try {
      const payload = await this.connection.fetchProjectTasks(workspaceId)
      if (this.projectTasksGeneration !== generation) return // 陈旧域响应弃置（代际同形）
      this.projectTasksSource.set(payload as ProjectTasksPayload)
    } catch {
      // 投影失败静默保留现快照（fail-closed 非阻断——轮询面自愈）
    }
  }

  /** W-0141 卡 1：项目列轮询工作区绑定（装配面调；null = 停）。域变更 = 清位
   *  + 代际推进（旧域卡面零残留 + 在途陈旧响应落地零写）；同值重挂幂等零
   *  副作用。工作区作用域：openSession 零清（与 ask 会话域分域）。 */
  setProjectTasksWorkspace(workspaceId: string | null): void {
    if (this.projectTasksWorkspace === workspaceId) return
    this.projectTasksWorkspace = workspaceId
    this.projectTasksSource.set({ state: 'unavailable' })
    ++this.projectTasksGeneration
  }

  /**
   * W-0144 CE2 卡 3：执行记录轮询拉取（projectTasks 同族形——单次，定时器壳
   * 由装配面驱动同壳同拍；代际守卫同形——陈旧域响应弃置；载荷零改写透传；
   * throw 静默保留现快照 fail-closed 非阻断）。
   */
  async pollTaskExecutions(workspaceId: string): Promise<void> {
    const generation = this.taskExecutionsGeneration
    if (this.taskExecutionsWorkspace === null) return
    try {
      const payload = await this.connection.fetchTaskExecutions(workspaceId)
      if (this.taskExecutionsGeneration !== generation) return // 陈旧域响应弃置（代际同形）
      this.taskExecutionsSource.set(payload)
    } catch {
      // 投影失败静默保留现快照（fail-closed 非阻断——轮询面自愈）
    }
  }

  /** W-0144 CE2 卡 3：执行记录轮询工作区绑定（setProjectTasksWorkspace 同形）。 */
  setTaskExecutionsWorkspace(workspaceId: string | null): void {
    if (this.taskExecutionsWorkspace === workspaceId) return
    this.taskExecutionsWorkspace = workspaceId
    this.taskExecutionsSource.set({ state: 'unavailable' })
    ++this.taskExecutionsGeneration
  }

  /**
   * W-0144 CE2 卡 4 前置：任务执行意图登记透传（POST task-execution-launch
   * ——false = 登记未成，调用面零 submit（零 spawn）。
   */
  async launchTaskExecution(workspaceId: string, sessionId: string, taskId: string, expectedRevision: number): Promise<boolean> {
    try {
      return await this.connection.launchTaskExecution(workspaceId, sessionId, taskId, expectedRevision)
    } catch {
      return false
    }
  }

  /**
   * W-0142 卡 1（W42c）：面板写消费——连接面写方法透传 + **回读纪律**（凡已
   * 发起写入都回读：accepted / outcome_unknown【结果未核实】/ hook_rejected
   * 【CT-05 可能已落盘】；conflict 等宿主前置面零自动回读——用户先看三值，
   * rebase 显式）。代际守卫同轮询面：写入中途域切 = 回读弃置（零跨域串写）。
   */
  private async afterWriteRefresh(workspaceId: string, outcome: { state: string; code?: string }): Promise<void> {
    if (outcome.state === 'error' && outcome.code !== 'outcome_unknown' && outcome.code !== 'hook_rejected') return // conflict/前置拒绝族零自动回读
    const generation = this.projectTasksGeneration
    if (this.projectTasksWorkspace !== workspaceId) return // 写入中途域切——回读弃置
    try {
      const payload = await this.connection.fetchProjectTasks(workspaceId)
      if (this.projectTasksGeneration !== generation || this.projectTasksWorkspace !== workspaceId) return
      this.projectTasksSource.set(payload as ProjectTasksPayload)
    } catch { /* 回读失败静默保留现快照（轮询面自愈） */ }
  }

  async createProjectTask(workspaceId: string, input: { expectedRevision: number; subject: string; description?: string; owner?: string; blockedBy?: string[] }): Promise<TaskWriteOutcome> {
    const outcome = await this.connection.createProjectTask(workspaceId, input)
    await this.afterWriteRefresh(workspaceId, outcome)
    return outcome
  }

  async updateProjectTask(workspaceId: string, input: { expectedRevision: number; taskId: string; patch: { subject?: string; description?: string; owner?: string; status?: string } }): Promise<TaskWriteOutcome> {
    const outcome = await this.connection.updateProjectTask(workspaceId, input)
    await this.afterWriteRefresh(workspaceId, outcome)
    return outcome
  }

  async openSession(sessionId: string): Promise<void> {
    this.currentHandle?.abort()
    this.currentHandle = undefined
    this.handleStateUnsub?.()
    this.handleStateUnsub = undefined
    const generation = ++this.pumpGeneration
    const reopening = this.currentSessionId === sessionId
    this.currentSessionId = sessionId
    if (this.sessionIdSource.getSnapshot() !== sessionId) this.sessionIdSource.set(sessionId)
    this.targetMessageSource.set(null) // A2：换会话即清定位目标（不跨会话泄露）
    this.sessionModelSource.set(null)
    if (!reopening) this.resetQuestions()
    void this.fetchSessionModel(sessionId) // W-0139 卡 2：并行拉（非阻断面）
    this.republishTitles()
    // S5：过渡面带 loading 在途标记（replay 载荷落地/错误/分页行进即清——
    // 后续 model.set 全部以 emptyConversation()（loading:false）为基底构造，
    // 故此处 true 无需对称清理点）。
    const previous = reopening ? this.model.getSnapshot() : emptyConversation()
    this.model.set({ ...previous, sessionId, status: reopening && previous.messages.length ? 'reset' : 'replay',
      loading: true, error: undefined })
    let replayed: ConversationModel
    try {
      const { projection } = await this.connection.replaySession(sessionId)
      replayed = modelFromProjection({ projection })
    } catch (error) {
      // F6-PAGE：全量首试 429 resourceLimit（超帽）→ 分页行进模式（page 1 起
      // 顺序行进 + 进度面 → 行进完 follow 接管）；帽内路径不动。其余错误原样
      // error 态。代数已被取代则静默让位（新 open 已在途）。
      if (errorFace(error).code === 'resourceLimit') {
        if (generation === this.pumpGeneration) await this.walkPages(sessionId, generation)
        return
      }
      if (generation === this.pumpGeneration) {
        this.model.set({ ...previous, sessionId, status: 'error', loading: false, error: errorFace(error) })
      }
      return
    }
    if (generation !== this.pumpGeneration) return
    this.model.set({ ...replayed, sessionId })
    this.startFollow(sessionId, generation)
  }


  /**
   * A2: open a session (or reuse the open one) and bind a message target.
   * Without a messageId this is exactly openSession (and clears any target);
   * with one, the target is bound to the now-open session so the view can
   * scroll to it (unmounted → scroll to index → refine after measurement).
   */
  async openTarget(target: OpenTarget): Promise<void> {
    if (target.messageId === undefined) {
      await this.openSession(target.sessionId)
      return
    }
    // 代数在动作发起时分配（非 await 后）：慢 A(旧) 迟到落地时其代数已被
    // A(新) 取代，双检（会话一致 + 代数未被取代）拦下旧命中覆盖新点击。
    const intentGeneration = ++this.targetGeneration
    if (this.currentSessionId !== target.sessionId) await this.openSession(target.sessionId)
    // 开启竞争下不落目标：openSession 后会话已被切换或目标已被更新一次
    // 点击取代则丢弃（目标绑定会话 + 发起时序）。
    if (this.currentSessionId !== target.sessionId) return
    if (intentGeneration !== this.targetGeneration) return
    this.targetMessageSource.set({
      sessionId: target.sessionId,
      messageId: target.messageId,
      generation: intentGeneration,
      ...(target.offsetPx !== undefined ? { offsetPx: target.offsetPx } : {}),
    })
  }

  /**
   * F6-PAGE: establish the follow stream for the now-authoritative model
   * (shared by the full-replay path and the paging-walk completion). The
   * caller owns the generation guard; any prior handle was already aborted.
   */
  private startFollow(sessionId: string, generation: number): void {
    const handle = this.connection.follow(sessionId)
    this.currentHandle = handle
    // A4 连接状态面映射：适配器「重连中」→ 模型 reconnecting（仅当当前
    // 处于 live/reconnecting 态——error/closed 终态不被重连信号翻转）；
    // 恢复 live 同理只从 reconnecting 态回写。
    const followState = (handle as { state?: { getSnapshot(): string; subscribe(fn: () => void): () => void } }).state
    if (followState !== undefined) {
      this.handleStateUnsub = followState.subscribe(() => {
        if (generation !== this.pumpGeneration) return
        const snapshot = followState.getSnapshot()
        const current = this.model.getSnapshot()
        if (snapshot === 'reconnecting' && (current.status === 'live' || current.status === 'reconnecting')) {
          this.model.set({ ...current, status: 'reconnecting' })
        } else if (snapshot === 'live' && current.status === 'reconnecting') {
          this.model.set({ ...current, status: 'live' })
        }
      })
    }
    // The follow stream is established: replay-only face ends here.
    this.model.set({ ...this.model.getSnapshot(), status: 'live' })
    void this.pumpFollow(handle, generation)
  }

  /**
   * F6-PAGE: 超帽分页行进——page 1 起顺序行进装载（pageSize 走 carrier 分页
   * 模式），每页经 mergeProjectionPage 增量并入并即时投影（进度面）。行进完
   * 成（hasMore=false）follow 接管；行进期间 follow 不在途 ⇒ 追加不与未行进
   * 历史段交错乱序（格 5 由构造满足）。行进中错误显性 error（cursorExpired /
   * resourceLimit-F2 族等不误吞不误截，格 4）。
   */
  private async walkPages(sessionId: string, generation: number): Promise<void> {
    const PAGE_SIZE = 200
    let model: ConversationModel = { ...emptyConversation(), sessionId, status: 'paging-walk', messages: [], paging: { loaded: 0, complete: false } }
    this.model.set(model)
    let pageToken: string | undefined
    for (;;) {
      if (generation !== this.pumpGeneration) return
      let page: { projection: Record<string, unknown>; hasMore?: boolean; nextPageToken?: string }
      try {
        page = await this.connection.replaySession(sessionId, pageToken === undefined ? { pageSize: PAGE_SIZE } : { pageSize: PAGE_SIZE, pageToken })
      } catch (error) {
        if (generation !== this.pumpGeneration) return
        const face = errorFace(error)
        this.model.set({
          ...model,
          status: 'error',
          error: face,
          annotations: [...model.annotations, { reason: `paging walk failed: ${face.code}` }],
          annotationCount: model.annotations.length + 1,
        })
        return
      }
      if (generation !== this.pumpGeneration) return
      model = mergeProjectionPage(model, page)
      this.model.set(model)
      if (page.hasMore !== true) break
      // fail-closed：hasMore 无 token ⇒ 停止行进（不无限打转），按已完成面交 follow。
      if (typeof page.nextPageToken !== 'string' || page.nextPageToken.length === 0) break
      pageToken = page.nextPageToken
    }
    if (generation !== this.pumpGeneration) return
    this.startFollow(sessionId, generation)
  }

  /**
   * Background follow pump: apply stream events into the model until the
   * stream ends or a newer generation supersedes it.
   */
  private async pumpFollow(handle: AtlasFollowHandle, generation: number): Promise<void> {
    try {
      for await (const event of handle.events) {
        if (generation !== this.pumpGeneration) return // superseded mid-stream
        this.model.set(applyFollowEvent(this.model.getSnapshot(), event))
      }
    } catch {
      // The adapter synthesizes terminal error/closed pairs; a raw pump throw
      // (non-protocol) lands here fail-closed.
      if (generation === this.pumpGeneration) {
        this.model.set(applyFollowEvent(this.model.getSnapshot(), { kind: 'error', error: { code: 'connectionLost', message: 'follow pump failed' } }))
      }
    }
  }

  /** Tear down: abort the live stream and close the connection. */
  async dispose(): Promise<void> {
    this.pumpGeneration += 1
    this.handleStateUnsub?.()
    this.handleStateUnsub = undefined
    this.currentHandle?.abort()
    this.currentHandle = undefined
    await this.connection.close()
  }

  /**
   * A4: 手动重试——经 openSession 同一机制重开当前会话（旧流已终态时才
   * 是恢复入口；未打开会话时 no-op）。不是开第二份活跃 follow：openSession
   * 先 abort 在途 handle + generation 守卫，任一时刻每会话恰一条流。
   */
  async retry(): Promise<void> {
    if (this.currentSessionId === null) return
    await this.openSession(this.currentSessionId)
  }

  /** Re-derive the title state from the current rows + retention. */
  private republishTitles(): void {
    const byId: Record<string, SessionTitleEntry> = {}
    for (const row of this.rows) {
      byId[row.id] = {
        id: row.id,
        title: row.title,
        retainedBy: { mainView: this.currentSessionId === row.id ? 1 : 0 },
      }
    }
    this.titles.set({ byId })
  }
}
