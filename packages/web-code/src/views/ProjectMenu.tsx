import { useEffect, useRef, useState } from 'react'

type Project = { path: string; name: string; available: boolean }
type Projects = { current: Project; recent: Project[]; picker: boolean; platform: string;
  manager: boolean; terminal: boolean; vscode: boolean }

export function ProjectMenu({onNew, fallback}: { onNew?: () => void; fallback: React.ReactNode }) {
  const [data, setData] = useState<Projects>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  async function action(action: string, path?: string, alias?: string) {
    setBusy(action)
    setNotice('')
    try {
      const result = await fetch('/api/projects', {method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action, path, alias})})
      if (!result.ok) throw new Error()
      const value = await result.json()
      if (value.url) { window.location.assign(value.url); return }
      if (!value.current) throw new Error()
      setData(value)
      setEditing(false)
      if (['manager', 'vscode', 'terminal'].includes(action)) dialog.current?.close()
    } catch { setNotice('操作失败，请检查目录是否存在或重新打开项目。') }
    finally { setBusy('') }
  }
  useEffect(() => { void action('list') }, [])
  if (!data) return <>{fallback}</>
  const { current, recent, platform } = data
  function show() { dialog.current?.showModal(); if (!busy) void action('list') }
  return <>
    <button type="button" className="project-trigger web-code-workspaces-option" data-workspace-option="main"
      title={current.path} aria-haspopup="dialog" onClick={show} onContextMenu={e => {e.preventDefault(); show()}}>
      <span>{current.name}</span> <span aria-hidden="true">▾</span>
    </button>
    <dialog className="project-menu" aria-label="工作区管理" ref={dialog} onClose={() => setEditing(false)}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}>
      <div>
        <header><strong>工作区</strong><button aria-label="关闭" onClick={() => dialog.current?.close()}>×</button></header>
        <fieldset disabled={!!busy}>
          <strong>{current.name}</strong><small>{current.path}</small>
          {editing ? <form onSubmit={e => {e.preventDefault(); void action('rename', undefined, String(new FormData(e.currentTarget).get('alias'))) }}>
            <input aria-label="显示名称" name="alias" maxLength={80} defaultValue={current.name} autoFocus />
            <button>保存</button></form> : <div className="project-actions">
            <button onClick={() => setEditing(true)}>修改显示名称</button>
            <button onClick={() => void navigator.clipboard.writeText(current.path).then(() => setNotice('路径已复制'), () => setNotice('请手动复制上方路径'))}>复制路径</button>
          </div>}
          {onNew && <button onClick={() => {dialog.current?.close(); onNew()}}>新建任务</button>}
          {data.manager && <button onClick={() => void action('manager')}>{platform === 'darwin' ? '在 Finder 中打开' : platform === 'win32' ? '在文件资源管理器中打开' : '在文件管理器中打开'}</button>}
          {data.vscode && <button onClick={() => void action('vscode')}>使用 VS Code 打开</button>}
          {data.terminal && <button onClick={() => void action('terminal')}>在终端中打开</button>}
          <hr />
          {data.picker ? <button className="project-pick" onClick={() => void action('pick')}>＋ 打开文件夹…</button>
            : <small>在终端运行 atlasweb --workdir 目录路径 打开其他项目。</small>}
          {recent.length > 0 && <small>最近打开</small>}
          {recent.map(row => <div key={row.path} className="project-row">
            <button disabled={!row.available} onClick={() => void action('switch', row.path)}>
              {row.name}{!row.available && ' · 目录不可用'}<small>{row.path}</small></button>
            <button aria-label={'从最近打开移除 ' + row.name} title="移除记录，保留文件" onClick={() => void action('remove', row.path)}>×</button>
          </div>)}
        </fieldset>
        <div role="status">{busy === 'pick' ? '请在系统窗口中选择文件夹…' : busy === 'switch' ? '正在切换工作区…' : notice}</div>
      </div>
    </dialog>
  </>
}
