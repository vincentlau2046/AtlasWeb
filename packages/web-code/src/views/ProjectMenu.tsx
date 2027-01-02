import { CaretDown, DotsThree, FolderSimple, Plus } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'

/** 加密随机 id（安全复审核 1：逐值独立调用 crypto.randomUUID；无 randomUUID
 *  环境 = getRandomValues 十六进制回退，禁 Math.random 作标识源）。 */
function randomId(): string {
  const crypto = globalThis.crypto
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

type Project = { path: string; name: string; available: boolean; isCurrent?: boolean }
type Projects = { current: Project; recent: Project[]; picker: boolean; platform: string;
  manager: boolean; terminal: boolean; vscode: boolean }
type TrustRead = {
  trustAvailable: true; workspaceId: string; revision: number; direct: boolean
  inherited: boolean; inheritedFrom?: string; effective: boolean; allowedActions: string[]
} | { trustAvailable: false; version?: string; reason: string }

/** W1 三选对话框（04 工单 v1.3 §2）：「仅打开」「信任并打开」「取消」——默认
 *  不授予（仅打开为默认焦点）；取消零跳转零记最近零写信任 + 焦点归位；信任
 *  写与打开成功**分列反馈**；选择过期 = 显文回选择步（禁静默失败）；旧引擎
 *  降级 = 仅打开 + 缺失能力与实际版本显文（零伪造写入）。路径与 inherited_from
 *  仅本机 UI 呈现（脱敏红线：禁入日志/分享/导出/诊断）。actor = 服务端从认证
 *  cookie 派生（安全复审核 1），页面零身份自报。 */
export function TrustDialog({info, onClose}: {
  info: { ref: string; candidate: string; sessionId?: string }
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const openOnlyButton = useRef<HTMLButtonElement>(null)
  // 同一对话框确认重试共用一个 operationId（幂等重放零二次信任写——review 条
  // 件 2）；逐对话框独立生成（安全复审核 1：禁共享源码串/伪随机）。
  const operationId = useRef(randomId())
  const revokeOperationId = useRef(randomId())
  const [trust, setTrust] = useState<TrustRead>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [trustNotice, setTrustNotice] = useState('')
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    openOnlyButton.current?.focus({ preventScroll: true })
    return () => element?.close()
  }, [])
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/projects', {method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({action: 'trustView', ref: info.ref})})
        const value = await res.json() as { selectionExpired?: boolean; trust?: TrustRead }
        if (value.selectionExpired) { setExpired(true); return }
        setTrust(value.trust)
      } catch { setNotice('无法读取信任状态，可仅打开。') }
    })()
  }, [info.ref])
  async function confirm(decision: 'openOnly' | 'trustAndOpen') {
    setBusy(decision); setNotice(''); setTrustNotice('')
    try {
      const res = await fetch('/api/projects', {method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action: 'confirm', ref: info.ref, decision, operationId: operationId.current})})
      const value = await res.json() as { selectionExpired?: boolean; trust?: { ok?: boolean; error?: string; version?: string; revision?: number }; open?: { url?: string; error?: string } }
      if (value.selectionExpired) { setExpired(true); setBusy(''); return }
      if (value.trust?.ok) setTrustNotice('信任已写入。')
      else if (value.trust?.error === 'revision_conflict') setTrustNotice('信任状态已被其他操作更新，请重试或改选仅打开。')
      else if (value.trust?.error === 'trust_unavailable') setTrustNotice(`当前 AtlasCode（${value.trust.version ?? '未知版本'}）不支持目录信任管理。`)
      else if (value.trust?.error !== undefined) setTrustNotice('信任写入失败，可改选仅打开。')
      if (value.open?.url !== undefined) {
        const target = new URL(value.open.url, window.location.href)
        if (info.sessionId) target.searchParams.set('session', info.sessionId)
        window.location.assign(target.href)
        return
      }
      if (value.open?.error === 'dir_changed') setNotice('目录已变化，请重新选择。')
      else if (value.open?.error === 'not_opened') setNotice('未打开工作区。')
    } catch { setNotice('操作失败，请重试。') }
    finally { setBusy('') }
  }
  async function revoke() {
    setBusy('revoke'); setTrustNotice('')
    try {
      const res = await fetch('/api/projects', {method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action: 'revoke', ref: info.ref, operationId: revokeOperationId.current})})
      // fail-visible（安全复审核 2）：非 2xx/坏形/显式失败 = 失败反馈，禁误报成功。
      if (!res.ok) { setTrustNotice('撤销失败，请重试。'); return }
      const value = await res.json() as { selectionExpired?: boolean; revoke?: { ok?: boolean }; trust?: TrustRead }
      if (value.selectionExpired) { setExpired(true); return }
      setTrust(value.trust)
      const revoked = value.revoke?.ok === true
      if (revoked && value.trust?.trustAvailable === true && value.trust.direct === false) setTrustNotice('已撤销此目录的直接授权。')
      else if (value.trust?.trustAvailable === true && value.trust.direct) setTrustNotice('撤销未生效，请重试。')
      else setTrustNotice('撤销结果未知，请重新打开核对信任状态。')
    } catch { setTrustNotice('撤销失败，请重试。') }
    finally { setBusy('') }
  }
  return <dialog className="project-menu trust-dialog" data-trust-dialog aria-label="打开目录确认" ref={dialog}
    onClose={onClose} onClick={e => { if (e.target === e.currentTarget) { dialog.current?.close(); onClose() } }}>
    <div>
      <header><strong>打开目录</strong><button aria-label="关闭" onClick={() => { dialog.current?.close(); onClose() }}>×</button></header>
      {expired ? <p role="alert" data-trust-expired>选择已过期，请重选。</p> : <div>
        <fieldset disabled={!!busy}>
          <strong data-trust-path>{info.candidate}</strong>
          {trust?.trustAvailable === true && <small data-trust-source>
            {trust.direct && trust.inherited ? '直接授权 + 父级继承并存'
              : trust.direct ? '已直接授权' : trust.inherited ? `继承自 ${trust.inheritedFrom ?? '父目录'} 的信任` : '未信任（打开不授予信任）'}
          </small>}
          <small>信任允许 AtlasCode 在此目录及子目录按其策略执行；默认不授予，可随时在此撤销（仅影响本目录直接授权）。</small>
          {/* W1 收口小改（F-05-01 裁定 2026-12-21）：跨实例授权落宿主实例根 =
              A 契约设计语义（trust CLI 只写己根）——用户可感面显文化。 */}
          <small data-trust-instance-scope>此授权作用于当前实例的 AtlasCode 配置根；其他实例需在其内另行授权。</small>
          {trust?.trustAvailable === false && <p role="alert" data-trust-unavailable>
            当前 AtlasCode（{trust.version ?? '未知版本'}）不支持目录信任管理，可仅打开。</p>}
          <div className="project-actions">
            <button data-trust-open-only ref={openOnlyButton} onClick={() => void confirm('openOnly')}>仅打开</button>
            {trust?.trustAvailable === true && <button data-trust-grant onClick={() => void confirm('trustAndOpen')}>信任并打开</button>}
            <button data-trust-cancel onClick={() => { dialog.current?.close(); onClose() }}>取消</button>
          </div>
          {trust?.trustAvailable === true && trust.direct && <button data-trust-revoke onClick={() => void revoke()}>撤销此目录信任</button>}
        </fieldset>
        <div role="status" data-trust-feedback>
          {busy === 'trustAndOpen' ? '正在写入信任并打开…' : busy === 'openOnly' ? '正在打开工作区…' : busy === 'revoke' ? '正在撤销…' : notice}
          {trustNotice && <span data-trust-notice>{trustNotice}</span>}
        </div>
      </div>}
    </div>
  </dialog>
}

type ProjectActivity = { path: string; name: string; unavailable?: true; sessions: Array<{
  sessionId: string; title: string | null; running: boolean; awaitingDecision: number; questions: number
}> }

type ProjectSession = { sessionId: string; title: string | null }

function RecentProject({ project, onOpen }: { project: Project; onOpen: (sessionId?: string) => void }) {
  const [rows, setRows] = useState<ProjectSession[]>()
  const [failed, setFailed] = useState(false)
  const expansionKey = 'atlasweb.project.expanded.' + project.path
  const [open, setOpen] = useState(() => {
    try { return sessionStorage.getItem(expansionKey) === '1' }
    catch { return false }
  })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!open || !project.available) return
    const abort = new AbortController()
    setFailed(false)
    void fetch('/api/projects', {
      method: 'POST', signal: abort.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sessions', path: project.path }),
    }).then(async response => {
      if (!response.ok) throw new Error('projects unavailable')
      const { sessions } = await response.json()
      if (!abort.signal.aborted) setRows(sessions)
    }).catch(() => { if (!abort.signal.aborted) setFailed(true) })
    return () => abort.abort()
  }, [open, project.path, project.available, attempt])
  return <details className="project-session-group" data-project-group="recent" open={open} onToggle={event => {
    const expanded = event.currentTarget.open
    setOpen(expanded)
    try {
      if (expanded) sessionStorage.setItem(expansionKey, '1')
      else sessionStorage.removeItem(expansionKey)
    } catch { /* The disclosure remains usable without browser storage. */ }
  }}>
    <summary title={project.path}><FolderSimple size={16} aria-hidden="true" /><span>{project.name}</span></summary>
    {!project.available ? <small>目录不可用</small> : <div className="project-session-rows" aria-busy={rows === undefined && !failed}>
      {failed ? <button type="button" onClick={() => setAttempt(value => value + 1)}>重试加载会话</button>
        : rows?.length ? rows.map(row => <button type="button" key={row.sessionId}
          data-project-session={row.sessionId} title={row.title || '未命名会话'} onClick={() => onOpen(row.sessionId)}>
          {row.title || '未命名会话'}</button>)
        : <small>{rows ? '暂无活跃会话' : '正在加载会话…'}</small>}
      <button type="button" className="project-session-new" onClick={() => onOpen()}><Plus size={14} aria-hidden="true" /> 在此项目新建会话</button>
    </div>}
  </details>
}

export function ProjectMenu({ onNew, fallback, children, controls, onCurrent, onOpenCurrent }: {
  onNew?: () => void; fallback?: React.ReactNode; children?: React.ReactNode; controls?: React.ReactNode
  onCurrent?: (name: string) => void
  onOpenCurrent?: (sessionId: string) => void
}) {
  const grouped = children !== undefined
  const [activity, setActivity] = useState<ProjectActivity[]>([])
  const [activityUnavailable, setActivityUnavailable] = useState(false)
  const [data, setData] = useState<Projects>()
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  // W1 两步拆分：候选选择引用（宿主暂存——短期单次绑定来源；actor 服务端从认
  // 证 cookie 派生，页面零身份自报——安全复审核 1）。
  const [selection, setSelection] = useState<{ ref: string; candidate: string; sessionId?: string }>()
  const [expanded, setExpanded] = useState(true)
  const dialog = useRef<HTMLDialogElement>(null)
  async function action(action: string, path?: string, alias?: string, sessionId?: string) {
    setBusy(action)
    setNotice('')
    try {
      const result = await fetch('/api/projects', {method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({action, path, alias})})
      if (!result.ok) throw new Error()
      const value = await result.json()
      if (typeof value.url === 'string') {
        const target = new URL(value.url)
        if (sessionId) target.searchParams.set('session', sessionId)
        window.location.assign(target.href)
        return
      }
      if (value.selectionRef !== undefined) {
        // W1 两步：候选已暂存 → 三选对话框（宿主零切换）。
        setSelection({ ref: value.selectionRef, candidate: value.candidate, sessionId })
        dialog.current?.close()
        return
      }
      if (!value.current) throw new Error()
      setData(value)
      setEditing(false)
      if (['manager', 'vscode', 'terminal'].includes(action)) dialog.current?.close()
    } catch { setNotice('操作失败，请检查目录是否存在或重新打开项目。') }
    finally { setBusy('') }
  }
  useEffect(() => { void action('list') }, [])
  useEffect(() => {
    if (!grouped) return
    const lifetime = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      if (!document.hidden) {
        try {
          const response = await fetch('/api/projects', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'activity' }),
            signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(4000)]),
          })
          if (!response.ok) throw new Error('Project activity unavailable')
          const { projects } = await response.json() as { projects: ProjectActivity[] }
          if (!lifetime.signal.aborted) {
            setActivity(projects)
            setActivityUnavailable(false)
          }
        } catch {
          if (!lifetime.signal.aborted) {
            setActivity([])
            setActivityUnavailable(true)
          }
        }
      }
      if (!lifetime.signal.aborted) timer = setTimeout(refresh, 2500)
    }
    void refresh()
    return () => { lifetime.abort(); clearTimeout(timer) }
  }, [grouped])
  const current = data?.current
  useEffect(() => { if (current) onCurrent?.(current.name) }, [onCurrent, current?.name])
  const recent = data?.recent ?? []
  const platform = data?.platform
  function show() { dialog.current?.showModal(); if (!busy) void action('list') }
  return <>
    {children !== undefined ? <>
      {(activity.length > 0 || activityUnavailable) && <details className="project-session-group project-activity" data-project-activity>
        <summary>项目待办{activity.some(project => project.sessions.length > 0) &&
          ` · ${activity.reduce((total, project) => total + project.sessions.length, 0)}`}</summary>
        {activityUnavailable && <small role="status">项目活动暂不可查</small>}
        {activity.map(project => <div key={project.path} className="project-session-rows" data-activity-project={project.name}>
          <strong>{project.name}</strong>
          {project.unavailable && <small>活动状态待核实</small>}
          {project.sessions.map(row => <button key={row.sessionId} type="button" data-activity-session={row.sessionId}
            data-close-sidebar={project.path === current?.path || undefined}
            disabled={!!busy} onClick={() => {
              if (project.path === current?.path) onOpenCurrent?.(row.sessionId)
              else void action('resumeSession', project.path, undefined, row.sessionId)
            }}>
            <span>{row.title || '当前任务'}</span>
            <small>{[row.questions ? `待回答 ${row.questions}` : '',
              row.awaitingDecision ? `待审批 ${row.awaitingDecision}` : '',
              !row.questions && !row.awaitingDecision ? (row.running ? '执行中' : '等待执行') : ''].filter(Boolean).join(' · ')}</small>
          </button>)}
        </div>)}
      </details>}
      <section className="project-session-group" data-project-group="current" aria-label={current?.name ?? '当前项目'}>
        <div className="project-group-header">
          <button type="button" className="project-group-toggle" aria-expanded={expanded}
            onClick={() => setExpanded(value => !value)}>
            <CaretDown size={12} aria-hidden="true" /><FolderSimple size={16} aria-hidden="true" />
            <span title={current?.path}>{current?.name ?? '当前项目'}</span>
          </button>
          {current && <button type="button" className="project-group-menu" data-workspace-option="main" aria-label="管理项目"
            title="管理项目" aria-haspopup="dialog" onClick={show}><DotsThree size={20} aria-hidden="true" /></button>}
        </div>
        <div hidden={!expanded}>{controls}{children}</div>
      </section>
      {recent.filter(row => !row.isCurrent).map(project => <RecentProject key={project.path} project={project}
        onOpen={sessionId => { if (!busy) void action(sessionId ? 'resumeSession' : 'switch', project.path, undefined, sessionId) }} />)}
    </> : current
      ? <button type="button" className="project-trigger web-code-workspaces-option" data-workspace-option="main"
        title={current.path} aria-haspopup="dialog" onClick={show} onContextMenu={e => {e.preventDefault(); show()}}>
        <span>{current.name}</span> <span aria-hidden="true">▾</span>
      </button>
      : fallback}
    {!dialog.current?.open && children !== undefined && notice && <p role="status">{notice}</p>}
    {current &&     <dialog className="project-menu" aria-label="工作区管理" ref={dialog} onClose={() => setEditing(false)}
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
          {onNew && <button data-close-sidebar onClick={() => {dialog.current?.close(); onNew()}}>新会话</button>}
          {data?.manager && <button onClick={() => void action('manager')}>{platform === 'darwin' ? '在 Finder 中打开' : platform === 'win32' ? '在文件资源管理器中打开' : '在文件管理器中打开'}</button>}
          {data?.vscode && <button onClick={() => void action('vscode')}>使用 VS Code 打开</button>}
          {data?.terminal && <button onClick={() => void action('terminal')}>在终端中打开</button>}
          <hr />
          {data?.picker ? <button className="project-pick" onClick={() => void action('pick')}><Plus size={14} aria-hidden='true' /> 打开文件夹…</button>
            : <small>在终端运行 atlasweb --workdir 目录路径 打开其他项目。</small>}
          {recent.length > 0 && <small>最近打开</small>}
          {recent.map(row => <div key={row.path} className="project-row">
            <button disabled={!row.available} onClick={() => void action('switch', row.path)}>
              {/* 当前行保留（F4 UX 裁 2026-12-21）：已打开项目复用同一信任管理入口。 */}
              {row.isCurrent && <span className="project-current-badge">当前 </span>}{row.name}{!row.available && ' · 目录不可用'}<small>{row.path}</small></button>
            <button aria-label={'从最近打开移除 ' + row.name} title="移除记录，保留文件" onClick={() => void action('remove', row.path)}>×</button>
          </div>)}
        </fieldset>
        <div role="status">{busy === 'pick' ? '请在系统窗口中选择文件夹…' : notice}</div>
      </div>
    </dialog>}
    {selection && <TrustDialog info={selection} onClose={() => setSelection(undefined)} />}
  </>
}
