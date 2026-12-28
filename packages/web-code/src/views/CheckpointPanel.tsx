// W47 首卡 T3（工单 v1.0 §2——CD1b checkpoint 恢复面板）：
// list→preview→restore 三步 UI（裁③：会话域独立 summary 块——
// AutoFailureDiagnostics 同族挂载形）。技能锚：confirmation-dialogs（restore
// 显式 confirmed 双确认）+ destructive-emphasis（remove_created 删除语义分立）
// + escape-routes（取消零写显文）+ error-clarity（conflict/failed/skipped
// 逐文件原因）+ progressive-disclosure（三步递进）。
import { useEffect, useState } from 'react'

export interface CheckpointItem {
  checkpoint_id: string
  created_at: string
  file_count: number
  complete: boolean
}
export interface CheckpointPreviewFile {
  path_rel: string
  action: 'overwrite' | 'restore_missing'
  state: 'clean' | 'conflict' | 'absent'
  expected_current_sha256: string
}
export interface CheckpointRestoreFile {
  path_rel: string
  state: 'restored' | 'conflict' | 'failed' | 'skipped'
  reason?: string
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const stateFace: Record<CheckpointPreviewFile['state'], string> = {
  clean: '与恢复目标一致', conflict: '当前内容与检查点后态不符', absent: '文件不存在（新建形）',
}
const resultFace: Record<CheckpointRestoreFile['state'], string> = {
  restored: '已恢复', conflict: '冲突未覆盖', failed: '恢复失败', skipped: '已跳过',
}

async function postCli(workspaceId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch('/execution/projcli', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId, ...body }),
  })
  const value = await res.json() as Record<string, unknown>
  if (!res.ok) {
    const message = typeof value.message === 'string' ? value.message : ''
    throw new Error(res.status === 503 ? `通道暂不可用，可重试。${message}` : `请求形态无法执行（不可重试）。${message}`)
  }
  return value
}

/** 形状门（引擎源 checkpoints.ts 契约镜像——违形条目级剔除，列表 partial 容忍）。 */
export function gateCheckpoints(value: Record<string, unknown>): CheckpointItem[] {
  if (!Array.isArray(value.items)) return []
  return value.items.filter((it): it is CheckpointItem =>
    typeof it === 'object' && it !== null && uuid.test(String((it as Record<string, unknown>).checkpoint_id))
    && typeof (it as Record<string, unknown>).created_at === 'string'
    && typeof (it as Record<string, unknown>).file_count === 'number')
}
export function gatePreviewFiles(value: Record<string, unknown>): CheckpointPreviewFile[] {
  if (!Array.isArray(value.items)) return []
  return value.items.filter((it): it is CheckpointPreviewFile => {
    if (typeof it !== 'object' || it === null) return false
    const rec = it as Record<string, unknown>
    return typeof rec.path_rel === 'string' && (rec.action === 'overwrite' || rec.action === 'restore_missing')
      && (rec.state === 'clean' || rec.state === 'conflict' || rec.state === 'absent')
      && typeof rec.expected_current_sha256 === 'string'
  })
}
export function gateRestoreFiles(value: Record<string, unknown>): CheckpointRestoreFile[] {
  if (!Array.isArray(value.items)) return []
  return value.items.filter((it): it is CheckpointRestoreFile => {
    if (typeof it !== 'object' || it === null) return false
    const rec = it as Record<string, unknown>
    return typeof rec.path_rel === 'string'
      && (rec.state === 'restored' || rec.state === 'conflict' || rec.state === 'failed' || rec.state === 'skipped')
  })
}

export function CheckpointPanel({ workspaceId, revision }: { workspaceId: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<CheckpointItem[]>()
  const [error, setError] = useState<string>()
  const [preview, setPreview] = useState<{ id: string; files: CheckpointPreviewFile[] }>()
  const [removeCreated, setRemoveCreated] = useState(false)
  const [results, setResults] = useState<CheckpointRestoreFile[]>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    setItems(undefined); setError(undefined); setPreview(undefined); setResults(undefined)
    postCli(workspaceId, { domain: 'checkpoints', verb: 'list' })
      .then(value => { if (!abort.signal.aborted) setItems(gateCheckpoints(value)) })
      .catch((e: Error) => { if (!abort.signal.aborted) setError(e.message) })
    return () => abort.abort()
  }, [workspaceId, open, revision])

  async function loadPreview(id: string): Promise<void> {
    setBusy(true); setError(undefined); setResults(undefined)
    try {
      const value = await postCli(workspaceId, { domain: 'checkpoints', verb: 'preview', checkpointId: id })
      setPreview({ id, files: gatePreviewFiles(value) })
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  async function restore(): Promise<void> {
    if (!preview) return
    setBusy(true); setError(undefined)
    try {
      const expected: Record<string, string> = {}
      for (const f of preview.files) expected[f.path_rel] = f.expected_current_sha256
      const value = await postCli(workspaceId, {
        domain: 'checkpoints', verb: 'restore', checkpointId: preview.id,
        input: { expected_current_sha256: expected, confirmed: true, remove_created: removeCreated },
      })
      setResults(gateRestoreFiles(value))
      setPreview(undefined)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const conflictCount = preview?.files.filter(f => f.state === 'conflict').length ?? 0
  return (
    <details
      className='webcode-checkpoint-panel'
      data-exec-checkpoint-block
      onToggle={event => setOpen(event.currentTarget.open)}
    >
      <summary>检查点 · 文件恢复（仅工具文件变更）</summary>
      {error !== undefined && <p role='alert' data-checkpoint-error>{error}</p>}
      {open && items !== undefined && items.length === 0 && <p data-checkpoint-empty>本工作区暂无检查点记录。</p>}
      {open && items !== undefined && items.length > 0 && !preview && !results && (
        <ul data-checkpoint-list>
          {items.map(item => (
            <li key={item.checkpoint_id} data-checkpoint-item={item.checkpoint_id}>
              <span>{new Date(item.created_at).toLocaleString()}</span>
              <span>{`${item.file_count} 个文件${item.complete ? '' : ' · 部分超限未完整记录'}`}</span>
              <button type='button' disabled={busy} onClick={() => { void loadPreview(item.checkpoint_id) }}>预览</button>
            </li>
          ))}
        </ul>
      )}
      {preview !== undefined && (
        <div data-checkpoint-preview={preview.id}>
          <p>{`恢复预览 · ${preview.files.length} 个文件${conflictCount > 0 ? ` · ${conflictCount} 个冲突（恢复将跳过当前内容不符的文件）` : ''}。恢复只回退下方列出的文件，取消则零写入。`}</p>
          <ul data-checkpoint-preview-list>
            {preview.files.map(file => (
              <li key={file.path_rel} data-checkpoint-file={file.path_rel} data-file-state={file.state}>
                <code dir='ltr'>{file.path_rel}</code>
                <span>{` ${file.action === 'overwrite' ? '覆盖' : '删除新建'} · ${stateFace[file.state]}`}</span>
              </li>
            ))}
          </ul>
          <label className='webcode-checkpoint-remove-created' data-checkpoint-remove-created>
            <input type='checkbox' checked={removeCreated} onChange={event => setRemoveCreated(event.currentTarget.checked)} />
            同时删除本轮新建的文件（仅对内容与检查点后态完全一致的文件生效）
          </label>
          <div className='webcode-checkpoint-actions'>
            <button type='button' disabled={busy} data-checkpoint-cancel onClick={() => { setPreview(undefined); setRemoveCreated(false) }}>取消（零写入）</button>
            <button type='button' disabled={busy} data-checkpoint-restore onClick={() => { void restore() }}>确认恢复</button>
          </div>
        </div>
      )}
      {results !== undefined && (
        <div data-checkpoint-results>
          <p>恢复回执（逐文件）：</p>
          <ul data-checkpoint-result-list>
            {results.map(file => (
              <li key={file.path_rel} data-checkpoint-result={file.path_rel} data-restore-state={file.state}>
                <code dir='ltr'>{file.path_rel}</code>
                <span>{` ${resultFace[file.state]}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  )
}
