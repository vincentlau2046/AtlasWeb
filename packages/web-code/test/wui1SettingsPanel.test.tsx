// W-UI-1 T1（工单 docs/2026-12-03-wui1-visual-system-ticket.md §4 T1，v1.1 重锚形）：
// W-FC-5 分账缺陷（切换控制 UI 读面断）unit 腿——真 ThemeSettingsStore 线形
// （web-brand host.ts getSnapshot 包裹形 {value}）下面板读面。
//
// 预注册红面（对现码）：面板直读 snapshot.preference → 包裹形下 undefined
// → data-settings-preference 缺席 + 三态选中态缺失 + 数值输入 value 缺失
// （main.tsx:110 as-unknown-as cast 掩盖的同形断裂——cast 即缺陷面）。
//
// 修复形（ledger Ruling 契约对齐）：ThemeSettingsLike.getSnapshot → 包裹形
//（≅ dsh ThemeSettingsHost 真形）+ 面板 useSyncExternalStore 订阅（点按后
// 选中态活更新——SSR 面 renderToString 测初渲染，活更新面归 pw L1 腿）+
// 空档 display 默认值（'system' + 16/13/13，对表 web-brand host defaultSection，
// web-code 零跨包依赖不导入——字面注记锚）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { SettingsPanel, type ThemeSettingsLike } from '../src/settings/settingsPanel.tsx'

/** 真 store 线形 mock（包裹形 getSnapshot；W-UI-1 契约对齐后 cast 已摘——
 * 本 mock 即合同真形，section 引用稳定钉 useSyncExternalStore）。 */
function wrapperHost(
  section?: Partial<{ preference: string; fontSize: number; codeFontSize: number; terminalFontSize: number }>,
): ThemeSettingsLike {
  const value = section === undefined
    ? undefined
    : {
        preference: 'system',
        fontSize: 16,
        codeFontSize: 13,
        terminalFontSize: 13,
        textFontFamily: '',
        codeFontFamily: '',
        terminalFontFamily: '',
        ...section,
      }
  return {
    getSnapshot: () => ({ value }),
    set: () => {},
    subscribe: () => () => {},
  }
}

describe('W-UI-1 T1 SettingsPanel 读面（W-FC-5 分账：真 store 包裹形）', () => {
  test('dark section → data-settings-preference=dark + 唯一选中态 + 数值面', () => {
    const html = renderToString(
      <SettingsPanel themeHost={wrapperHost({ preference: 'dark', fontSize: 18 })} defaultOpen />,
    )
    expect(html).toContain('data-settings-panel')
    expect(html).toContain('data-settings-preference="dark"')
    // 三态中恰 dark 选中（selected 属性恰 1 处，且落 dark 钮）。
    expect(html.match(/data-settings-selected/g)?.length).toBe(1)
    expect(html).toContain('data-settings-option="dark" data-settings-selected="true"')
    // 数值输入受控面：store 值直出（18 = fontSize 覆写）。
    expect(html).toContain('value="18"')
  })

  test('empty storage（value undefined）→ display 默认 fail-closed（system + 16）', () => {
    const html = renderToString(<SettingsPanel themeHost={wrapperHost()} defaultOpen />)
    expect(html).toContain('data-settings-panel')
    expect(html).toContain('data-settings-preference="system"')
    expect(html).toContain('value="16"')
  })
})
