// B3（工单 §R-B3-3，F9 无空壳开关）——设置面板：只渲染注入设置面（现产品
// 唯一受支持设置族 = 主题）；host 缺席 → 零渲染 fail-closed。host 以结构接口
// 注入（web-brand ThemeSettingsStore 满足此形），web-code 保持零跨包依赖。
//
// W-UI-1 T1（工单 docs/2026-12-03-wui1-visual-system-ticket.md §4 T1，v1.1
// 重锚形）——W-FC-5 分账缺陷修复（读面断）：ThemeSettingsLike.getSnapshot
// 由直出形改**包裹形** { value }（≅ dsh ThemeSettingsHost / web-brand
// ThemeSettingsStore 真线形——B3 头注「store 结构面满足此形」的实现形）；
// main.tsx 的 as-unknown-as cast 随之摘除（结构满足由 tsc 执法）。面板改
// useSyncExternalStore 订阅——点按后选中态活更新（B3 原形 getSnapshot 每
// 渲染读一次、set 后不重渲染 = 选中态停滞）。空档（value undefined =
// storage 空且零写）display 默认值 fail-closed：'system' + 16/13/13（对表
// web-brand host.ts defaultSection；web-code 零跨包依赖，字面锚注记）。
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
}

const PREFERENCES = ['light', 'dark', 'system'] as const
const fieldLabels = { fontSize: '正文字号', codeFontSize: '代码字号', terminalFontSize: '终端字号' }
const SIZE_FIELDS = ['fontSize', 'codeFontSize', 'terminalFontSize'] as const

export function SettingsPanel({ themeHost, defaultOpen = false }: SettingsPanelProps) {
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
      <div className='web-code-settings-panel' data-settings-panel data-settings-preference={section.preference}>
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
      </div>
    </div>
  )
}

/** host 缺席时的订阅 noop（hook 序稳定——null 早退在 hook 之后）。 */
function noopSubscribe(listener: () => void): () => void {
  void listener
  return () => {}
}
