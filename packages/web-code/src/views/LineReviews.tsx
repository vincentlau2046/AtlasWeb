import { useEffect, useRef, useState } from 'react'
import { PatchView, type ReviewSelection } from './PatchView'

const statuses = {
  ready: '待提交', stale: '版本已过期', submitted: '已提交，等待回执',
  changed: '引擎确认文件已修改', unchanged: '引擎确认文件未修改',
  unverified: '没有可核实的修订回执', failed: '修订失败',
}

export type LineReview = {
  id: string; path: string; first: number; last: number; side: 'old' | 'current'
  note: string; status: keyof typeof statuses; resultSnapshotId?: string; after?: string
}

type CurrentSource = { path: string; lines: string[]; version: string; baseOid: string | null }
type SavePayload = ReviewSelection & {
  path: string; snapshotId?: string; replaceId?: string; version?: string; baseOid?: string | null
}

export function useLineReviews(workspace: string | null | undefined, session: string | null, active: boolean, revision?: string) {
  const [rows, setRows] = useState<LineReview[]>()
  const [notice, setNotice] = useState('')
  const listRequest = useRef<AbortController>()
  const bound = { workspaceId: workspace ?? '', sessionId: session ?? '' }
  const query = '/execution/reviews?' + new URLSearchParams(bound)
  useEffect(() => {
    if (!workspace || !session || !active) return
    const abort = new AbortController()
    setNotice('')
    listRequest.current = abort
    void fetch(query, { signal: abort.signal, cache: 'no-store' }).then(async res => {
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (!abort.signal.aborted) setRows(data.reviews)
    }).catch(() => { if (!abort.signal.aborted) setNotice('暂时无法读取评审意见。') })
    return () => abort.abort()
  }, [query, workspace, session, active, revision])

  async function save(payload: SavePayload) {
    const response = await fetch('/execution/reviews', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...bound, ...payload }),
    })
    if (!response.ok) {
      const issue = await response.json().catch(() => null)
      throw new Error(response.status === 409 ? '文件再次变更。请重读当前文件，再选择行。'
        : issue?.error === 'reviewLimit' ? '本会话的评审意见数量已达上限。'
        : '无法保存评审意见。请检查选区或刷新交付记录。')
    }
    const entry: LineReview = await response.json()
    listRequest.current?.abort()
    setRows(previous => [...(previous ?? []).filter(row => row.id !== entry.id), entry])
    setNotice(entry.status === 'stale' ? '意见已保存。文件版本已改变，请重新选行。' : '评审意见已保存。')
  }

  async function source(id: string): Promise<CurrentSource> {
    const response = await fetch(query + '&' + new URLSearchParams({ source: id }), { cache: 'no-store' })
    if (!response.ok) throw new Error('无法读取当前文件。请检查文件是否仍在工作区。')
    return response.json()
  }

  return { rows, notice, save, source }
}

export function LineReviews({ rows, notice, save, source, onUse, canLocate, onLocate }: ReturnType<typeof useLineReviews> & {
  onUse: (review: LineReview) => void
  canLocate: (review: LineReview) => boolean
  onLocate: (review: LineReview) => void
}) {
  const [reselect, setReselect] = useState<{ entry: LineReview; source: CurrentSource }>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  if (!rows?.length && !notice) return null
  return <section className="line-reviews" aria-label="行评审意见">
    {!!rows?.length && <h3>行评审意见</h3>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {rows?.map(entry => <article key={entry.id} data-line-review={entry.id} className="line-review-card">
      <strong>{entry.path} · 第 {entry.first}{entry.last === entry.first ? '' : '–' + entry.last} 行</strong>
      <p>{entry.note}</p>
      <div className="file-actions">
        <span data-review-status={entry.status}>{statuses[entry.status]}</span>
        {entry.status === 'ready' && <button type="button" onClick={() => onUse(entry)}>处理此条</button>}
        {canLocate(entry) && <button type="button" onClick={() => onLocate(entry)}>查看修订差异</button>}
        {entry.status === 'stale' && <button type="button" disabled={loading} onClick={async () => {
          setLoading(true)
          setError('')
          setReselect(undefined)
          try { setReselect({ entry, source: await source(entry.id) }) }
          catch (reason) { setError(reason instanceof Error ? reason.message : '无法读取当前文件。') }
          finally { setLoading(false) }
        }}>重新选行</button>}
      </div>
      {reselect?.entry.id === entry.id && <section aria-label="重选当前文件行">
        <strong>当前文件 · {reselect.source.path}</strong>
        <PatchView currentLines={reselect.source.lines} review={{
          path: reselect.source.path, initialNote: reselect.entry.note,
          onSave: async selection => {
            await save({ ...selection, path: reselect.source.path, replaceId: entry.id,
              version: reselect.source.version, baseOid: reselect.source.baseOid })
            setReselect(undefined)
          },
        }} />
      </section>}
    </article>)}
  </section>
}
