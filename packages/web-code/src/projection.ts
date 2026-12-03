// T6-A Task 8: 投影适配器——carrier 事件→视图模型（Atlas seam 新码域）。
// 协议词汇 = 上游 webSessionV0（SSE follow 事件：baseline/replacement/
// resetRequired/error/closed；NeutralBlock = text|activity）。本适配器对协议
// 形作窄结构消费（不作 zod 全量校验——消费侧带宽对齐信封透传形），一切
// 畸形输入 fail-closed：跳过 + 就地标注（RF3），禁整视图崩溃、禁静默丢弃。
// 事件应用为纯函数（不可变——返回新模型）。

/** Renderable text block (view model). */
export interface TextBlockVM {
  kind: 'text'
  text: string
}

/** Renderable activity block (view model). */
export interface ActivityBlockVM {
  kind: 'activity'
  label: string
  status?: string
}

/** Fail-closed annotation block/message — a visible skip marker (RF3). */
export interface AnnotationVM {
  kind: 'annotation'
  reason: string
}

/**
 * Thinking panel block (W-USE-3 T1, S1 thinking-ready face). 投影形
 * `{kind:'thinking', text}` 由 carrier projectBlocks 从引擎块
 * `{type:'thinking', thinking, signature}`（message.ts:31）映射——VM.text 源 =
 * 引擎块 thinking 字段（映射钉在 carrier 侧义务）；signature 隔离 = carrier
 * 义务（投影块零 signature 字段），本 VM 构造仅窄拷 kind/text，验签 token
 * 不入任何渲染/复制/预填面。carrier 全版本（≤0.1.140）尚未发该块型——本分支
 * thinking-ready 休眠，缝位落地即点亮（对真实会话零行为变化）。
 */
export interface ThinkingBlockVM {
  kind: 'thinking'
  text: string
}

export type BlockVM = TextBlockVM | ActivityBlockVM | AnnotationVM | ThinkingBlockVM

/** One renderable conversation message. */
export interface MessageVM {
  id: string
  role: 'user' | 'assistant' | 'system'
  createdAt: string | null
  blocks: BlockVM[]
}

/** Conversation model: the view's whole world. */
export interface ConversationModel {
  sessionId: string | null
  // F6-PAGE：'paging-walk' = 超帽分页行进中间态（replay → paging-walk → live）。
  status: 'idle' | 'replay' | 'paging-walk' | 'live' | 'reconnecting' | 'reset' | 'closed' | 'error'
  messages: MessageVM[]
  /** Skip annotations accumulated by fail-closed handling (RF3), in order. */
  annotations: Array<{ reason: string }>
  /**
   * Error face when status is 'error'. W-FC-2 修形 2：source = 产生通道
   * 区分维度（收窄形，仅 follow 流内消费点落 'follow-stream'）——同码异义
   * 面（流内 resourceLimit ∥ replay 429 分页行进）在 UI 可区分；replay 侧
   * errorFace 路径零标记（对照面）。carrier 契约零新增 kind/code（web-code
   * 模型内部字段，非 wire 形）。
   */
  error?: { code: string; message: string; source?: string }
  /** Annotation count mirror (cheap selector target). */
  annotationCount: number
  /** F6-PAGE 分页行进进度面（paging-walk 态由视图渲染行进指示）。 */
  paging?: { loaded: number; complete: boolean }
  /**
   * S5（0.1.8）：openSession 过渡面在途标记——replay 载荷未落地时 true，
   * 落地/错误/分页行进即清（W-FC-2 先例：模型内部字段，非 wire 形）。
   * 视图以此区分「过渡加载」与「真空会话」（二者 status=replay + 零消息
   * 同形，缺此标记不可分）。
   */
  loading?: boolean
}

/** The empty model. */
export function emptyConversation(): ConversationModel {
  return { sessionId: null, status: 'idle', messages: [], annotations: [], annotationCount: 0, loading: false }
}

/** Roles the projection schema admits. */
const ROLES = new Set(['user', 'assistant', 'system'])

/** Narrow a projection message; undefined = malformed (caller annotates). */
function narrowMessage(raw: unknown): MessageVM | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  if (typeof record.id !== 'string' || record.id.length === 0) return undefined
  if (typeof record.role !== 'string' || !ROLES.has(record.role)) return undefined
  if (!Array.isArray(record.blocks)) return undefined
  const blocks: BlockVM[] = []
  for (const block of record.blocks) {
    if (block !== null && typeof block === 'object') {
      const b = block as Record<string, unknown>
      if (b.kind === 'text' && typeof b.text === 'string') {
        blocks.push({ kind: 'text', text: b.text })
        continue
      }
      if (b.kind === 'activity' && typeof b.label === 'string') {
        blocks.push(typeof b.status === 'string' ? { kind: 'activity', label: b.label, status: b.status } : { kind: 'activity', label: b.label })
        continue
      }
      // W-USE-3 T1：thinking-ready 分支（thinking-ready 休眠，缝位见
      // ThinkingBlockVM 注）。空串/缺字段不收——fail-closed 走注记回退（禁空
      // panel，工单 v1.1 ③）；signature 零拷（隔离钉，测试自证）。
      if (b.kind === 'thinking' && typeof b.text === 'string' && b.text.length > 0) {
        blocks.push({ kind: 'thinking', text: b.text })
        continue
      }
    }
    blocks.push({ kind: 'annotation', reason: `skipped unknown block kind: ${describe(block)}` })
  }
  return {
    id: record.id,
    role: record.role as MessageVM['role'],
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : null,
    blocks,
  }
}

/** Short human-safe description of an unexpected value for annotation reasons. */
function describe(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  const t = typeof value
  if (t === 'object') {
    const kind = (value as Record<string, unknown>).kind
    return typeof kind === 'string' ? `object(kind=${kind})` : 'object'
  }
  return t
}

/** Narrowed projection: renderable messages plus fail-closed skip reasons. */
interface NarrowedProjection {
  messages: MessageVM[]
  skipped: string[]
}

/** Narrow a full projection payload; undefined = malformed (caller annotates). */
function narrowProjection(projection: unknown): NarrowedProjection | undefined {
  if (projection === null || typeof projection !== 'object') return undefined
  const record = projection as Record<string, unknown>
  if (!Array.isArray(record.messages)) return undefined
  const messages: MessageVM[] = []
  const skipped: string[] = []
  let malformed = 0
  record.messages.forEach((raw, index) => {
    const message = narrowMessage(raw)
    if (message === undefined) {
      malformed += 1
      skipped.push(`skipped malformed message at #${index}: ${describe(raw)}`)
      return
    }
    messages.push(message)
  })
  if (malformed > 0) {
    const reason = `skipped ${malformed} malformed message(s)`
    skipped.push(reason)
    messages.push({
      id: `annotation-${record.messages.length}-${malformed}`,
      role: 'system',
      createdAt: null,
      blocks: [{ kind: 'annotation', reason }],
    })
  }
  return { messages, skipped }
}

const withAnnotations = (model: ConversationModel, reasons: string[]): ConversationModel => {
  if (reasons.length === 0) return model
  const annotations = [...model.annotations, ...reasons.map(reason => ({ reason }))]
  return { ...model, annotations, annotationCount: annotations.length }
}

/**
 * Build a model from a replay payload (`{projection}` envelope already
 * stripped by the connection) or a bare projection. Malformed inputs fail
 * closed to an empty, annotated model — never a throw.
 * @param payload - replay payload or projection object.
 * @returns the conversation model (status 'replay').
 */
export function modelFromProjection(payload: unknown): ConversationModel {
  const bare = payload !== null && typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).messages)
  const projection = bare ? payload : payload !== null && typeof payload === 'object'
    ? (payload as Record<string, unknown>).projection
    : undefined
  const narrowed = narrowProjection(projection)
  if (narrowed === undefined) {
    const base = emptyConversation()
    return withAnnotations({ ...base, status: 'replay' }, [`malformed projection payload: ${describe(bare ? payload : projection)}`])
  }
  const sessionId = projection !== null && typeof projection === 'object'
    && typeof (projection as Record<string, unknown>).sessionId === 'string'
    ? (projection as Record<string, unknown>).sessionId as string
    : null
  return withAnnotations({ ...emptyConversation(), status: 'replay', sessionId, messages: narrowed.messages }, narrowed.skipped)
}

/**
 * F6-PAGE: merge one paged replay result into the existing model (增量
 * merge——分页结果并入，不重灌). Messages are appended in page order with
 * id-dedupe (无重无漏); malformed inputs fail closed (annotate, never
 * throw); the walk progress face is derived from hasMore.
 * @param model - the current model (messages loaded so far).
 * @param payload - paged replay payload `{projection, hasMore?, nextPageToken?}`.
 * @returns the next model (status 'paging-walk').
 */
export function mergeProjectionPage(model: ConversationModel, payload: unknown): ConversationModel {
  const record = payload !== null && typeof payload === 'object' ? payload as Record<string, unknown> : undefined
  const narrowed = narrowProjection(record?.projection)
  const hasMore = record?.hasMore === true
  if (narrowed === undefined) {
    return withAnnotations(
      { ...model, status: 'paging-walk', paging: { loaded: model.messages.length, complete: !hasMore } },
      [`malformed projection page: ${describe(record?.projection)}`],
    )
  }
  // 无重：按 id 去重（页间可能交付重叠除；页内原序保留）。
  const seen = new Set(model.messages.map(message => message.id))
  const appended: MessageVM[] = []
  for (const message of narrowed.messages) {
    if (seen.has(message.id)) continue
    seen.add(message.id)
    appended.push(message)
  }
  // 注记收窄（record 为 undefined 时首链即短路面，`record?.projection !== null`
  // 已保守序；调用序上此处 record 恒在——疑面见 W-FC-5 分账登记）。
  // W-FC-5 修形：内联 cast 形（const 提取为运行时语句 minify 存活致 bundle
  // +4B，工单 §2-3 终判守卫 FAIL 救回改形——cast 擦除，字节中性）。
  const sessionId = (record as NonNullable<typeof record>)?.projection !== null && typeof (record as NonNullable<typeof record>).projection === 'object'
    && typeof ((record as NonNullable<typeof record>).projection as Record<string, unknown>).sessionId === 'string'
    ? ((record as NonNullable<typeof record>).projection as Record<string, unknown>).sessionId as string
    : model.sessionId
  const messages = appended.length > 0 ? [...model.messages, ...appended] : model.messages
  return withAnnotations(
    { ...model, status: 'paging-walk', sessionId, messages, paging: { loaded: messages.length, complete: !hasMore } },
    narrowed.skipped,
  )
}

/**
 * Apply one follow (SSE) event to the model. Unknown/malformed events are
 * skipped with an annotation; the model is never mutated in place.
 * @param model - current model.
 * @param event - carrier event (protocol passthrough shape).
 * @returns the next model.
 */
export function applyFollowEvent(model: ConversationModel, event: unknown): ConversationModel {
  if (event === null || typeof event !== 'object') {
    return withAnnotations(model, [`skipped malformed event: ${describe(event)}`])
  }
  const record = event as Record<string, unknown>
  const kind = record.kind
  if (typeof kind !== 'string') {
    return withAnnotations(model, [`skipped malformed event: ${describe(event)}`])
  }
  switch (kind) {
    case 'baseline':
    case 'replacement': {
      const narrowed = narrowProjection(record.projection)
      if (narrowed === undefined) {
        return withAnnotations(model, [`skipped ${kind} with malformed projection: ${describe(record.projection)}`])
      }
      const sessionId = (record.projection as Record<string, unknown> | null)?.sessionId
      // A baseline is a fresh authoritative state: prior annotations described
      // the superseded stream generation and clear with it. A replacement is a
      // same-generation delta: annotations accumulate.
      const fresh = kind === 'baseline'
      const prior = fresh ? [] : model.annotations
      return withAnnotations({
        ...model,
        status: 'live',
        messages: narrowed.messages,
        sessionId: typeof sessionId === 'string' ? sessionId : model.sessionId,
        annotations: prior,
        annotationCount: prior.length,
      }, narrowed.skipped)
    }
    case 'resetRequired': {
      const reason = typeof record.reason === 'string' ? record.reason : 'unspecified'
      return withAnnotations({ ...model, status: 'reset' }, [`resetRequired: ${reason}`])
    }
    case 'error': {
      const error = record.error
      const code = error !== null && typeof error === 'object' && typeof (error as Record<string, unknown>).code === 'string'
        ? (error as Record<string, unknown>).code as string
        : 'unknown'
      const message = error !== null && typeof error === 'object' && typeof (error as Record<string, unknown>).message === 'string'
        ? (error as Record<string, unknown>).message as string
        : 'unspecified error'
      // W-FC-2 修形 2（格 4/5）：follow 流内错形落 source='follow-stream'
      // ——本函数是流内唯一消费点（replay 侧走 controller errorFace，零
      // 标记），同码异义（流内 resourceLimit ∥ replay 429 分页行进）在
      // UI 可区分；connectionLost 合成形同被标记但 code 直通语义不变
      // （格 5：UI 零新标记、web-connection 零触碰）。
      return withAnnotations({ ...model, status: 'error', error: { code, message, source: 'follow-stream' } }, [`stream error: ${code}`])
    }
    case 'closed':
      return { ...model, status: 'closed' }
    default:
      return withAnnotations(model, [`skipped unknown event kind: ${kind}`])
  }
}
