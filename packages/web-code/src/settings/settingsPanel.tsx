import { ArrowLeft, CaretRight, Cpu, Folder, Info, Palette, Plugs, X } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { ProviderSettingsPanel, type ProviderDraft } from './ProviderSettingsPanel'
import { McpPanel } from './McpPanel'
import { ProjectContextPanel } from '../views/ProjectContextPanels'
import type { ExecutionTransport } from '../execution/executionController'

export interface ThemeSettingsSection {
  preference: string
  fontSize: number
  codeFontSize: number
  terminalFontSize: number
  textFontFamily: string
  codeFontFamily: string
  terminalFontFamily: string
}

export interface ThemeSettingsLike {
  getSnapshot(): { value: ThemeSettingsSection | undefined }
  set(field: string, value: number | string): void
  subscribe(listener: () => void): () => void
}

const DISPLAY_DEFAULTS: ThemeSettingsSection = {
  preference: 'system', fontSize: 16, codeFontSize: 13, terminalFontSize: 13,
  textFontFamily: '', codeFontFamily: '', terminalFontFamily: '',
}

type Transport = Pick<ExecutionTransport, 'post'>
const categories = [
  ['appearance', '外观', Palette],
  ['providers', '模型与供应商', Cpu],
  ['mcp', '工具与集成', Plugs],
  ['context', '工作区', Folder],
  ['engine', '关于与诊断', Info],
] as const
type Category = typeof categories[number][0]
type SettingsRoute = { owner: string; category: Category | null }

interface SettingsPanelProps {
  themeHost: ThemeSettingsLike | null
  defaultOpen?: boolean
  source?: HTMLButtonElement
  onClose?(pending?: boolean): void
  workspaceId?: string
  transport?: Transport
  workspaces?: Array<{ workspaceId: string; label?: string; name?: string }>
  onWorkspace?(id: string): void
  sessionModel?: string
  nextModel?: string
  nextModelUnavailable?: boolean
  pendingCount?: number
  version?: string
}

const preferences = { light: '浅色', dark: '深色', system: '系统' } as const
const sizes = [
  ['fontSize', '正文字号', 10, 22],
  ['codeFontSize', '代码字号', 10, 16],
  ['terminalFontSize', '终端字号', 10, 20],
] as const
const noopSubscribe = () => () => {}

export function SettingsTrigger({ onOpen }: { onOpen(source: HTMLButtonElement): void }) {
  return <div className='web-code-settings' data-settings-root>
    <button type='button' data-settings-toggle data-close-sidebar onClick={event => onOpen(event.currentTarget)}>设置</button>
  </div>
}

export function SettingsPanel(props: SettingsPanelProps) {
  if (!props.themeHost) return null
  if (!props.source && !props.defaultOpen && !props.onClose) return <StandaloneSettings {...props} />
  return <SettingsCenter {...props} themeHost={props.themeHost} />
}

function StandaloneSettings(props: SettingsPanelProps) {
  const [source, setSource] = useState<HTMLButtonElement>()
  return source ? <SettingsPanel {...props} source={source} onClose={() => setSource(undefined)} />
    : <SettingsTrigger onOpen={setSource} />
}

function SettingsCenter({ themeHost, source, onClose, workspaceId, transport, workspaces,
  onWorkspace, sessionModel, nextModel, nextModelUnavailable, pendingCount, version }: SettingsPanelProps & { themeHost: ThemeSettingsLike }) {
  const owner = useId()
  const [category, setCategory] = useState<Category | null>(null)
  const [draft, setDraft] = useState<ProviderDraft>()
  const [confirm, setConfirm] = useState<{ run: () => void }>()
  const [saving, setSaving] = useState(false)
  const root = useRef<HTMLElement>(null)
  const continuation = useRef<(() => void) | undefined>(undefined)
  const lastRoute = useRef<Category | null>(null)
  const closeNext = useRef<{ pending?: boolean } | undefined>(undefined)
  const popHandler = useRef<(event: PopStateEvent) => void>(() => {})
  const section = useSyncExternalStore(themeHost.subscribe ?? noopSubscribe,
    () => themeHost.getSnapshot().value, () => themeHost.getSnapshot().value) ?? DISPLAY_DEFAULTS
  const active = category ?? 'appearance'

  function push(next: Category | null, replace = false) {
    const route: SettingsRoute = { owner, category: next }
    const entry = { ...history.state, atlasSettings: route }
    if (replace) history.replaceState(entry, '')
    else history.pushState(entry, '')
    lastRoute.current = next
    setCategory(next)
  }

  function guard(run: () => void) {
    if (saving || draft?.busy) return
    if (draft?.dirty) setConfirm({ run })
    else run()
  }

  function back(close = false, pending = false) {
    if (!source) return onClose?.(pending)
    if (close || category === null) closeNext.current = { pending }
    history.go(close && category !== null ? -2 : -1)
  }

  popHandler.current = event => {
    const route = event.state?.atlasSettings as SettingsRoute | undefined
    if (continuation.current) {
      const run = continuation.current
      continuation.current = undefined
      if (route?.owner === owner) guard(run)
      return
    }
    const requested = closeNext.current
    closeNext.current = undefined
    if (!requested && (draft?.dirty || draft?.busy || saving)) {
      continuation.current = () => {
        closeNext.current = {}
        history.go(!route && lastRoute.current !== null ? -2 : -1)
      }
      history.go(!route && lastRoute.current !== null ? 2 : 1)
      return
    }
    if (route?.owner === owner) {
      lastRoute.current = route.category
      setCategory(route.category)
    } else onClose?.(requested?.pending)
  }

  useEffect(() => {
    if (!source) return
    push(null)
    const onPop = (event: PopStateEvent) => popHandler.current(event)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [source, owner])

  useEffect(() => {
    const title = root.current?.querySelector<HTMLElement>(category ? '[data-settings-heading]' : '[data-settings-title]')
    const frame = requestAnimationFrame(() => title?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [category])

  useEffect(() => {
    if (!draft?.dirty && !draft?.busy) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draft?.dirty, draft?.busy])

  function select(next: Category) {
    if (next === category) return
    guard(() => push(next, category !== null))
  }

  const workspacePicker = workspaces?.length ? <label className='settings-workspace-picker'>工作区
    <select value={workspaceId ?? ''} onChange={event => {
      const id = event.currentTarget.value
      guard(() => onWorkspace?.(id))
    }}>
      {!workspaceId && <option value='' disabled>选择工作区</option>}
      {workspaces.map(item => <option key={item.workspaceId} value={item.workspaceId}>
        {item.label ?? item.name ?? item.workspaceId}{(item.label ?? item.name) && ' · ' + item.workspaceId}
      </option>)}
    </select>
  </label> : <p>当前没有可用工作区。</p>

  return <section ref={root} className='web-code-settings-panel atlas-settings' data-settings-panel
    data-settings-detail={category !== null || undefined} data-settings-preference={section.preference}
    aria-labelledby={owner + '-title'} onKeyDown={event => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      if (confirm) setConfirm(undefined)
      else guard(() => back())
    }}>
    <header className='settings-header'>
      {category && <button type='button' className='settings-back' data-settings-back aria-label='返回设置分类'
        onClick={() => guard(() => back())}><ArrowLeft size={19} /></button>}
      <h1 id={owner + '-title'} data-settings-title tabIndex={-1}>设置</h1>
      <div className='settings-header-actions'>
        {!!pendingCount && <button type='button' data-settings-pending onClick={() => guard(() => back(true, true))}>处理待办 {pendingCount}</button>}
        {onClose && <button type='button' aria-label='返回会话' data-settings-close onClick={() => guard(() => back(true))}><X size={20} /></button>}
      </div>
    </header>
    <div className='settings-layout'>
      <nav aria-label='设置分类' className='settings-categories'>
        {categories.map(([id, label, Icon]) => <button key={id} type='button' data-settings-category={id}
          aria-current={active === id ? 'page' : undefined} onClick={() => select(id)}>
          <Icon size={18} aria-hidden='true' />{label}<CaretRight size={15} className='settings-category-chevron' aria-hidden='true' />
        </button>)}
      </nav>
      <div className='settings-detail' key={active}>
        <h2 tabIndex={-1} data-settings-heading>{categories.find(([id]) => id === active)?.[1]}</h2>
        {active === 'appearance' && <div className='settings-appearance'>
          <p>应用于此浏览器中的所有工作区。</p>
          <div className='web-code-settings-row' data-settings-field='preference'>
            <span>主题</span>
            <div role='group' aria-label='主题'>
              {(Object.keys(preferences) as Array<keyof typeof preferences>).map(value => <button type='button'
                key={value} data-settings-option={value} data-settings-selected={section.preference === value || undefined}
                aria-pressed={section.preference === value} onClick={() => themeHost.set('preference', value)}>
                {preferences[value]}
              </button>)}
            </div>
          </div>
          {sizes.map(([field, label, min, max]) => <label className='web-code-settings-row' key={field} data-settings-field={field}>
            <span>{label}</span>
            <input aria-label={label} type='number' value={section[field]} min={min} max={max} onChange={event => {
              const value = event.currentTarget.valueAsNumber
              if (Number.isInteger(value) && value >= min && value <= max) themeHost.set(field, value)
            }} />
          </label>)}
        </div>}
        {(active === 'providers' || active === 'mcp' || active === 'context') && workspacePicker}
        {(active === 'providers' || active === 'mcp' || active === 'context') && !workspaceId &&
          <p>选择工作区后可查看此分类。</p>}
        {active === 'providers' && workspaceId && transport && <>
          <dl className='settings-model-scope'>
            <dt>会话记录</dt><dd>{sessionModel ?? '引擎未报告'}</dd>
            <dt>下一轮选择</dt><dd>{nextModel || '跟随配置'}{nextModelUnavailable && ' · 当前不可用'}</dd>
          </dl>
          <ProviderSettingsPanel key={workspaceId} workspaceId={workspaceId} transport={transport} onDraft={setDraft} />
        </>}
        {active === 'mcp' && workspaceId && transport && <McpPanel key={workspaceId} workspaceId={workspaceId} transport={transport} />}
        {active === 'context' && workspaceId && transport && <ProjectContextPanel key={workspaceId} workspaceId={workspaceId} transport={transport} />}
        {active === 'engine' && <EngineSettings transport={transport} version={version} />}
        {!transport && active !== 'appearance' && active !== 'engine' && <p>当前连接为只读，设置服务不可用。</p>}
      </div>
    </div>
    {confirm && <LeaveSettings saving={saving} canSave={!!draft?.canSave}
      onStay={() => setConfirm(undefined)} onDiscard={() => { setConfirm(undefined); confirm.run() }}
      onSave={async () => {
        if (!draft) return
        setSaving(true)
        const ok = await draft.save()
        setSaving(false)
        setConfirm(undefined)
        if (ok) confirm.run()
      }} />}
  </section>
}

function LeaveSettings({ saving, canSave, onStay, onDiscard, onSave }: {
  saving: boolean; canSave: boolean; onStay(): void; onDiscard(): void; onSave(): Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className='settings-leave' onCancel={event => {
    event.preventDefault()
    if (!saving) onStay()
  }}>
    <h2>保存设置更改？</h2>
    <p>此工作区还有未保存的输入。</p>
    <div>
      <button type='button' autoFocus disabled={saving} onClick={onStay}>继续编辑</button>
      <button type='button' disabled={saving} onClick={onDiscard}>放弃更改</button>
      <button type='button' disabled={saving || !canSave} onClick={() => void onSave()}>保存并离开</button>
    </div>
  </dialog>
}

function EngineSettings({ transport, version }: { transport?: Transport; version?: string }) {
  const [diagnosis, setDiagnosis] = useState('未检测')
  async function check() {
    if (!transport) return
    setDiagnosis('正在检测…')
    try {
      const { status, body } = await transport.post('/execution/cli-health', {})
      const result = body as { state?: string; version?: string } | null
      setDiagnosis(status !== 200 ? '无法连接执行服务'
        : result?.state === 'ready' ? 'AtlasCode ' + result.version + ' 可启动'
        : result?.state === 'missing' ? '未找到 AtlasCode'
        : result?.state === 'old' ? 'AtlasCode ' + result.version + ' 需要升级'
        : '无法识别 AtlasCode 版本')
    } catch { setDiagnosis('无法连接执行服务') }
  }
  return <section aria-label='引擎诊断'>
    <p>AtlasWeb {version ?? '版本未知'}</p>
    <p role='status'>{diagnosis}</p>
    {transport ? <button type='button' disabled={diagnosis === '正在检测…'} onClick={() => void check()}>检测 AtlasCode</button>
      : <p>当前连接无法检测引擎。</p>}
  </section>
}
