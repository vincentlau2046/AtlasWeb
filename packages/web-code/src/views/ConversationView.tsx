import type { ReactNode } from 'react'
import { toolLabels } from './activityLabels'
import { ConversationToolTrail, type ConversationTool, type AgentHistoryAddress } from './ConversationToolTrail'
// T6-A Task 8: 会话主视图（纯展示层——SSR 可渲染）。ReplayView 与 LiveFollow
// 共此一体：同一模型（replay 加载 → follow 收敛），status 徽标区分。
// RF5：消息列表窗化只挂载可见窗（A2 起 = @tanstack/react-virtual 可测量
// 可变高 + 总跨度占位；SSR/测试注入 visibleRange 直证有界——回退路径仍走
// windowing 自算切片，冻结清单白名单域、仅 web-code 声明）。RF3：annotation
// 块/消息可见渲染。A2：目标消息定位（未挂载 → 滚到索引 → 测高后对齐）+
// data-search-target 标记与稳定 data-message-id 同行绑定。
// W-UI1 T2：Phosphor 具名导入（§技能出处表图标行锚）。
import { ArrowClockwise, Copy, GitBranch, GitFork, LinkSimple, PencilSimple, Quotes } from '@phosphor-icons/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { MarkdownText, Pill, TextShimmer, Tooltip, writeClipboard } from '@atlasweb/web-primitives'
import type { MarkdownLabels } from '@atlasweb/web-primitives'
import type { PendingAskEntry } from '../controller.ts'
import { AskCard } from './AskCard.tsx'
import { askDraftKey, forgetAskDraft } from './askDraft'
import type { BlockVM, ConversationModel, MessageVM } from '../projection.ts'
import { readAnchor, writeAnchor, type ReadingAnchor } from '../readingAnchor.ts'
import { computeVisibleRange, REPLAY_OVERSCAN, REPLAY_WINDOW_SIZE, type WindowRange } from '../windowing.ts'
import { AtlasWorkMark } from './brandMark.tsx'
import { ShareMenu } from './ShareMenu.tsx'

/** Read-only Code view markdown chrome. */
const MARKDOWN_LABELS: MarkdownLabels = {
  code: { copyLabel: '复制', copiedLabel: '已复制' },
  footnotes: '脚注',
}

/** Presentation props for the conversation view. */
export interface ConversationViewProps {
  sessionTitle?: string
  pendingAsks?: PendingAskEntry[]
  askDraftScope?: string
  askFeedback?: ReturnType<import('../controller').WebCodeController['askFeedback']['getSnapshot']>
  onContinueAsk?: () => void
  onAskAnswer?: (id: string, answers: Record<string, string>, annotations?: Record<string, Record<string, unknown>>) => void
  workspaceLabel?: string
  headerActions?: React.ReactNode
  resultAction?: React.ReactNode
  startPanel?: React.ReactNode
  conversation: ConversationModel
  sentGeneration?: number
  pendingTask?: { text: string; attachments?: { name: string }[] }
  /** Explicit window override (tests/SSR); default = virtualized window. */
  visibleRange?: WindowRange
  /** A2 定位目标消息 id（与 conversation.sessionId 绑定后由槽位装配传入）。 */
  targetMessageId?: string
  /** A2 目标代数：重复点同一命中重触发滚动。 */
  targetGeneration?: number
  /** A3 对齐偏移：目标行顶与容器顶的期望间距 px（锚恢复 ≠0；默认顶对齐）。 */
  targetOffsetPx?: number
  /** A3 恢复锚不可用（消息已不存在）：明示提示面，不静默跳位。 */
  anchorMissed?: boolean
  /** A3 锚持久化面（sessionStorage；null/缺省 = 不写）。 */
  anchorStorage?: Storage | null
  /** A4 手动重试（connectionLost「无法恢复可重试」面；缺省 = 不渲染按钮）。 */
  onRetry?: () => void
  /**
   * W-USE-2 T1（S1）：流式展示缓冲（controller `stream` 快照；null/缺省 =
   * 无在流回合）。in-flight assistant 行（缓冲文本 + 光标）——展示加速面，
   * 权威行仍由投影消息流承载（completed 后缓冲清、权威行接管）。
   */
  completing?: { turnId: string; text: string }
  streaming?: { turnId: string | null; text: string } | null
  /**
   * W-USE-3 T3（S3）：重新生成——同文新回合提交（既有 POST turn 通道，不
   * 截断历史）。缺省 = 零钮（只读宿主零回归，handler-optional 先例形）。
   */
  onRegenerate?: (text: string) => void
  /**
   * W-USE-3 T4（S4）：编辑预填——最后一条 user 消息 text 块串联送装配面
   * （Composer prefill 代际键控注入）。缺省 = 零钮（handler-optional 同族）。
   */
  onEditPrefill?: (text: string) => void
  onQuoteDraft?: (text: string) => void
  messageLink?: { workspaceId: string; sessionId: string }
  onForkAt?: (messageId: string) => void
  onForkEdit?: (messageId: string, text: string) => void
  onSideDraft?: (text: string, messageId: string, source: HTMLButtonElement) => void
  /**
   * W-USE-3 T3（S3）：回合在途面（装配面从 exec.queue 供——runningTurnId
   * 在场或队列非空）。streaming turnId（首 delta 起才有）之前的提交窗由本
   * 面补齐禁用判据（在途 = running ∥ queued）。
   */
  turnInFlight?: boolean
  /**
   * W-0139 卡 2：G2 会话持久态只读投影（session.model 历史事实 ref——装配面
   * controller.sessionModel resolved 形才供；null/缺席 = 不显示禁猜测；
   * P-T01 = 投影为历史事实非 resume 期预测）。
   */
  sessionModelRef?: string
  observedModelRefs?: string[]
  liveActivity?: ReactNode
  activityRecords?: ReadonlyMap<string, ConversationTool[]>
  openActivityFile?: (path: string, options?: { line?: number }) => void
  /**
   * W-SHARE-1（F4 回票 §5-8）：markdown 远端图渲染开关，转发 MarkdownText
   * `remoteImages`。缺省 true（live 语义零变）；静态导出传 false——导出件
   * 不得拉取远端子资源，图剥到 alt 文本兜底。
   */
  remoteImages?: boolean
}

/**
 * W-USE-2 T3（S4）：消息复制原文 = text 块 markdown 源，按序 '\n\n' 连接；
 * activity（UI 进度面）/annotation（系统注记面）不入原文。
 * @param message - the message row.
 * @returns the copyable source text ('' when no text blocks).
 */
export function messagePlainText(message: MessageVM): string {
  return message.blocks
    .filter((block): block is { kind: 'text'; text: string } => block.kind === 'text')
    .map(block => block.text)
    .join('\n\n')
}

/**
 * W-USE-2 T3（S4）：复制反馈窗口（已复制 显现时长 = 2s，工单验收字面；
 * primitives useClipboardCopy 固定 1s 不改共享面——本视图自有反馈窗）。
 * 写入走 primitives writeClipboard（async Clipboard API + execCommand 兜底）。
 * @param text - the exact message source text to copy.
 * @returns copied feedback state + copy callback.
 */
function useMessageCopy(text: string): { copied: boolean; onCopy: () => void } {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => { setCopied(false) }, 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const onCopy = useCallback(() => {
    if (copied) return
    void writeClipboard(text).then(ok => { if (ok) setCopied(true) })
  }, [copied, text])
  return { copied, onCopy }
}

/** Per-message copy control: icon-only 28×28 + aria-label + Tooltip + 2s 已复制 face. */
function CopyButton({ text }: { text: string }) {
  const { copied, onCopy } = useMessageCopy(text)
  return (
    <>
      <Tooltip label={copied ? '已复制' : '复制消息'} side='top' delayMs={200}>
        <button
          type='button'
          className='web-code-copy-btn'
          data-copy-message='true'
          data-copied={copied || undefined}
          aria-label={copied ? '已复制' : '复制消息'}
          onClick={onCopy}
        >
          <Copy size={16} aria-hidden='true' />
        </button>
      </Tooltip>
      {copied && <span className='web-code-copy-feedback' data-copy-feedback role='status'>已复制</span>}
    </>
  )
}

/**
 * W-USE-3 T3（S3）：重新生成动作钮——28×28 复制钮同族（hover/focus-visible
 * 显隐归 CSS）；tooltip 显文「历史保留，将追加新回合」（v1.1 建议 4，防
 * 「替换上次回答」误导）；运行中 disabled + aria-disabled（§2 降透明 0.38）。
 */
function RegenerateButton({ text, disabled, onRegenerate }: { text: string; disabled: boolean; onRegenerate: (text: string) => void }) {
  return (
    <Tooltip label='历史保留，将追加新回合' side='top' delayMs={200}>
      <button
        type='button'
        className='web-code-copy-btn web-code-regen-btn'
        data-regenerate='true'
        aria-label='重新生成：历史保留，将追加新回合'
        disabled={disabled}
        aria-disabled={disabled || undefined}
        onClick={() => { if (!disabled) onRegenerate(text) }}
      >
        <ArrowClockwise size={16} aria-hidden='true' />
      </button>
    </Tooltip>
  )
}

/** Regenerate affordance passed down to the matching message row (or undefined). */
interface RegenerateAffordance {
  text: string
  disabled: boolean
  onRegenerate: (text: string) => void
}

/** Edit-prefill affordance passed down to the matching message row (or undefined). */
interface EditAffordance {
  text: string
  onEditPrefill: (text: string) => void
  historical?: boolean
}

/**
 * W-USE-3 T4（S4 编辑预填，近似形）：编辑动作钮——复制钮同族；tooltip/aria
 * 双面诚实显文同 S3（真截断无引擎入口——T0-② 定谳，近似形不假装）。
 */
function EditButton({ text, onEditPrefill, historical }: EditAffordance) {
  const label = historical ? '修改这条消息并派生会话' : '编辑：历史保留，将追加新回合'
  return (
    <Tooltip label={label} side='top' delayMs={200}>
      <button
        type='button'
        className='web-code-copy-btn web-code-edit-btn'
        data-edit-prefill='true'
        aria-label={label}
        onClick={() => onEditPrefill(text)}
      >
        <PencilSimple size={16} aria-hidden='true' />
      </button>
    </Tooltip>
  )
}

/** Meta + body content of one message row. */
function MessageBody({ message, regenerate, edit, remoteImages, onQuoteDraft, messageLink, onSideDraft, onForkAt, tools, openActivityFile, agentHistory }: {
  message: MessageVM; regenerate?: RegenerateAffordance; edit?: EditAffordance; remoteImages?: boolean; onQuoteDraft?: (text: string) => void; messageLink?: ConversationViewProps['messageLink']; onSideDraft?: ConversationViewProps['onSideDraft']; onForkAt?: ConversationViewProps['onForkAt'];
  tools?: ConversationTool[]; openActivityFile?: ConversationViewProps['openActivityFile']; agentHistory?: AgentHistoryAddress
}) {
  const body = useRef<HTMLDivElement>(null)
  const [linkState, setLinkState] = useState<'copied' | 'failed'>()
  useEffect(() => {
    if (!linkState) return
    const timer = setTimeout(() => setLinkState(undefined), 2000)
    return () => clearTimeout(timer)
  }, [linkState])
  function copyLink() {
    if (!messageLink) return
    const url = new URL(window.location.pathname, window.location.origin)
    url.search = new URLSearchParams({ workspace: messageLink.workspaceId, session: messageLink.sessionId, message: message.id }).toString()
    void writeClipboard(url.toString()).then(copied => setLinkState(copied ? 'copied' : 'failed'))
  }
  if (internalOnly(message)) return null
  const toolTrail = tools?.length ? <ConversationToolTrail
    tools={tools} openFile={openActivityFile} history={agentHistory}
    commandAddress={messageLink && { ...messageLink, messageId: message.id }} /> : null
  if (toolTrail && message.blocks.every(block => block.kind === 'thinking' || block.kind === 'activity')) {
    return toolTrail
  }
  if (message.role === 'assistant' && message.blocks.some(b => b.kind === 'activity') &&
      message.blocks.every(b => b.kind === 'thinking' || (b.kind === 'activity' && !b.status))) {
    const activities = message.blocks.filter(b => b.kind === 'activity')
    const last = activities.at(-1)
    const title = last?.kind === 'activity' ? toolLabels.get(last.label) ?? '工具操作' : ''
    return <details className="activity-history" data-activity-group>
      <summary>执行活动 · {activities.length} 项　{title}</summary>
      {message.blocks.map((block, index) => <BlockRow key={index} block={block} />)}
    </details>
  }
  const copyText = messagePlainText(message)
  const quote = message.role === 'assistant' && !!copyText && onQuoteDraft
  function quotedText() {
    const selection = window.getSelection()
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : undefined
    const block = range && Array.from(body.current?.children ?? []).find(
      node => node.classList.contains('web-code-text') && node.contains(range.startContainer) && node.contains(range.endContainer),
    )
    const text = (block && selection?.toString().trim()) || copyText
    const limit = 6000
    const excerpt = text.slice(0, limit) + (text.length > limit ? '\n[后文已截断]' : '')
    return '引用 Atlas 回复\n\n' + excerpt.split('\n').map(line => '> ' + line).join('\n')
  }
  const raw = message.createdAt
  const time = raw ? new Date(/^\d{13}$/.test(raw) ? Number(raw) : raw) : null
  return (
    <>
      <div className='web-code-message-meta'>
        <strong>{{ user: '你', assistant: 'Atlas', system: '系统' }[message.role]}</strong>
        {time && Number.isFinite(time.getTime()) && (
          <time dateTime={time.toISOString()} title={time.toLocaleString()}>{time.toTimeString().slice(0, 5)}</time>
        )}
        <div className="web-code-message-actions">
          {messageLink && copyText.length > 0 && <Tooltip label="复制消息链接" side="top" delayMs={200}>
            <button type="button" className="web-code-message-link" aria-label="复制消息链接" onClick={copyLink}>
              <LinkSimple size={15} aria-hidden="true" />
            </button>
          </Tooltip>}
          {message.role === 'assistant' && copyText.length > 0 && onSideDraft &&
            <Tooltip label="在旁支会话提问" side="top" delayMs={200}>
              <button type="button" className="web-code-message-link" aria-label="在旁支会话提问"
                onMouseDown={event => event.preventDefault()}
                onClick={event => onSideDraft(quotedText(), message.id, event.currentTarget)}>
                <GitFork size={15} aria-hidden="true" />
              </button>
          </Tooltip>}
          {message.role === 'assistant' && copyText.length > 0 && onForkAt &&
            message.blocks.every(block => block.kind === 'text' || block.kind === 'thinking') &&
            /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(message.id) &&
            <Tooltip label="从此回复派生会话" side="top" delayMs={200}>
              <button type="button" className="web-code-message-link" aria-label="从此回复派生会话"
                onClick={() => onForkAt(message.id)}><GitBranch size={15} aria-hidden="true" /></button>
            </Tooltip>}
          {linkState && <span role="status">{linkState === 'copied' ? '链接已复制' : '无法复制链接'}</span>}
          {edit !== undefined && <EditButton {...edit} />}
          {regenerate !== undefined && <RegenerateButton text={regenerate.text} disabled={regenerate.disabled} onRegenerate={regenerate.onRegenerate} />}
          {quote && <Tooltip label="引用到输入草稿" side="top" delayMs={200}>
            <button type="button" className="web-code-copy-btn web-code-quote-btn" aria-label="引用到输入草稿"
              onMouseDown={event => event.preventDefault()} onClick={() => onQuoteDraft?.(quotedText())}>
              <Quotes size={16} aria-hidden="true" />
            </button>
          </Tooltip>}
          {copyText.length > 0 && <CopyButton text={copyText} />}
        </div>
      </div>
      <div className='web-code-message-body' ref={body}>
        {toolTrail}
        {message.blocks.map((block, index) => tools?.length && block.kind === 'activity'
          ? null : <BlockRow key={index} block={block} remoteImages={remoteImages} />)}
      </div>
    </>
  )
}

/** One message row (plain-list path). */
function MessageRow({ message, searchTarget = false, regenerate, edit, remoteImages, onQuoteDraft, messageLink, onSideDraft, onForkAt, tools, openActivityFile, agentHistory }: {
  message: MessageVM; searchTarget?: boolean; regenerate?: RegenerateAffordance; edit?: EditAffordance; remoteImages?: boolean; onQuoteDraft?: (text: string) => void; messageLink?: ConversationViewProps['messageLink']; onSideDraft?: ConversationViewProps['onSideDraft']; onForkAt?: ConversationViewProps['onForkAt'];
  tools?: ConversationTool[]; openActivityFile?: ConversationViewProps['openActivityFile']; agentHistory?: AgentHistoryAddress
}) {
  return (
    <div
      className='web-code-message'
      data-message-id={message.id}
      data-role={message.role}
      data-internal-marker={internalOnly(message) || undefined}
      data-search-target={searchTarget || undefined}
    >
      <MessageBody message={message} regenerate={regenerate} edit={edit} remoteImages={remoteImages} onQuoteDraft={onQuoteDraft} messageLink={messageLink} onSideDraft={onSideDraft} onForkAt={onForkAt} tools={tools} openActivityFile={openActivityFile} agentHistory={agentHistory} />
    </div>
  )
}

function internalOnly(message: MessageVM) {
  return message.blocks.length > 0 && message.blocks.every(block => block.kind === 'thinking')
}

/** One block row inside a message. */
// Keep message identity for search and reading anchors. Never merge across
// user text, warnings or an explicit target.
export function groupActivities(messages: MessageVM[], target?: string, activityRecords?: ReadonlyMap<string, ConversationTool[]>): MessageVM[] {
  const rows: MessageVM[] = []
  let group: MessageVM | undefined
  for (const message of messages) {
    if (message.id === target || activityRecords?.has(message.id) || message.role !== 'assistant' || !message.blocks.length ||
        !message.blocks.every(b => b.kind === 'thinking' || (b.kind === 'activity' && !b.status))) {
      rows.push(message)
      group = undefined
    } else if (group) group.blocks.push(...message.blocks)
    else {
      group = { ...message, blocks: [...message.blocks] }
      rows.push(group)
    }
  }
  return rows
}

function BlockRow({ block, remoteImages }: { block: BlockVM; remoteImages?: boolean }) {
  if (block.kind === 'text') return <div className='web-code-text'><MarkdownText text={block.text} labels={MARKDOWN_LABELS} remoteImages={remoteImages} /></div>
  if (block.kind === 'activity') {
    return (
      <div className='web-code-activity' data-activity>
        <Pill>{toolLabels.get(block.label) ?? block.label}</Pill>
        {block.status !== undefined && <span data-activity-status>{block.status}</span>}
      </div>
    )
  }
  if (block.kind === 'thinking') return null
  return (
    <div className='web-code-annotation' data-annotation role='note'>
      {block.reason}
    </div>
  )
}

/** The empty-conversation face (RF2；W-UI-1 T4 品牌化——AtlasWork 徽标 + 标题 +
 * 引导文案；标题句逐字保留，纯文本态无腿依赖。徽标呼吸 2s 归 CSS）。 */
function EmptyState({ status, startPanel }: { status: ConversationModel['status']; startPanel?: React.ReactNode }) {
  return (
    <div className='web-code-empty' data-empty-state data-start={startPanel ? '' : undefined}>
      <AtlasWorkMark className='web-code-empty-mark' />
      <div className='web-code-empty-title'>
        {startPanel ? '今天想完成什么任务？' : status === 'idle' ? '选择会话' : '此会话暂无消息'}
      </div>
      {startPanel ?? (status === 'idle' && (
        <div className='web-code-empty-hint'>从会话列表中选择要查看的记录。当前没有可用的新建入口。</div>
      ))}
    </div>
  )
}

/**
 * S5（0.1.8）：openSession 过渡加载面——replay 在途时替代空态（避免把
 * 「加载中」误述为「会话没有消息」）。三行 shimmer 占位（定高防 CLS）。
 * 仅 conversation.loading === true 且零消息时在场；缺省照旧 EmptyState。
 */
function LoadingState() {
  return (
    <div data-loading='true' role='status' aria-label='会话加载中'>
      {[0, 1, 2].map(row => (
        <div key={row} className='web-code-loading-row'>
          <TextShimmer active>加载中…</TextShimmer>
        </div>
      ))}
    </div>
  )
}

/**
 * A3: the anchor for the current reading position — the topmost row whose
 * bottom is still below the container top, plus its SIGNED px gap from the
 * row top to the container top（负值 = 锚行顶在容器顶上方，行跨视口顶；
 * clamp 到 0 会让长行中段刷新跳回行首——reviewer Fix 4）。
 */
function currentAnchor(container: HTMLElement): ReadingAnchor | null {
  const containerTop = container.getBoundingClientRect().top
  for (const row of container.querySelectorAll<HTMLElement>('[data-message-id]')) {
    const rect = row.getBoundingClientRect()
    if (rect.bottom > containerTop + 1) {
      const id = row.getAttribute('data-message-id')
      if (id !== null && id.length > 0) {
        return { messageId: id, offsetPx: Math.round(rect.top - containerTop) }
      }
    }
  }
  return null
}

/**
 * The conversation main panel: header (session identity + connection status),
 * then the windowed transcript.
 * @param props - the conversation model + optional explicit window + target.
 * @returns the panel markup.
 */
const retiredAskStates = new Set(['consumed', 'closed', 'eof', 'channelError', 'cancelled', 'unconfirmed'])

export function ConversationView(props: ConversationViewProps) {
  const askReceipt = props.askFeedback
  const { anchorStorage: askStorage, askDraftScope } = props
  useEffect(() => {
    if (askReceipt?.id && askReceipt.status && retiredAskStates.has(askReceipt.status)) {
      forgetAskDraft(askStorage, askDraftKey(askDraftScope, askReceipt.id))
    }
  }, [askDraftScope, askStorage, askReceipt?.id, askReceipt?.status])
  const messages = useMemo(() => groupActivities(props.conversation.messages, props.targetMessageId, props.activityRecords),
    [props.conversation.messages, props.targetMessageId, props.activityRecords])
  const agentTurns = useMemo(() => {
    const result = new Map<string, AgentHistoryAddress>()
    const target = props.messageLink
    if (!target || !props.activityRecords) return result
    let userMessageId: string | undefined
    for (const row of messages) {
      if (row.role === 'user' && messagePlainText(row)) userMessageId = row.id
      if (userMessageId && props.activityRecords.get(row.id)?.some(tool => tool.name === 'Agent')) {
        result.set(row.id, { ...target, userMessageId })
      }
    }
    return result
  }, [messages, props.activityRecords, props.messageLink])

  const conversation = { ...props.conversation, messages }
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const tailRef = useRef<HTMLDivElement | null>(null)
  const lastRead = useRef<ReadingAnchor | null>(null)
  const [awayFromTail, setAwayFromTail] = useState(false)
  const [scrollTop, setScrollTop] = useState(0)
  const pinnedToTail = useRef(true)
  const alignedRef = useRef<string>('')
  const total = conversation.messages.length

  // A2：可测量可变高 + 总跨度占位（hook 无条件调用——无滚动元素（SSR/
  // 首帧）或显式 visibleRange（测试/SSR 覆盖）时回退自算切片）。
  const virtualizer = useVirtualizer({
    count: total,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 64,
    overscan: REPLAY_OVERSCAN,
    getItemKey: index => conversation.messages[index]?.id ?? `idx-${index}`,
  })

  // Keep the tail visible while the stream appends and the reader is at the
  // tail; rerun when the virtualized list takes over (full-span placeholder
  // replaces the fallback slice height). W-USE-2 T1：流式文本增长同样触发
  // 尾钉（每 delta 重钉，读者上滚即让位）。
  const streaming = props.streaming ?? null
  const assistantTail = useMemo(() => {
    const messages = props.conversation.messages
    const parts: string[] = []
    for (let index = messages.length - 1; index >= Math.max(0, messages.length - 24); index--) {
      const row = messages[index]!
      if (row.role === 'user') break
      if (row.role === 'assistant') {
        const text = messagePlainText(row)
        if (text) parts.unshift(text)
      }
    }
    return { parts, joined: parts.join('').trim() }
  }, [props.conversation.messages])
  const alreadyRecorded = (text: string) => {
    const observed = text.trim()
    return observed.length > 0 && (assistantTail.parts.some(part => part.trim().startsWith(observed)) || assistantTail.joined.endsWith(observed))
  }
  const shownLive = streaming && !alreadyRecorded(streaming.text) ? streaming : null
  const completing = props.completing && !alreadyRecorded(props.completing.text) ? props.completing : null
  const handoffKey = props.completing && JSON.stringify([conversation.sessionId, props.completing.turnId])
  const [recordedHandoff, setRecordedHandoff] = useState<string>()
  const [slowHandoff, setSlowHandoff] = useState<string>()
  useLayoutEffect(() => {
    if (handoffKey && !completing) setRecordedHandoff(handoffKey)
  }, [handoffKey, completing])
  const shownCompleting = handoffKey !== recordedHandoff && completing?.turnId !== shownLive?.turnId ? completing : null
  useEffect(() => {
    if (!shownCompleting) return
    const timer = setTimeout(() => setSlowHandoff(handoffKey), 3000)
    return () => clearTimeout(timer)
  }, [handoffKey, shownCompleting])
  // W-USE-3 T3（S3）：重新生成作用面 = 最后一条 user 消息（尾序扫描）；在途
  // 回合（流式缓冲 turnId 在场）禁用。handler 缺席 = 零钮（只读宿主）。
  const regenerate = props.onRegenerate
  const editPrefill = props.onEditPrefill
  const turnRunning = streaming?.turnId != null || props.turnInFlight === true
  let lastUserId: string | undefined
  if (regenerate !== undefined || editPrefill !== undefined) {
    for (let i = conversation.messages.length - 1; i >= 0; i -= 1) {
      const message = conversation.messages[i]
      if (message?.role === 'user') {
        lastUserId = message.id
        break
      }
    }
  }
  const regenerateFor = (message: MessageVM): RegenerateAffordance | undefined => (
    regenerate !== undefined && message.id === lastUserId
      ? { text: messagePlainText(message), disabled: turnRunning, onRegenerate: regenerate }
      : undefined
  )
  const historicalAnchors = useMemo(() => {
    const anchors = new Map<string, string>()
    if (!props.onForkEdit) return anchors
    let previous: string | undefined
    for (const row of props.conversation.messages) {
      if (row.role === 'assistant' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id) &&
          row.blocks.some(block => block.kind === 'text' && block.text.trim()) &&
          row.blocks.every(block => block.kind === 'text' || block.kind === 'thinking')) previous = row.id
      if (row.role === 'user' && previous && messagePlainText(row).trim()) anchors.set(row.id, previous)
    }
    return anchors
  }, [props.conversation.messages, props.onForkEdit])
  const editFor = (message: MessageVM): EditAffordance | undefined => {
    const anchor = historicalAnchors.get(message.id)
    if (anchor && props.onForkEdit) {
      return { text: messagePlainText(message), historical: true, onEditPrefill: text => props.onForkEdit?.(anchor, text) }
    }
    if (editPrefill !== undefined && message.id === lastUserId) return { text: messagePlainText(message), onEditPrefill: editPrefill }
  }
  useLayoutEffect(() => {
    pinnedToTail.current = true
    setAwayFromTail(false)
  }, [conversation.sessionId, props.sentGeneration])
  useEffect(() => {
    const element = scrollRef.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (pinnedToTail.current) element.scrollTop = element.scrollHeight
    })
    observer.observe(element)
    if (tailRef.current) observer.observe(tailRef.current)
    return () => observer.disconnect()
  }, [])
  const listHeight = virtualizer.getTotalSize()
  const virtualItems = virtualizer.getVirtualItems()
  const virtualized = props.visibleRange === undefined && virtualItems.length > 0
  useLayoutEffect(() => {
    const element = scrollRef.current
    /* v8 ignore next -- the ref is always attached by effect time: the scroll container renders unconditionally. */
    if (element === null || !pinnedToTail.current) return
    element.scrollTop = element.scrollHeight
  }, [conversation.messages, virtualized, streaming?.text, shownCompleting?.text, listHeight, props.sentGeneration])

  // A2 定位：目标未挂载 → 滚到索引 → 测高收敛对齐（每帧实测 gap，未达
  // 目标偏移继续修正——估高/虚拟化测高多帧才能稳定，单次双 RAF 修正可被
  // baseline 换 messages 数组取消后同 key 跳过，留下未对齐的落点）。
  // 目标不在当前模型 → A3 明示回退（A2 no-op）。
  useEffect(() => {
    const targetId = props.targetMessageId
    if (targetId === undefined) return
    const key = `${targetId}:${props.targetGeneration ?? 0}`
    if (alignedRef.current === key) return
    const index = conversation.messages.findIndex(message => message.id === targetId)
    if (index < 0) return
    const element = scrollRef.current
    if (element === null) return
    pinnedToTail.current = false
    virtualizer.scrollToIndex(index, { align: 'start' })
    const targetOffset = props.targetOffsetPx ?? 0
    const escaped = CSS.escape(targetId)
    let frames = 0
    let aligned = false
    let raf = requestAnimationFrame(function step() {
      // 双检：目标元素已被换会话卸载 → 本轮对齐作废（不写 alignedRef）。
      const row = element.querySelector(`[data-message-id="${escaped}"]`)
      if (row === null) return
      const gap = row.getBoundingClientRect().top - element.getBoundingClientRect().top
      // 收敛判据：行顶落在容器顶 + targetOffset 处（±1px）；帧预算 30 防
      // 虚拟化抖动死循环。
      if (Math.abs(gap - targetOffset) > 1 && frames < 30) {
        frames += 1
        element.scrollTop += gap - targetOffset
        raf = requestAnimationFrame(step)
        return
      }
      aligned = true
      alignedRef.current = key
    })
    return () => {
      cancelAnimationFrame(raf)
      // 未收敛即被取消（新目标/换会话打断）：清 key 允许下一次 effect 重对齐。
      if (!aligned) alignedRef.current = ''
    }
  }, [props.targetMessageId, props.targetGeneration, props.targetOffsetPx, conversation.messages, virtualizer])

  const anchorStorage = props.anchorStorage
  const sessionId = conversation.sessionId
  useEffect(() => {
    if (!anchorStorage || !sessionId || total === 0) return
    const timer = setTimeout(() => {
      const element = scrollRef.current
      if (element) writeAnchor(anchorStorage, 'main', sessionId, pinnedToTail.current ? null : currentAnchor(element))
    }, 180)
    return () => clearTimeout(timer)
  }, [scrollTop, sessionId, total, anchorStorage])
  useLayoutEffect(() => {
    if (!anchorStorage || !sessionId) return
    lastRead.current = readAnchor(anchorStorage, 'main', sessionId)
    const flush = () => writeAnchor(anchorStorage, 'main', sessionId, lastRead.current)
    window.addEventListener('pagehide', flush, true)
    return () => {
      window.removeEventListener('pagehide', flush, true)
      flush()
    }
  }, [anchorStorage, sessionId])

  const range = props.visibleRange ?? computeVisibleRange(
    total, scrollTop, 600, 64, { size: REPLAY_WINDOW_SIZE, overscan: REPLAY_OVERSCAN },
  )
  return (
    <div className='web-code-conversation' data-conversation>
      <div className='web-code-conversation-header' data-conversation-header>
        <div className="session-identity">
          {props.workspaceLabel && <small>{props.workspaceLabel}</small>}
          <strong className="web-code-session-title">{props.sessionTitle || props.pendingTask?.text || (conversation.status === 'idle' ? (props.startPanel ? '新会话' : '会话记录') : '未命名会话')}</strong>
        </div>
        {props.sessionModelRef !== undefined && <span className='web-code-session-model' data-session-model={props.sessionModelRef} title={props.observedModelRefs?.length ? '实际运行 · ' + props.observedModelRefs.join('、') : props.sessionModelRef}>{props.sessionModelRef}</span>}
        <span data-conn-status={conversation.status}>{{
          idle: '待选择', live: '已连接', replay: props.pendingTask ? '任务已提交' : '正在加载', 'paging-walk': '加载历史',
          reconnecting: '重新连接中', reset: '正在恢复', closed: '连接已关闭', error: '连接异常',
        }[conversation.status]}</span>
        {conversation.error !== undefined && (
          <details data-conn-error>
            <summary>{conversation.error.code === 'cursorExpired' ? '历史记录已更新' : '连接详情'}</summary>
            {conversation.error.code} · {conversation.error.message}
          </details>
        )}
        {conversation.error?.code === 'connectionLost' && props.onRetry !== undefined && (
          <button type='button' data-conn-retry onClick={props.onRetry}>重试</button>
        )}
        {/* F6-PAGE 格 4：cursorExpired 显性（换基线重载入口——经 controller.retry()
            重开当前会话，全量首试→分页行进自新 cursor 起，禁静默丢内容）。 */}
        {conversation.error?.code === 'cursorExpired' && props.onRetry !== undefined && (
          <button type='button' data-conn-retry data-conn-retry-kind='cursorExpired' onClick={props.onRetry}>重新加载</button>
        )}
        {/* W-FC-2 修形 2（格 4/5，收窄形）：follow 流内引擎错形 source 分面——
            同码异义（流内 resourceLimit ∥ replay 429 分页行进）显性区分
            （label/code 可见 + Reload 处置入口，cursorExpired 先例形）。
            connectionLost 保持既有 Retry 直通面（格 5 零新标记）、cursorExpired
            既有 Reload 分面优先（不双渲）；replay 侧（无 source）零回归。 */}
        {conversation.error?.source === 'follow-stream'
          && conversation.error.code !== 'connectionLost'
          && conversation.error.code !== 'cursorExpired' && (
          <div className='web-code-stream-error' data-stream-error={conversation.error.code} role='alert'>
            实时消息中断
            {props.onRetry !== undefined && (
              <button type='button' data-conn-retry-kind='follow-stream' onClick={props.onRetry}>重新加载</button>
            )}
          </div>
        )}
        {/* F6-PAGE 格 1：超帽分页行进进度面（行进中可见，行进完 follow 接管即隐）。 */}
        {conversation.status === 'paging-walk' && (
          <div className='web-code-paging-progress' data-paging-progress role='status'>
            正在加载更早的消息…
            {conversation.paging !== undefined && <span data-paging-loaded={conversation.paging.loaded} />}
          </div>
        )}
        {props.anchorMissed === true && (
          <div className='web-code-anchor-missed' data-anchor-missed role='status'>
            上次阅读位置已失效，已恢复到可用位置。
          </div>
        )}
        {/* W-SHARE-1 T3：header share 入口（自足零 handler 形——组件自持
            conversation；禁用形内蕴：空会话 ∥ paging-walk ∥ replay）。 */}
        {props.headerActions}
        {!props.startPanel && <ShareMenu conversation={conversation} />}
      </div>
      <div
        ref={scrollRef}
        className='web-code-transcript'
        data-transcript
        onScroll={event => {
          const element = event.currentTarget
          pinnedToTail.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40
          if (total > 0) lastRead.current = pinnedToTail.current ? null : currentAnchor(element)
          setAwayFromTail(!pinnedToTail.current)
          setScrollTop(element.scrollTop)
        }}
      >
        {total === 0 && props.pendingTask && (
          <div className="web-code-message" data-role="user" data-pending-task>
            <div className="web-code-message-meta"><strong>你</strong></div>
            <div className="web-code-message-body">{props.pendingTask.text}</div>
            {props.pendingTask.attachments?.map((file, index) => <div key={index}>{file.name}</div>)}
          </div>
        )}
        {total === 0 && !props.pendingTask && (conversation.loading === true
          ? <LoadingState />
          : <EmptyState status={conversation.status} startPanel={props.startPanel} />)}
        {total > 0 && virtualized && (
          <div
            className='web-code-transcript-list'
            data-transcript-list
            style={{ height: virtualizer.getTotalSize(), position: 'relative', width: '100%' }}
          >
            {virtualItems.map(item => {
              const message = conversation.messages[item.index]
              if (message === undefined) return null
              return (
                <div
                  key={message.id}
                  ref={virtualizer.measureElement}
                  data-index={item.index}
                  className='web-code-message'
                  data-message-id={message.id}
                  data-role={message.role}
                  data-internal-marker={internalOnly(message) || undefined}
                  data-search-target={message.id === props.targetMessageId || undefined}
                  style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)` }}
                >
                  <MessageBody message={message} regenerate={regenerateFor(message)} edit={editFor(message)} remoteImages={props.remoteImages} onQuoteDraft={props.onQuoteDraft} messageLink={props.messageLink} onSideDraft={props.onSideDraft} onForkAt={props.onForkAt} tools={props.activityRecords?.get(message.id)} openActivityFile={props.openActivityFile} agentHistory={agentTurns.get(message.id)} />
                </div>
              )
            })}
          </div>
        )}
        {total > 0 && !virtualized && (
          conversation.messages.slice(range.start, range.end).map(message => (
            <MessageRow key={message.id} message={message} searchTarget={message.id === props.targetMessageId} regenerate={regenerateFor(message)} edit={editFor(message)} remoteImages={props.remoteImages} onQuoteDraft={props.onQuoteDraft} messageLink={props.messageLink} onSideDraft={props.onSideDraft} onForkAt={props.onForkAt} tools={props.activityRecords?.get(message.id)} openActivityFile={props.openActivityFile} agentHistory={agentTurns.get(message.id)} />
          ))
        )}
        {/* W-USE-2 T1（S1）：in-flight assistant 行——展示加速缓冲 + 光标。
            纯文本 pre-wrap（半截 markdown 不中途渲染，completed 后权威行以
            MarkdownText 接管排版）；光标装饰面 aria-hidden（§2 a11y：流式
            追加不逐字进读屏；turn.completed 播报归 app 级 status 区）。 */}
        <div className="transcript-tail" ref={tailRef}>
          {shownCompleting && <div className="web-code-message web-code-stream-row"
            data-stream-handoff={shownCompleting.turnId} data-role="assistant">
            <div className="web-code-message-body">{shownCompleting.text}</div>
            {slowHandoff === handoffKey && <div className="transcript-sync" role="status">
              正在同步会话记录
              {props.onRetry && <button type="button" onClick={props.onRetry}>重新同步</button>}
            </div>}
          </div>}
          {props.liveActivity}
          {shownLive && (
            <div className="web-code-message web-code-stream-row" data-stream-row="true" data-role="assistant">
              <div className="web-code-message-body">
                {shownLive.text}
                <span className="web-code-stream-cursor" data-stream-cursor="true" aria-hidden="true" />
              </div>
            </div>
          )}
          {props.resultAction}
        </div>
      </div>
      {(props.askFeedback?.offline || props.askFeedback?.status) && (
        <div className="question-feedback" role="status" data-ask-feedback>
          {props.askFeedback.offline ? '暂时无法核实提问，正在重新连接…' : props.askFeedback.status && ({
            sending: '正在提交回答…', submitted: '回答已提交', consumed: '引擎已接收回答',
            closed: '提问已中断，原请求已失效。', eof: '引擎的提问输入已关闭。',
            channelError: '提问通道发生故障。', cancelled: '回合已停止，原提问已失效。',
            unconfirmed: '回答已提交，进程结束前未收到引擎回执。',
            unknown: '暂时无法确认回答状态，正在核实。请勿重复提交。',
            invalid: '回答格式有误，请检查后再提交。', unavailable: '当前提问不可用，请核实会话状态。'
          })[props.askFeedback.status]}
          {!props.askFeedback.offline && ['closed', 'eof', 'channelError', 'cancelled', 'unconfirmed', 'unavailable'].includes(props.askFeedback.status ?? '') &&
            <button type="button" onClick={props.onContinueAsk}>继续对话</button>}
        </div>
      )}
      {(props.pendingAsks?.length ?? 0) > 0 && (
        <div data-ask-cards>
          {props.pendingAsks!.map(entry => (
            <AskCard key={entry.askId} entry={entry}
              draftKey={askDraftKey(askDraftScope, entry.askId)} draftStorage={askStorage}
              disabled={props.askFeedback?.offline || props.askFeedback?.status === 'sending' ||
                (props.askFeedback?.id === entry.askId && props.askFeedback.status !== 'invalid')} onAnswer={(answers, annotations) => props.onAskAnswer?.(entry.askId, answers, annotations)} />
          ))}
        </div>
      )}
      {awayFromTail && total > 0 && (
        <button className="jump-latest" type="button" onClick={() => {
          const element = scrollRef.current
          if (!element) return
          pinnedToTail.current = true
          lastRead.current = null
          element.scrollTop = element.scrollHeight
          setAwayFromTail(false)
        }}>↓ 回到最新</button>
      )}
    </div>
  )
}
