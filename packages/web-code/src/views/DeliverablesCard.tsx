import { PatchView } from './PatchView'
import { WorkspaceFiles, WorkspaceGit } from './WorkspaceFiles'
import { useEffect, useRef, useState } from 'react'
import type { ConversationModel } from '../projection.ts'

export interface DeliverablesCardProps {
  conversation: ConversationModel
  workspace?: string | null
  revision?: string
  openFile?: (path: string) => void
}

/** Summary excerpt cap（尾部截取，避免长终端文本撑爆卡面）。 */
const SUMMARY_TAIL_CHARS = 240

const labels = { added: '新建', modified: '修改', deleted: '删除' }
type Turn = {
  started: number
  ended: number
  changes: { path: string; kind: keyof typeof labels; patch?: string }[]
  limited: boolean
  unavailable?: boolean
}

function TurnChanges({ turn, openFile }: { turn: Turn; openFile?: (path: string) => void }) {
  return (
    <section className="delivery-turn">
      <strong>{new Date(turn.started).toLocaleString('zh-CN')} – {new Date(turn.ended).toLocaleTimeString('zh-CN')}</strong>
      {turn.unavailable && <p>本轮未能采集文件差异。</p>}
      {turn.limited && <p>部分文件或差异超出显示范围。</p>}
      {!turn.unavailable && !turn.limited && !turn.changes.length && <p>本轮未检测到可展示的文本变化。</p>}
      {turn.changes.map(change => (
        <details key={change.path} data-delivery-kind={change.kind}>
          <summary><b>{labels[change.kind]}</b> {change.path}</summary>
          {change.kind !== 'deleted' && openFile &&
            <button type="button" onClick={() => openFile(change.path)}>查看当前文件</button>}
          {change.patch
            ? <PatchView patch={change.patch} />
            : <p>无法生成完整差异。</p>}
        </details>
      ))}
    </section>
  )
}

type Delivery = {
  turns?: Turn[]
  edits: { path: string; before: string; after: string; truncated: boolean }[]
  checks: { command: string; exitCode: number }[]
  tools?: { name: string; outcome: 'reported' | 'error' | 'unknown' }[]
  limited: boolean
}

export function DeliverablesCard({ conversation, workspace, revision, openFile }: DeliverablesCardProps) {
  const panel = useRef<HTMLDetailsElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [tab, setTab] = useState<'files' | 'delivery' | 'git' | 'attachments'>('delivery')
  const [attachments, setAttachments] = useState<{ id: string; files: { name: string; path: string; size: number; state: string }[] }[]>()
  const [attachmentError, setAttachmentError] = useState(false)
  const [selectedTurn, setSelectedTurn] = useState(0)
  const [wide, setWide] = useState(false)
  const [width, setWidth] = useState(420)
  useEffect(() => {
    const element = panel.current
    if (!expanded || !element) return
    const thread = element.previousElementSibling
    const narrow = window.matchMedia('(max-width: 1099px)')
    function syncDrawer() {
      thread?.toggleAttribute('inert', narrow.matches)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || document.querySelector('[role="dialog"]')) return
      if (panel.current) panel.current.open = false
      panel.current?.querySelector('summary')?.focus()
    }
    syncDrawer()
    narrow.addEventListener('change', syncDrawer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      thread?.removeAttribute('inert')
      narrow.removeEventListener('change', syncDrawer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [expanded, conversation.messages.length > 0])
  const [report, setReport] = useState<Delivery>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const id = conversation.sessionId
  const ready = conversation.messages.length > 0
  useEffect(() => {
    if (!id || !workspace || !ready) return
    const abort = new AbortController()
    setFailed(false)
    setReport(undefined)
    const query = new URLSearchParams({ workspaceId: workspace, sessionId: id })
    void fetch('/execution/delivery?' + query, { signal: abort.signal, cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error('unavailable')
        const data = await res.json()
        if (!abort.signal.aborted) setReport(data)
      }).catch(() => { if (!abort.signal.aborted) setFailed(true) })
    return () => abort.abort()
  }, [id, workspace, revision, ready, retry])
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
  if (conversation.messages.length === 0 && !workspace) return null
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
  const files = turns[0]?.changes.length ?? paths.size
  const latest = report?.checks.at(-1)
  return (
    <details ref={panel} onToggle={event => setExpanded(event.currentTarget.open)}
      className='web-code-deliverables' data-wide={wide || undefined} style={{ '--file-panel-width': width + 'px' } as React.CSSProperties} data-deliverables data-session-id={conversation.sessionId}>
      <summary className='web-code-deliverables-title'>
        <strong>{turns.length || paths.size || latest ? '任务交付' : workspace ? '文件与交付' : '会话摘要'}</strong>
        {files > 0 && <span> · {turns.length ? '本轮 ' : ''}{files} 个文件</span>}
        {latest && <span> · 最近测试{latest.exitCode === 0 ? '通过' : '失败'}</span>}
        <span className="delivery-toggle">{expanded ? '收起' : '查看'}</span>
      </summary>
      {workspace && <div className="file-actions" aria-label="工作台视图">
        {([['files', '文件'], ['delivery', '本轮与历史'], ['git', 'Git 状态'], ['attachments', '附件']] as const).map(([id, label]) =>
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
        <button onClick={() => setWide(value => !value)}>{wide ? '还原' : '最大化'}</button>
        <input className="file-panel-width" type="range" aria-label="文件面板宽度" min="340" max="720" value={width} onChange={event => setWidth(Number(event.target.value))} />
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
      {failed && <div>交付记录暂时无法读取。<button onClick={() => setRetry(n => n + 1)}>重试</button></div>}
      {report?.limited && <p>记录过长，部分内容未显示。</p>}
      {!!report?.tools?.length && <details className="delivery-tools">
        <summary>工具过程 · 最近 {report.tools.length} 项</summary>
        <ol>{report.tools.map((tool, index) => (
          <li key={index}><strong>{tool.name}</strong> · {{ reported: '已返回结果', error: '返回错误', unknown: '未见执行结果' }[tool.outcome]}</li>
        ))}</ol>
      </details>}
      {turns.length > 0 && <>
        <p>工作区文本差异 · 最近 {turns.length} 轮，按执行前后比较，可能包含同期其他写入。</p>
        <select aria-label="选择轮次" value={Math.min(selectedTurn, turns.length - 1)}
          onChange={event => setSelectedTurn(Number(event.target.value))}>
          {turns.map((turn, index) => <option key={index} value={index}>{index === 0 ? '最近一轮 · ' : ''}{new Date(turn.started).toLocaleString('zh-CN')}</option>)}
        </select>
        <TurnChanges key={turns[Math.min(selectedTurn, turns.length - 1)]!.started} turn={turns[Math.min(selectedTurn, turns.length - 1)]!} openFile={openFile} />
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
        摘自本次会话的最后一条助手回复
      </div>
      </div>}
    </details>
  )
}
