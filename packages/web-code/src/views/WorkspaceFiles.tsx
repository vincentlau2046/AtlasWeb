import { useEffect, useRef, useState } from 'react'

export function workspaceUrl(route: string, workspace: string, params: Record<string, string> = {}) {
  return '/api/workspace/' + route + '?' + new URLSearchParams({ workspaceId: workspace, ...params })
}

type Entry = { name: string; path: string; directory: boolean }
type Listing = { entries: Entry[]; next: number | null; limited: boolean }
export function WorkspaceFiles({ workspace, revision, openFile }: {
  workspace: string; revision?: string; openFile?: (path: string) => void
}) {
  const [path, setPath] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [listing, setListing] = useState<Listing>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setListing(undefined)
    setFailed(false)
    async function load() {
      try {
        const res = await fetch(workspaceUrl(query.trim() ? 'search' : 'tree', workspace,
          { path: query.trim() ? '' : path, q: query, offset: String(page) }), { signal: abort.signal })
        if (!res.ok) throw new Error()
        const data: Listing = await res.json()
        if (!abort.signal.aborted) setListing(data)
      } catch {
        if (!abort.signal.aborted) setFailed(true)
      }
    }
    const timer = window.setTimeout(() => void load(), query.trim() ? 180 : 0)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [workspace, path, query, page, revision, refresh])
  function navigate(next: string) { setPath(next); setQuery(''); setPage(0) }
  return <section aria-label="工作区文件">
    <div className="file-actions">
      <input aria-label="搜索文件" placeholder="搜索文件名或路径" value={query}
        onChange={event => { setQuery(event.target.value); setPage(0) }} />
      <button onClick={() => setRefresh(n => n + 1)}>刷新</button>
    </div>
    {!query.trim() && <nav aria-label="目录路径" className="file-actions">
      <button onClick={() => navigate('')}>工作区</button>
      {path.split('/').filter(Boolean).map((name, index) =>
        <button key={index} onClick={() => navigate(path.split('/').slice(0, index + 1).join('/'))}>{name}</button>)}
    </nav>}
    {failed ? <p role="alert">无法读取目录。请刷新或返回上一级。</p> :
      !listing ? <p role="status">正在加载文件…</p> :
      listing.entries.length ? <ul className="file-entries">
        {listing.entries.map(entry => <li key={entry.path}>
          <button onClick={() => entry.directory ? navigate(entry.path) : openFile?.(entry.path)}>
            {entry.directory ? '▸ ' : ''}{query.trim() ? entry.path : entry.name}
          </button>
        </li>)}
      </ul> : <p>没有可显示的文件。</p>}
    {listing?.limited && <p>已达到扫描上限，可缩小范围后重试。</p>}
    <div className="file-actions">
      {page > 0 && <button onClick={() => setPage(Math.max(0, page - 100))}>上一页</button>}
      {listing?.next != null && <button onClick={() => setPage(listing.next!)}>下一页</button>}
    </div>
  </section>
}

export function WorkspaceGit({ workspace, revision, openFile }: {
  workspace: string; revision?: string; openFile?: (path: string) => void
}) {
  const [entries, setEntries] = useState<{ path: string; status: string }[]>()
  const [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    void fetch(workspaceUrl('git', workspace), { signal: abort.signal }).then(async res => {
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (!abort.signal.aborted) { setEntries(data.entries); setUnavailable(false) }
    }).catch(() => { if (!abort.signal.aborted) setUnavailable(true) })
    return () => abort.abort()
  }, [workspace, revision])
  if (unavailable) return <p>当前工作区的 Git 状态不可用。</p>
  if (!entries) return <p role="status">正在读取 Git 状态…</p>
  if (!entries.length) return <p>没有可显示的 Git 变化。</p>
  return <ul className="file-entries">{entries.map(entry => <li key={entry.path}>
    <code aria-label="暂存区 / 工作区">{entry.status.replaceAll(' ', '·')}</code>{' '}
    <button disabled={entry.status.includes('D')} onClick={() => openFile?.(entry.path)}>{entry.path}</button>
  </li>)}</ul>
}

export function FilePreviewDialog({ workspace, path, line, close, reference }: {
  workspace: string; path: string; line?: number; close: () => void; reference: (path: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const [apps, setApps] = useState<string[]>([])
  const [app, setApp] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [status, setStatus] = useState('')
  const [previewError, setPreviewError] = useState('')
  const [markdown, setMarkdown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(0)
  const extension = path.split('.').at(-1)?.toLowerCase() ?? ''
  const pdf = extension === 'pdf'
  const image = /^(png|jpe?g|gif|webp|avif|svg|bmp)$/.test(extension)
  const isMarkdown = /^(md|markdown)$/.test(extension)
  const fileUrl = '/api/file?' + new URLSearchParams({ workspaceId: workspace, path })
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    const abort = new AbortController()
    void fetch(workspaceUrl('apps', workspace, { path }), { signal: abort.signal })
      .then(async res => { if (res.ok) { const data = await res.json(); if (!abort.signal.aborted) setApps(data.apps) } })
      .catch(() => {})
    return () => abort.abort()
  }, [workspace, path])
  useEffect(() => {
    const abort = new AbortController()
    const target = surface.current
    let cleanup: (() => void) | undefined
    setPreviewError('')
    async function render() {
      if (!target) return
      const res = await fetch(fileUrl, { method: image ? 'HEAD' : 'GET', cache: 'no-store', signal: abort.signal })
      if (!res.ok) throw new Error(({ 404: '文件不存在。', 413: '文件超过预览大小限制。', 415: '此格式可使用系统应用打开。', 403: '文件不可访问。' } as Record<number, string>)[res.status] ?? '无法读取文件。')
      if (abort.signal.aborted) return
      if (image) {
        const img = document.createElement('img')
        img.src = fileUrl + '&revision=' + refresh
        img.alt = path
        img.style.width = Math.round(100 * zoom) + '%'
        img.onerror = () => { if (!abort.signal.aborted) setPreviewError('图片无法解码。') }
        target.replaceChildren(img)
        return
      }
      const { mountPreview } = await import('./mountPreview')
      if (abort.signal.aborted) return
      const dispose = await mountPreview(target, res, { extension, line, markdown, page, zoom, setPageCount, signal: abort.signal })
      if (abort.signal.aborted) dispose()
      else cleanup = dispose
    }
    void render().catch(error => { if (!abort.signal.aborted) setPreviewError(error instanceof Error ? error.message : '无法预览文件。') })
    return () => { abort.abort(); cleanup?.(); target?.replaceChildren() }
  }, [fileUrl, refresh, extension, line, markdown, page, zoom, image, path])
  async function openExternally() {
    setBusy(true)
    setStatus('')
    try {
      const res = await fetch(workspaceUrl('open', workspace, { path }), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app }),
      })
      if (!res.ok) throw new Error()
      setStatus('已向宿主桌面应用发送打开请求。')
    } catch {
      setStatus('宿主应用无法打开此文件。可复制相对路径。')
    } finally { setBusy(false) }
  }
  const labels: Record<string, string> = { default: '系统默认应用', vscode: 'Visual Studio Code', obsidian: 'Obsidian' }
  // 焦点还原（T0-pw 2026-12-21）：卸载路径先走原生 dialog.close()——showModal
  // 的焦点归还是浏览器语义，unmount 直移不还（Esc cancel preventDefault 抑
  // 制原生关后，焦点落 body = a11y 缺口；ImageLightbox 家族镜像同判据）。
  const dismiss = (): void => { dialog.current?.close(); close() }
  return <dialog ref={dialog} className="workspace-preview" onCancel={event => { event.preventDefault(); dismiss() }} aria-label="文件预览">
    <header><strong>{path}</strong><button onClick={dismiss} autoFocus>关闭</button></header>
    <div className="file-actions">
      <button onClick={() => setRefresh(n => n + 1)}>刷新内容</button>
      <button onClick={() => void navigator.clipboard.writeText(path).then(() => setStatus('已复制相对路径。'), () => setStatus('无法访问剪贴板。'))}>复制路径</button>
      <button onClick={() => reference(path)}>加入对话</button>
      {apps.length > 0 && <><select aria-label="打开方式" value={app} onChange={event => setApp(event.target.value)}>
        <option value="">打开方式 · 宿主电脑</option>
        {apps.map(id => <option key={id} value={id}>{labels[id] ?? id}</option>)}
      </select><button disabled={!app || busy} onClick={() => void openExternally()}>打开</button></>}
      {isMarkdown && <button onClick={() => setMarkdown(value => !value)}>{markdown ? '查看源码' : '渲染 Markdown'}</button>}
      {(pdf || image) && <>
        <button disabled={zoom <= 0.5} onClick={() => setZoom(n => n - 0.25)}>缩小</button>
        <button disabled={zoom >= 2} onClick={() => setZoom(n => n + 0.25)}>放大</button>
      </>}
      {pdf && pageCount > 0 && <>
        <button disabled={page <= 1} onClick={() => setPage(n => n - 1)}>上一页</button>
        <span>{page} / {pageCount}</span>
        <button disabled={page >= pageCount} onClick={() => setPage(n => n + 1)}>下一页</button>
      </>}
    </div>
    {status && <p role="status">{status}</p>}
    {previewError && <p role="alert">{previewError}</p>}
    <div className="workspace-preview-content" ref={surface} />
  </dialog>
}
