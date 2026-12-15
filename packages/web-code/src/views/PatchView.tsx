import { useMemo, useState } from 'react'

type Row = { old?: number; current?: number; text: string; kind: string }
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

export function PatchView({ patch }: { patch: string }) {
  const hunks = useMemo(() => parsePatch(patch), [patch])
  const [split, setSplit] = useState(false)
  const [copied, setCopied] = useState('')
  const added = hunks.reduce((count, part) => count + part.rows.filter(row => row.kind === 'added').length, 0)
  const deleted = hunks.reduce((count, part) => count + part.rows.filter(row => row.kind === 'deleted').length, 0)
  return <>
    <div className="file-actions">
      <span>+{added} / −{deleted}</span>
      <button onClick={() => setSplit(value => !value)}>{split ? '统一视图' : '左右对照'}</button>
      <button onClick={() => void navigator.clipboard.writeText(patch).then(() => setCopied('已复制补丁'), () => setCopied('无法访问剪贴板'))}>复制补丁</button>
      {copied && <span role="status">{copied}</span>}
    </div>
    {hunks.length ? <div aria-label="Git diff" tabIndex={0} className="patch-view" data-split={split || undefined}>
      {hunks.map((part, index) => <details key={index} open>
        <summary>{part.heading}</summary>
        <div role="table" aria-label={'差异块 ' + (index + 1)}>
          {part.rows.map((row, rowIndex) => <div role="row" key={rowIndex} className="patch-row" data-kind={row.kind}>
            <span role="cell">{row.old ?? ''}</span><span role="cell">{row.current ?? ''}</span>
            <code role="cell">{!split || row.current === undefined || row.old !== undefined ? row.text : ''}</code>
            {split && <code role="cell">{row.current === undefined ? '' : row.text}</code>}
          </div>)}
        </div>
      </details>)}
    </div> : <pre tabIndex={0}>{patch}</pre>}
  </>
}
