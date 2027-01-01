import { useEffect, useState } from 'react'

type QueueDraft = { turnId: string; draftId: string; text: string; revision: number; editable: boolean }
type QueueEdit = { draft: QueueDraft; text: string; state?: 'saving' | 'stale' | 'failed' | 'started' }

export interface QueueListProps {
  progress?: string
  runningTurnId: string | null
  queuedTurnIds: readonly string[]
  scope?: { workspaceId: string; sessionId: string }
  disconnected?: boolean
  onCancel?: (turnId: string) => void
  onRemove?: (turnId: string) => void
}

export function QueueList({ progress, runningTurnId, queuedTurnIds, scope, disconnected, onCancel, onRemove }: QueueListProps) {
  const { workspaceId, sessionId } = scope ?? {}
  const queueKey = JSON.stringify(queuedTurnIds)
  const [drafts, setDrafts] = useState<QueueDraft[]>([])
  const [edit, setEdit] = useState<QueueEdit>()
  useEffect(() => {
    if (!workspaceId || !sessionId || queueKey === '[]' || disconnected) return
    const request = new AbortController()
    const query = new URLSearchParams({ workspaceId, sessionId })
    void fetch('/execution/queue-drafts?' + query, { signal: request.signal })
      .then(response => response.ok ? response.json() : undefined)
      .then(data => { if (!request.signal.aborted && data) setDrafts(data.entries) })
      .catch(() => {})
    return () => request.abort()
  }, [workspaceId, sessionId, queueKey, disconnected])

  async function save() {
    if (!edit || !scope || edit.state === 'saving') return
    setEdit({ ...edit, state: 'saving' })
    try {
      const response = await fetch('/execution/queue-drafts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...scope, turnId: edit.draft.turnId, draftId: edit.draft.draftId,
          expectedRevision: edit.draft.revision, text: edit.text }),
      })
      const result = await response.json()
      if (response.ok) {
        setDrafts(current => current.map(row => row.turnId === result.turnId ? result : row))
        setEdit(undefined)
      } else if (result.error === 'stale' && result.current) {
        setDrafts(current => current.map(row => row.turnId === result.current.turnId ? result.current : row))
        setEdit({ ...edit, draft: result.current, state: 'stale' })
      } else setEdit({ ...edit, state: result.error === 'started' ? 'started' : 'failed' })
    } catch { setEdit({ ...edit, state: 'failed' }) }
  }

  if (runningTurnId === null && queuedTurnIds.length === 0 && !edit) return null
  const queuedEdit = edit && queuedTurnIds.includes(edit.draft.turnId) && edit.state !== 'started'
  const editor = (value: QueueEdit, queued: boolean) => (
    <div className="webcode-queue-editor">
      {(!queued || value.state === 'stale' || value.state === 'failed') && <p role="status">
        {!queued ? '消息已离开队列，可以复制未保存的修改。' : value.state === 'stale'
          ? '另一处已更新这条消息。请核对上方的最新内容，再决定是否保存你的版本。'
          : '未能保存，请检查内容或连接后重试。'}
      </p>}
      <textarea aria-label="排队消息内容" value={value.text} autoFocus
        readOnly={!queued || value.state === 'saving'}
        onChange={event => setEdit({ ...value, text: event.currentTarget.value })} />
      <div>
        {queued && <button type="button" disabled={disconnected || value.state === 'saving'} onClick={() => void save()}>保存修改</button>}
        <button type="button" disabled={value.state === 'saving'} onClick={() => setEdit(undefined)}>{queued ? '取消编辑' : '关闭编辑'}</button>
      </div>
    </div>
  )
  return (
    <div className="webcode-exec-queue" data-exec-queue>
      {runningTurnId !== null && (
        <div className="webcode-exec-queue-running" data-exec-running={runningTurnId}>
          <span role="status">{progress ?? '正在处理本轮请求…'}</span>
          {onCancel && (
            <button type="button" data-exec-cancel={runningTurnId} onClick={() => onCancel(runningTurnId)}>停止本轮</button>
          )}
        </div>
      )}
      {queuedTurnIds.map((turnId, index) => {
        const draft = drafts.find(row => row.turnId === turnId)
        return (
          <div className="webcode-exec-queue-item" key={turnId} data-exec-queued={turnId}>
            <div className="webcode-exec-queue-row">
              <div className="webcode-queue-summary">
                <small>消息排队中 · 第 {index + 1} 项</small>
                {draft && <p className="webcode-queue-text">{draft.text || '附带上下文的消息'}</p>}
              </div>
              {draft?.editable && !edit && <button type="button" disabled={disconnected} onClick={() => setEdit({ draft, text: draft.text })}>编辑</button>}
              {onRemove && <button type="button" disabled={disconnected || edit?.state === 'saving'}
                data-exec-remove={turnId} onClick={() => onRemove(turnId)}>移除</button>}
            </div>
            {queuedEdit && edit.draft.turnId === turnId && editor(edit, true)}
          </div>
        )
      })}
      {edit && !queuedEdit && editor(edit, false)}
    </div>
  )
}
