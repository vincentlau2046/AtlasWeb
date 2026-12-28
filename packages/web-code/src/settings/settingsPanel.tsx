import { ProviderSettingsPanel } from './ProviderSettingsPanel'
import { McpPanel } from './McpPanel'
import { ProjectContextPanel } from '../views/ProjectContextPanels.tsx'
import { useState, useSyncExternalStore } from 'react'

/** 主题设置节（web-theme ThemeSettings 字面同构——preference 值域 fail-closed
 * 校验在上游 web-brand host，web-code 零跨包依赖）。 */
export interface ThemeSettingsSection {
  preference: string
  fontSize: number
  codeFontSize: number
  terminalFontSize: number
  textFontFamily: string
  codeFontFamily: string
  terminalFontFamily: string
}

/** Structural theme-settings face（dsh ThemeSettingsHost 操作性子集，包裹形）。 */
export interface ThemeSettingsLike {
  getSnapshot(): { value: ThemeSettingsSection | undefined }
  set(field: string, value: number | string): void
  subscribe(listener: () => void): () => void
}

/** 空档 display 默认值（web-brand host defaultSection 同值锚注记）。 */
const DISPLAY_DEFAULTS: ThemeSettingsSection = {
  preference: 'system',
  fontSize: 16,
  codeFontSize: 13,
  terminalFontSize: 13,
  textFontFamily: '',
  codeFontFamily: '',
  terminalFontFamily: '',
}

export interface SettingsPanelProps {
  themeHost: ThemeSettingsLike | null
  defaultOpen?: boolean
  workspaceId?: string
  transport?: Pick<import("../execution/executionController").ExecutionTransport, "post">
}

const PREFERENCES = ['light', 'dark', 'system'] as const
const fieldLabels = { fontSize: '正文字号', codeFontSize: '代码字号', terminalFontSize: '终端字号' }
const SIZE_FIELDS = ['fontSize', 'codeFontSize', 'terminalFontSize'] as const

export function SettingsPanel({ themeHost, defaultOpen = false, transport, workspaceId }: SettingsPanelProps) {
  const [category, setCategory] = useState<'appearance' | 'engine' | 'mcp' | 'providers' | 'context'>('appearance')
  const [diagnosis, setDiagnosis] = useState('')
  async function checkEngine() {
    if (!transport) return
    setDiagnosis('正在检测…')
    try {
      const {status, body} = await transport.post('/execution/cli-health', {})
      const {state, version} = (body ?? {}) as {state?: string; version?: string}
      setDiagnosis(status !== 200 ? '无法连接执行服务' : state === 'ready' ? 'AtlasCode ' + version + ' 可启动' :
        state === 'missing' ? '未找到 AtlasCode，请安装后重试' :
        state === 'old' ? 'AtlasCode ' + version + ' 需要升级' : '无法识别 AtlasCode 版本')
    } catch {
      setDiagnosis('无法连接执行服务')
    }
  }
  const [open, setOpen] = useState(defaultOpen)
  // 活订阅：store value 引用稳定（wrapper 内层），写后 notify → 重渲染。
  // getServerSnapshot 同形（SSR 初渲染 = 当前值；renderToString 腿兼容）。
  const value = useSyncExternalStore(
    themeHost?.subscribe ?? noopSubscribe,
    () => themeHost?.getSnapshot().value,
    () => themeHost?.getSnapshot().value,
  )
  if (themeHost === null) return null
  const section = value ?? DISPLAY_DEFAULTS
  if (!open) {
    return (
      <div className='web-code-settings' data-settings-root>
        <button type='button' data-settings-toggle onClick={() => setOpen(true)}>设置</button>
      </div>
    )
  }
  return (
    <div className='web-code-settings' data-settings-root>
      <button type='button' data-settings-toggle onClick={() => setOpen(false)}>设置</button>
      <div className={category === 'providers' ? 'web-code-settings-panel web-code-provider-popover' : 'web-code-settings-panel'} data-settings-panel data-settings-preference={section.preference}>
        {transport && <nav aria-label='设置分类'>
          <button type='button' aria-pressed={category === 'appearance'} onClick={() => setCategory('appearance')}>外观</button>
          <button type='button' aria-pressed={category === 'engine'} onClick={() => setCategory('engine')}>引擎诊断</button>
          {workspaceId && <button type='button' aria-pressed={category === 'providers'} onClick={() => setCategory('providers')}>模型与供应商</button>}
          {workspaceId && <button type='button' aria-pressed={category === 'mcp'} onClick={() => setCategory('mcp')}>MCP</button>}
          {workspaceId && <button type='button' aria-pressed={category === 'context'} onClick={() => setCategory('context')}>项目上下文</button>}
        </nav>}
        {category === 'providers' && workspaceId && transport ? <ProviderSettingsPanel key={workspaceId} transport={transport} workspaceId={workspaceId} /> : category === 'mcp' && workspaceId && transport ? <McpPanel key={workspaceId} transport={transport} workspaceId={workspaceId} /> : category === 'context' && workspaceId && transport ? <ProjectContextPanel key={workspaceId} transport={transport} workspaceId={workspaceId} /> : category === 'engine' && transport ? <section aria-label='引擎诊断'>
          <button type='button' disabled={diagnosis === '正在检测…'} onClick={() => void checkEngine()}>检测 AtlasCode</button>
          <p role='status'>{diagnosis || '检测本机 CLI 版本与启动情况。模型连接可通过发送任务验证。'}</p>
        </section> : <>
        <div className='web-code-settings-row' data-settings-field="preference">
          <span>主题</span>
          {PREFERENCES.map(preference => (
            <button
              type='button'
              key={preference}
              data-settings-option={preference}
              data-settings-selected={section.preference === preference || undefined}
              onClick={() => themeHost.set('preference', preference)}
            >
              {{ light: '浅色', dark: '深色', system: '系统' }[preference]}
            </button>
          ))}
        </div>
        {SIZE_FIELDS.map(field => (
          <div className='web-code-settings-row' key={field} data-settings-field={field}>
            <span>{fieldLabels[field]}</span>
            <input
              aria-label={fieldLabels[field]}
              type='number'
              value={section[field]}
              min={8}
              max={32}
              onChange={event => {
                const value = Number(event.currentTarget.value)
                if (Number.isFinite(value)) themeHost.set(field, value)
              }}
            />
          </div>
        ))}
        </>}
      </div>
    </div>
  )
}

/** host 缺席时的订阅 noop（hook 序稳定——null 早退在 hook 之后）。 */
function noopSubscribe(listener: () => void): () => void {
  void listener
  return () => {}
}
