import { useEffect, useState } from 'react'
import type { Turn } from './DeliverablesCard'

type Finding = 'available' | 'empty' | 'missing' | 'unknown'
const findings = { available: '可查看', empty: '文件为空', missing: '未找到', unknown: '无法核实' }
const kinds = { added: '新增', modified: '修改', deleted: '删除' }

export function receiptFiles(turn: Turn) {
  const files = new Set(turn.requested)
  for (const change of turn.changes) if (files.size < 12 && change.kind !== 'deleted') files.add(change.path)
  return [...files]
}

export function fileSummary(requested: string[], results: Map<string, Finding>) {
  if (!requested.length) return '执行期间的文件变化'
  if (!requested.every(path => results.has(path))) return '正在核实约定文件…'
  const ready = requested.filter(path => results.get(path) === 'available').length
  if (ready === requested.length) return '约定文件均可读取'
  return ready ? '仅核实部分文件' : '尚未核实到可用的约定文件'
}

function url(workspace: string, path: string) {
  return '/api/file?' + new URLSearchParams({ workspaceId: workspace, path })
}

export function TurnReceipt({ workspace, turn, openFile }: {
  workspace: string; turn: Turn; openFile?: (path: string) => void
}) {
  const [results, setResults] = useState(new Map<string, Finding>())
  const [revision, refresh] = useState(0)
  const files = receiptFiles(turn)
  const fileKey = JSON.stringify(files)
  useEffect(() => {
    const abort = new AbortController()
    const paths: string[] = JSON.parse(fileKey)
    void Promise.all(paths.map(async path => {
      let finding: Finding = 'unknown'
      try {
        const res = await fetch(url(workspace, path), { method: 'HEAD', cache: 'no-store', signal: abort.signal })
        if (res.ok) finding = res.headers.get('content-length') === '0' ? 'empty' : 'available'
        else if (res.status === 404) finding = 'missing'
      } catch { /* A failed lookup cannot establish absence. */ }
      return [path, finding] as const
    })).then(rows => { if (!abort.signal.aborted) setResults(new Map(rows)) })
    return () => abort.abort()
  }, [workspace, fileKey, revision])
  if (!files.length && !turn.changes.length && !turn.unavailable && !turn.limited) return null
  return <section className="receipt-files" aria-label="交付核实">
    <strong role="status">{fileSummary(turn.requested ?? [], results)}</strong>
    {files.map(path => {
      const result = results.get(path)
      const change = turn.changes.find(item => item.path === path)
      return <div key={path} data-receipt-file={path}>
        <span className="receipt-file-name" title={path}><small>{change ? kinds[change.kind] : '约定'}</small>{path}</span>
        <span>{result ? findings[result] : '核实中'}</span>
        {result === 'available' && <>
          {openFile && <button type="button" onClick={() => openFile(path)}>查看</button>}
          <a href={url(workspace, path)} download={path.split('/').pop()}>下载</a>
        </>}
      </div>
    })}
    <details className="receipt-file-check">
      <summary>核实说明</summary>
      <p>按当前工作区核实文件可读性。检查结果和实际差异请查看本轮交付。</p>
      {turn.changes.some(c => c.kind === 'deleted') && <p>有文件已删除。</p>}
      {(turn.unavailable || turn.limited || turn.changes.length > files.length) && <p>文件变化未全部展示。</p>}
      {files.length > 0 && <button type="button" onClick={() => refresh(n => n + 1)}>重新核实文件</button>}
    </details>
  </section>
}
