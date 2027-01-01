import { useEffect, useId, useMemo, useState } from 'react'

type Row = { old?: number; current?: number; text: string; kind: string }
type LineSide = 'old' | 'current'
export type ReviewSelection = { side: LineSide; first: number; last: number; note: string }
type LineSelection = { hunk: number; side: LineSide; anchor: number; end?: number }
const sideLabel = { old: '修改前', current: '修改后' }
const excerptLimit = 6000
export function parsePatch(patch: string) {
  const hunks: { heading: string; rows: Row[] }[] = []
  let old = 0
  let current = 0
  for (const text of patch.split('\n')) {
    const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text)
    if (match) {
      old = Number(match[1])
      current = Number(match[2])
      hunks.push({ heading: text, rows: [] })
      continue
    }
    const hunk = hunks.at(-1)
    if (!hunk || !text) continue
    if (text.startsWith('+')) hunk.rows.push({ current: current++, text, kind: 'added' })
    else if (text.startsWith('-')) hunk.rows.push({ old: old++, text, kind: 'deleted' })
    else if (text.startsWith(' ')) hunk.rows.push({ old: old++, current: current++, text, kind: 'context' })
    else hunk.rows.push({ text, kind: 'note' })
  }
  return hunks
}

export function PatchView({ patch, currentLines, review }: {
  patch?: string
  currentLines?: string[]
  review?: {
    path: string; capturedAt?: number; initialNote?: string
    onDraft?: (draft: string) => void
    onSave?: (selection: ReviewSelection) => Promise<void>
  }
}) {
  const hunks = useMemo(() => currentLines
    ? [{ heading: '当前文件', rows: currentLines.map((text, index) => ({ current: index + 1, text: ' ' + text, kind: 'context' }) as Row) }]
    : parsePatch(patch ?? ''), [patch, currentLines])
  const [split, setSplit] = useState(false)
  const [copied, setCopied] = useState('')
  const [reviewing, setReviewing] = useState(Boolean(currentLines))
  const [selection, setSelection] = useState<LineSelection>()
  const [note, setNote] = useState(review?.initialNote ?? '')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const currentLabel = currentLines ? '当前文件' : sideLabel.current
  const noteId = useId()
  useEffect(() => {
    setSelection(undefined)
    setNote(review?.initialNote ?? '')
    setSaveError('')
  }, [patch, currentLines, review?.initialNote])
  const first = selection && Math.min(selection.anchor, selection.end ?? selection.anchor)
  const last = selection && Math.max(selection.anchor, selection.end ?? selection.anchor)
  const excerpt = selection && first !== undefined && last !== undefined
    ? hunks[selection.hunk]?.rows.flatMap(row => {
        const line = row[selection.side]
        return line !== undefined && line >= first && line <= last ? [row.text.slice(1)] : []
      }).join('\n') : undefined
  const lineLabel = first === last ? `第 ${first} 行` : `第 ${first}–${last} 行`
  const validExcerpt = excerpt !== undefined && excerpt.length <= excerptLimit
  function selectLine(hunk: number, side: LineSide, line: number) {
    setSelection(previous => {
      if (previous?.hunk === hunk && previous.side === side && previous.end === undefined && previous.anchor !== line) {
        return { ...previous, end: line }
      }
      return { hunk, side, anchor: line }
    })
  }
  function lineNumber(row: Row, hunk: number, side: LineSide) {
    const line = row[side]
    if (!reviewing || line === undefined) return line ?? ''
    const selected = selection?.hunk === hunk && selection.side === side &&
      first !== undefined && last !== undefined && line >= first && line <= last
    return <button type="button" className="patch-line-number" aria-label={`${(side === 'current' ? currentLabel : sideLabel[side])}第 ${line} 行`}
      aria-pressed={selected} disabled={saving} onClick={() => selectLine(hunk, side, line)}>{line}</button>
  }
  const added = hunks.reduce((count, part) => count + part.rows.filter(row => row.kind === 'added').length, 0)
  const deleted = hunks.reduce((count, part) => count + part.rows.filter(row => row.kind === 'deleted').length, 0)
  return <>
    {patch && <div className="file-actions">
      <span>+{added} / −{deleted}</span>
      <button onClick={() => setSplit(value => !value)}>{split ? '统一视图' : '左右对照'}</button>
      <button onClick={() => void navigator.clipboard.writeText(patch).then(() => setCopied('已复制补丁'), () => setCopied('无法访问剪贴板'))}>复制补丁</button>
      {review && hunks.length > 0 && <button type="button" aria-pressed={reviewing}
        onClick={() => setReviewing(active => !active)}>选行评审</button>}
      {copied && <span role="status">{copied}</span>}
    </div>}
    {reviewing && !selection && <p className="patch-review-help">选择行号。再次选择同侧行号可引用连续行。</p>}
    <div className="patch-review-layout">
      {hunks.length ? <div aria-label={currentLines ? '当前文件行' : 'Git diff'} tabIndex={0} className="patch-view" data-current={Boolean(currentLines) || undefined} data-split={split || undefined}>
        {hunks.map((part, index) => <details key={index} open>
          <summary>{part.heading}</summary>
          <div role="table" aria-label={'差异块 ' + (index + 1)}>
            {part.rows.map((row, rowIndex) => <div role="row" key={rowIndex} className="patch-row" data-kind={row.kind}>
              {!currentLines && <span role="cell">{lineNumber(row, index, 'old')}</span>}<span role="cell">{lineNumber(row, index, 'current')}</span>
              <code role="cell">{!split || row.current === undefined || row.old !== undefined ? row.text : ''}</code>
              {split && <code role="cell">{row.current === undefined ? '' : row.text}</code>}
            </div>)}
          </div>
        </details>)}
      </div> : <pre tabIndex={0}>{patch}</pre>}
      {review && reviewing && selection && excerpt !== undefined && <section className="patch-review-note" aria-label="行评审草稿">
        <p role="status">{selection.side === 'current' ? currentLabel : sideLabel.old} · {lineLabel}</p>
        {saveError && <p role="alert">{saveError}</p>}
        {!validExcerpt && <p role="alert">所选内容过长，请缩小范围。</p>}
        <label htmlFor={noteId}>修订意见</label>
        <textarea id={noteId} value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={2000} />
        <div className="file-actions">
          {review.onSave && <button type="button" className="patch-review-draft"
            disabled={saving || !validExcerpt || !note.trim() || first === undefined || last === undefined || last - first >= 200}
            onClick={async () => {
              if (first === undefined || last === undefined) return
              setSaving(true)
              setSaveError('')
              try {
                await review.onSave?.({ side: selection.side, first, last, note: note.trim() })
                setNote('')
                setSelection(undefined)
              } catch (error) {
                setSaveError(error instanceof Error ? error.message : '无法保存评审意见。')
              } finally { setSaving(false) }
            }}>{saving ? '正在保存…' : currentLines ? '保存新选区' : '保存评审意见'}</button>}
          {review.onDraft && <button type="button" className="patch-review-draft" disabled={!validExcerpt || !note.trim()}
            onClick={() => {
              review.onDraft?.([
                `请核对当前文件，再处理以下差异评审意见。`,
                `${review.path} · ${sideLabel[selection.side]} · ${lineLabel}（差异采集于 ${new Date(review.capturedAt ?? 0).toISOString()}）`,
                excerpt.split('\n').map(line => '> ' + line).join('\n'),
                '修订意见：' + note.trim(),
              ].join('\n\n'))
              setNote('')
              setSelection(undefined)
            }}>加入输入草稿</button>}
          <button type="button" onClick={() => setSelection(undefined)}>清除选区</button>
        </div>
      </section>}
    </div>
  </>
}
