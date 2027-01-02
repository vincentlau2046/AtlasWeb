import { CheckpointPanel } from './CheckpointPanel'
import { ChangesPanel, SessionContextPanel } from './ProjectContextPanels'
import { LineReviews, useLineReviews, type LineReview } from './LineReviews'
import { PatchView, type ReviewSelection } from './PatchView'
import { WorkspaceFiles, WorkspaceGit } from './WorkspaceFiles'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ConversationModel } from '../projection.ts'

export interface DeliverablesCardProps {
  conversation: ConversationModel
  workspace?: string | null
  revision?: string
  reconnecting?: boolean
  tasks?: React.ReactNode
  contextRevision?: number
  request?: { source: HTMLButtonElement; turn?: { turnId?: string } }
  onClose?: () => void
  onReport?: (report?: Delivery) => void
  onReviewDraft?: (draft: string) => void
  onUseReview?: (review: LineReview) => void
  openFile?: (path: string) => void
}

/** Summary excerpt cap（尾部截取，避免长终端文本撑爆卡面）。 */
const SUMMARY_TAIL_CHARS = 240

const labels = { added: '新建', modified: '修改', deleted: '删除' }
export type Turn = {
  snapshotId?: string
  requested?: string[]
  outcome?: 'completed' | 'failed' | 'cancelled'
  turnId?: string
  started: number
  ended: number
  changes: { path: string; kind: keyof typeof labels; patch?: string; afterHash?: string }[]
  limited: boolean
  unavailable?: boolean
}

function TurnChanges({ turn, openFile, onReviewDraft, onSaveReview, focusChange }: {
  turn: Turn; openFile?: (path: string) => void; onReviewDraft?: (draft: string) => void
  focusChange?: string
  onSaveReview?: (selection: ReviewSelection & { path: string; snapshotId: string }) => Promise<void>
}) {
  const target = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (!focusChange || !target.current) return
    const details = target.current
    details.open = true
    details.querySelector('summary')?.focus()
  }, [focusChange])
  return (
    <section className="delivery-turn">
      <strong>{new Date(turn.started).toLocaleString('zh-CN')} – {new Date(turn.ended).toLocaleTimeString('zh-CN')}</strong>
      {turn.unavailable && <p>本轮未能采集文件差异。</p>}
      {turn.limited && <p>部分文件或差异超出显示范围。</p>}
      {!turn.unavailable && !turn.limited && !turn.changes.length && <p>本轮未检测到可展示的文本变化。</p>}
      {turn.changes.map(change => (
        <details key={change.path} ref={change.path === focusChange ? target : undefined} data-delivery-kind={change.kind}>
          <summary><b>{labels[change.kind]}</b> {change.path}</summary>
          {change.kind !== 'deleted' && openFile &&
            <button type="button" onClick={() => openFile(change.path)}>查看当前文件</button>}
          {change.patch
            ? <PatchView patch={change.patch} review={onReviewDraft || onSaveReview
              ? { path: change.path, capturedAt: turn.ended, onDraft: onReviewDraft,
                  onSave: turn.snapshotId && change.afterHash && onSaveReview
                    ? selection => onSaveReview({ ...selection, path: change.path, snapshotId: turn.snapshotId! }) : undefined,
                } : undefined} />
            : <p>无法生成完整差异。</p>}
        </details>
      ))}
    </section>
  )
}

export type Delivery = {
  engineTurn?: { state: 'completed' | 'failed' | 'unknown'; turnId?: string }
  interruptions?: { questions: number; plans: number }
  turns?: Turn[]
  edits: { path: string; before: string; after: string; truncated: boolean }[]
  checks: { command: string; exitCode: number }[]
  tools?: { name: string; outcome: 'reported' | 'error' | 'unknown' }[]
  limited: boolean
}

// Measure the workbench after the sidebar takes its share. Resizing must
// never overwrite the user's preferred width or remount an in-progress edit.
export function detailLayout(available: number, preferred: number, wide: boolean) {
  const room = available - 480
  return { overlay: wide || room < 340, width: Math.max(340, Math.min(preferred, room)) }
}

export function DeliverablesCard({ onReport, onReviewDraft, onUseReview, conversation, workspace, revision, reconnecting, openFile, request, onClose, tasks, contextRevision }: DeliverablesCardProps) {
  const panel = useRef<HTMLDialogElement>(null)
  const layoutFocus = useRef<{ request: DeliverablesCardProps['request']; control: HTMLElement }>()
  const [available, setAvailable] = useState(0)
  const expanded = !!request
  const [tab, setTab] = useState<'tasks' | 'files' | 'delivery' | 'git' | 'attachments'>('delivery')
  const [attachments, setAttachments] = useState<{ id: string; files: { name: string; path: string; size: number; state: string }[] }[]>()
  const [attachmentError, setAttachmentError] = useState(false)
  const [selectedTurn, setSelectedTurn] = useState<number>()
  const [focusChange, setFocusChange] = useState<string>()
  const [wide, setWide] = useState(false)
  const [preferred, setPreferred] = useState(420)
  const { overlay, width } = detailLayout(available, preferred, wide)
  const present = conversation.messages.length > 0 || !!workspace
  useEffect(() => {
    const parent = panel.current?.parentElement
    if (!parent) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAvailable(entry.contentRect.width)
    })
    observer.observe(parent)
    return () => observer.disconnect()
  }, [present])
  useEffect(() => {
    if (request?.turn) {
      setTab('delivery')
      setSelectedTurn(undefined)
      setFocusChange(undefined)
      panel.current?.scrollTo(0, 0)
    }
    if (!request) setWide(false)
  }, [request])
  useLayoutEffect(() => {
    const element = panel.current
    const previous = layoutFocus.current
    layoutFocus.current = undefined
    if (!element || !request || !available) return
    if (overlay) element.showModal()
    else element.show()
    const control = previous?.request === request && element.contains(previous.control)
      && previous.control.getClientRects().length ? previous.control
      : element.querySelector<HTMLElement>('[data-details-close]')
    control?.focus({ preventScroll: true })
    return () => {
      const focused = element.ownerDocument.activeElement
      if (focused instanceof HTMLElement && element.contains(focused)) {
        layoutFocus.current = { request, control: focused }
      }
      element.close()
      if (request.source.isConnected) request.source.focus({ preventScroll: true })
    }
  }, [request, overlay, available > 0, present])
  const [report, setReport] = useState<Delivery>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const id = conversation.sessionId
  const reviews = useLineReviews(workspace, id, expanded && !!onUseReview, revision)
  const ready = conversation.messages.length > 0
  useEffect(() => {
    if (!id || !workspace || !ready || reconnecting) return
    const abort = new AbortController()
    setFailed(false)
    setReport(undefined)
    onReport?.(undefined)
    const query = new URLSearchParams({ workspaceId: workspace, sessionId: id })
    void fetch('/execution/delivery?' + query, { signal: abort.signal, cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error('unavailable')
        const data = await res.json()
        if (!abort.signal.aborted) { setReport(data); onReport?.(data) }
      }).catch(() => { if (!abort.signal.aborted) setFailed(true) })
    return () => abort.abort()
  }, [id, workspace, revision, ready, reconnecting, retry])
  useEffect(() => {
    if (!expanded || tab !== 'attachments' || !id || !workspace) return
    const abort = new AbortController()
    setAttachments(undefined)
    setAttachmentError(false)
    const query = new URLSearchParams({ workspaceId: workspace, sessionId: id })
    void fetch('/execution/attachments?' + query, { signal: abort.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!abort.signal.aborted) setAttachments(data)
      }).catch(() => { if (!abort.signal.aborted) setAttachmentError(true) })
    return () => abort.abort()
  }, [id, workspace, expanded, tab, revision, retry])
  if (!present) return null
  let activityCount = 0
  let lastAssistantText: string | null = null
  for (const message of conversation.messages) {
    for (const block of message.blocks) {
      if (block.kind === 'activity') activityCount += 1
      if (message.role === 'assistant' && block.kind === 'text' && block.text.trim().length > 0) {
        lastAssistantText = block.text
      }
    }
  }
  const summary = lastAssistantText === null
    ? null
    : lastAssistantText.length > SUMMARY_TAIL_CHARS
      ? '…' + lastAssistantText.slice(-SUMMARY_TAIL_CHARS)
      : lastAssistantText
  const paths = new Set(report?.edits.map(e => e.path))
  const turns = report?.turns ?? []
  const latest = report?.checks.at(-1)
  const targetTurn = request?.turn
  const matchingTurn = targetTurn?.turnId ? turns.find(turn => turn.turnId === targetTurn.turnId) : undefined
  const reviewTurn = (entry: LineReview) => entry.resultSnapshotId && turns.find(turn =>
    turn.snapshotId === entry.resultSnapshotId && turn.changes.some(change => change.path === entry.path && change.afterHash === entry.after))
  const historySelection = turns.find(turn => turn.started === selectedTurn)
  const currentTurn = historySelection ?? (targetTurn ? matchingTurn : turns[0])
  const engineTurn = report?.engineTurn
  const worktree = tab === 'files' || tab === 'git'
  const delivery = tab === 'delivery' || tab === 'attachments'
  return (
    <dialog ref={panel} id="workbench-details" aria-label={workspace ? '任务与交付' : '会话摘要'}
      className="web-code-deliverables" data-overlay={overlay || undefined} data-wide={wide || undefined}
      style={{ '--file-panel-width': width + 'px' } as React.CSSProperties} data-deliverables data-session-id={id}
      onCancel={event => { event.preventDefault(); onClose?.() }}
      onKeyDown={event => {
        if (!overlay && event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          onClose?.()
        }
      }}>
      <header className="detail-header">
        <div>
          <strong>{workspace ? '任务与交付' : '会话摘要'}</strong>
          {available >= 820 && <button type="button" onClick={() => setWide(value => !value)}>{wide ? '还原' : '最大化'}</button>}
          <button type="button" data-details-close onClick={onClose}>返回会话</button>
        </div>
        {workspace && <div role="group" aria-label="工作台视图" className="detail-tabs">
          <button data-panel-tab="tasks" aria-pressed={tab === 'tasks'} onClick={() => setTab('tasks')}>任务</button>
          <button data-panel-tab="delivery" aria-pressed={delivery} onClick={() => setTab('delivery')}>交付</button>
          <button data-panel-tab="workspace" aria-pressed={worktree} onClick={() => setTab('files')}>工作区</button>
        </div>}
      </header>
      <div hidden={tab !== 'tasks'}>
        {tasks || <p>{id ? '暂无可显示的任务。' : '发起会话后可查看任务。'}</p>}
      </div>
      {workspace && delivery && <div className="file-actions">
        <button aria-pressed={tab === 'delivery'} onClick={() => setTab('delivery')}>本轮与历史</button>
        <button aria-pressed={tab === 'attachments'} onClick={() => setTab('attachments')}>附件</button>
      </div>}
      {workspace && worktree && <div className="file-actions">
        <button aria-pressed={tab === 'files'} onClick={() => setTab('files')}>文件</button>
        <button aria-pressed={tab === 'git'} onClick={() => setTab('git')}>Git 状态</button>
      </div>}
      {workspace && id && contextRevision !== undefined && <div hidden={!worktree} className="workspace-tools">
        <ChangesPanel workspaceId={workspace} revision={contextRevision} />
        <CheckpointPanel workspaceId={workspace} revision={contextRevision} />
        <SessionContextPanel workspaceId={workspace} sessionId={id} revision={contextRevision} />
      </div>}
      {expanded && workspace && tab === 'files' && <WorkspaceFiles workspace={workspace} revision={revision} openFile={openFile} />}
      {expanded && workspace && tab === 'git' && <WorkspaceGit workspace={workspace} revision={revision} openFile={openFile} />}
      {tab === 'attachments' && <ul className="file-entries">
        {attachments?.flatMap(turn => turn.files.map(file =>
          <li key={turn.id + ':' + file.path}><button onClick={() => openFile?.(file.path)}>{file.name}</button> {file.size} B {file.state === 'missing' ? '· 文件已失效' : file.state === 'changed' ? '· 内容已变化' : ''}</li>))}
        {attachmentError ? <li>无法读取附件记录。<button onClick={() => setRetry(value => value + 1)}>重试</button></li> :
          !id || attachments?.length === 0 ? <li>暂无可回查附件。</li> :
          !attachments ? <li>正在读取附件…</li> : null}
      </ul>}
      {tab === 'delivery' && <div>
      {workspace && !failed && <p>
        {!ready ? '尚无交付记录。' : !report ? '正在读取交付记录…' :
          targetTurn && !currentTurn ? '未找到可归属到本轮的差异记录。' :
          currentTurn?.unavailable ? '本轮差异不可用' :
          <>{currentTurn ? (currentTurn === turns[0] ? '最近一轮' : '所选轮次') : '会话编辑'} · {currentTurn?.changes.length ?? paths.size} 个文件</>}
        {latest ? <span> · 会话最近测试{latest.exitCode === 0 ? '通过' : '失败'}</span> :
          report && <span> · 未见测试记录</span>}
      </p>}
      {failed && <div>交付记录暂时无法读取。<button onClick={() => setRetry(n => n + 1)}>重试</button></div>}
      {engineTurn && <p data-engine-turn-receipt>
        最近登记回合的引擎终态 · {{ completed: '已完成', failed: '失败', unknown: '未知' }[engineTurn.state]}
        {engineTurn.state === 'unknown' && <button type="button" onClick={() => setRetry(n => n + 1)}>重新核实回合</button>}
      </p>}
      {report?.interruptions && <div className="delivery-history">
        <strong>会话中的中断记录</strong>
        {report.interruptions.questions > 0 && <p>提问通道关闭 {report.interruptions.questions} 次，旧问题已失效。</p>}
        {report.interruptions.plans > 0 && <p>未处于计划模式，方案未获正式批准。可在对话中继续补充要求。</p>}
      </div>}
      {onUseReview && <LineReviews {...reviews} onUse={onUseReview} canLocate={entry => !!reviewTurn(entry)}
        onLocate={entry => {
          const turn = reviewTurn(entry)
          if (turn) {
            setFocusChange(entry.path)
            setSelectedTurn(turn.started)
          }
        }} />}
      {report?.limited && <p>记录过长，部分内容未显示。</p>}
      {!!report?.tools?.length && <details className="delivery-tools">
        <summary>工具过程 · 最近 {report.tools.length} 项</summary>
        <ol>{report.tools.map((tool, index) => (
          <li key={index}><strong>{tool.name}</strong> · {{ reported: '已返回结果', error: '返回错误', unknown: '未见执行结果' }[tool.outcome]}</li>
        ))}</ol>
      </details>}
      {turns.length > 0 && <>
        <p>工作区文本差异 · 最近 {turns.length} 轮，按执行前后比较，可能包含同期其他写入。</p>
        <select aria-label="选择轮次" value={currentTurn?.started ?? ''}
          onChange={event => {
            setFocusChange(undefined)
            setSelectedTurn(event.target.value === '' ? undefined : Number(event.target.value))
          }}>
          {targetTurn && !matchingTurn && <option value="">选择历史记录</option>}
          {turns.map((turn, index) => <option key={turn.started} value={turn.started}>{index === 0 ? '最近一轮 · ' : ''}{new Date(turn.started).toLocaleString('zh-CN')}</option>)}
        </select>
        {currentTurn && <TurnChanges key={currentTurn.started} turn={currentTurn} openFile={openFile} onReviewDraft={onReviewDraft} focusChange={focusChange} onSaveReview={onUseReview ? reviews.save : undefined} />}
        {paths.size > 0 && <strong>会话编辑片段</strong>}
      </>}
      {report?.edits.map((edit, index) => (
        <section key={index} className="delivery-edit" data-delivery-edit>
          <strong>{edit.path}</strong>
          {openFile && <button type="button" onClick={() => openFile(edit.path)}>查看当前文件</button>}
          <pre aria-label="修改前">{'− ' + edit.before}</pre>
          <pre aria-label="修改后">{'+ ' + edit.after}</pre>
          {edit.truncated && <small>仅显示片段开头</small>}
        </section>
      ))}
      {report?.checks.map((check, index) => (
        <div className="delivery-check" data-delivery-check={check.exitCode} key={index}>
          <code>{check.command}</code>
          <strong>{check.exitCode === 0 ? '通过' : '失败'} · 退出码 {check.exitCode}</strong>
        </div>
      ))}
      {(paths.size > 0 || latest) && <p>以上为会话中的编辑与测试记录，按发生顺序分组显示。</p>}
      <div data-deliverables-activities={activityCount}>{activityCount > 0 && <>工具调用 · {activityCount} 次</>}</div>
      {summary !== null && (
        <div className='web-code-deliverables-summary' data-deliverables-summary>{summary}</div>
      )}
      <div className='web-code-deliverables-note' data-deliverables-derived>
        {summary !== null ? '摘自本次会话的最后一条助手回复' : '暂无助手回复摘要'}
      </div>
      </div>}
      {!overlay && <label className="file-panel-width">面板宽度
        <input type="range" aria-label="文件面板宽度" min="340" max={Math.min(720, Math.floor(available - 480))}
          value={width} onChange={event => setPreferred(Number(event.target.value))} />
      </label>}
    </dialog>
  )
}
