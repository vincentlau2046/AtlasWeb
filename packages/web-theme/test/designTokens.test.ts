// W-UI1 T1（工单 docs/2026-12-27-wui1-implementation-ticket.md v1.0 双签形——§技能出处表
// 色板行 + 图标行锚）：design token 单源契约腿。
// - §1 十语义色 light 逐字（规范冻结表）+ dark 成对（desaturated 派生——规范
//   dark-mode-pairing 规则锚）+ WCAG 4.5:1 双主题程序化验证（规范 §4 CRITICAL）。
// - designTokensCss() = TS 对象单源派生（css 零漂移面）（reduced-motion 守卫随 T2 客户端 sheet——boot 零 media 不变量）。
import { describe, expect, test } from 'bun:test'
import {
  colorTokens, typeScale, spacingScale, radiusTokens, elevationTokens, motionTokens, iconSizeTokens,
  designTokensCss,
} from '../src/design-tokens.ts'

const SPEC_LIGHT: Record<string, string> = {
  primary: '#2563EB', fg: '#09090B', fgMuted: '#475569', bg: '#FAFAFA', surface: '#FFFFFF',
  muted: '#E8ECF0', border: '#E4E4E7', destructive: '#DC2626', success: '#15803D', ring: '#2563EB',
}
// success = 规范冻结值 #16A34A 经技能 contrast-feedback 锚派生 #15803D（白底 3.30<4.5 冲突——工单修订形，非 freehand）。

function luminance(hex: string): number {
  const v = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

describe('W-UI1 T1 design token 单源契约', () => {
  test('§1 十语义色 light 逐字（规范冻结表）', () => {
    for (const [k, v] of Object.entries(SPEC_LIGHT)) {
      expect((colorTokens.light as Record<string, string>)[k], `light.${k}`).toBe(v)
    }
    expect(Object.keys(colorTokens.light).length).toBe(10)
  })

  test('dark 成对：同键集 + 合法 hex（desaturated 派生——dark-mode-pairing 规则锚）', () => {
    expect(Object.keys(colorTokens.dark).sort()).toEqual(Object.keys(colorTokens.light).sort())
    for (const v of Object.values(colorTokens.dark)) expect(/^#[0-9A-Fa-f]{6}$/.test(v)).toBe(true)
    // 派生方向钉：dark primary ≠ light 原值（desaturated/lighter 变体——禁反色照抄）。
    expect(colorTokens.dark.primary).not.toBe(colorTokens.light.primary)
    expect(colorTokens.dark.bg).not.toBe(colorTokens.light.bg)
  })

  test('WCAG 对比双主题程序化验证（§4 CRITICAL：文本 4.5 / 非文本 3.0）', () => {
    for (const theme of ['light', 'dark'] as const) {
      const t = colorTokens[theme] as Record<string, string>
      for (const [fg, bg] of [['fg', 'bg'], ['fg', 'surface'], ['fgMuted', 'bg'], ['fgMuted', 'surface'], ['primary', 'surface'], ['destructive', 'surface'], ['success', 'surface']] as const) {
        expect(contrast(t[fg], t[bg]), `${theme} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
      for (const [x, bg] of [['ring', 'bg']] as const) {
        expect(contrast(t[x], t[bg]), `${theme} ${x} vs ${bg}（焦点环非文本 3:1——focus-appearance 规则锚；border=装饰 hairline 不属此义）`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  test('designTokensCss：light 变量 + dark 覆写块 + 尺度/动效/icon 变量（reduced-motion 守卫随 T2 客户端 sheet——boot 零 media 不变量）', () => {
    const css = designTokensCss()
    expect(css).toContain('--atlas-color-primary:#2563eb')
    expect(css).toContain('--atlas-color-bg:#0e0e11')
    expect(css).toContain('[data-ds-dark-theme]')
    expect(css).toContain('--atlas-font-size-body:16px')
    expect(css).toContain('--atlas-motion-base:200ms')
    expect(css).toContain('--atlas-icon-md:20px')
    expect(css).toContain('--atlas-radius-input:16px')
    // success 派生（技能 contrast-feedback 锚——规范值 3.30<4.5 冲突修订形）。
    expect(css).toContain('--atlas-color-success:#15803d')
    // 单源零漂移：TS 表全量出现在 css（每键至少一次）。
    for (const [k, v] of Object.entries(colorTokens.light)) {
      expect(css).toContain(`--atlas-color-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}:${v.toLowerCase()}`)
    }
  })

  test('boot 接线：bootThemeInjections 头排携带 token 变量（boot-theme 同源注入）', async () => {
    const { bootThemeInjections } = await import('../src/boot-theme.ts')
    const rows = bootThemeInjections('light', { text: 14, code: 11, terminal: 13 }, { text: '', code: '', terminal: '' })
    const head = rows.find(r => r.kind === 'style')
    expect(head && 'text' in head && head.text.includes('--atlas-color-primary:#2563eb')).toBe(true)
  })

  test('token 注入活体通路：STYLES registry 注册 designTokensCss（installThemeStyles 挂 head 实通路——motion.css 同通路先例）', async () => {
    // ④活体首验揭出（2026-12-28 live :8940）：bootThemeInjections 自 dsh 移植起
    // 零消费方（repo-wide grep 实证）——T1 接线错靶，token 定义串全 bundle 零在，
    // 全部 var(--atlas-*) 落 fallback。活体通路 = STYLES registry（9 sheet 实挂）。
    const src = await import('../src/client/styles.ts')
    const sheets = (src as { STYLES?: readonly unknown[] }).STYLES
      ?? Object.values(src).find(v => Array.isArray(v)) as readonly unknown[] | undefined
    expect(Array.isArray(sheets), 'STYLES 导出在场').toBe(true)
    const names = (sheets as readonly [string, string][]).map(([name]) => name)
    expect(names).toContain('design-tokens.css')
    const entry = (sheets as readonly [string, string][]).find(([name]) => name === 'design-tokens.css')
    expect(entry![1]).toContain('--atlas-color-primary:#2563eb')
    expect(entry![1]).toContain('--atlas-radius-input:16px')
  })

  test('尺度族导出完备（字阶/spacing/radius/elevation/motion/icon）', () => {
    expect(typeScale).toMatchObject({ meta: 12, secondary: 14, body: 16, title: 18 })
    expect(spacingScale).toEqual([0, 4, 8, 12, 16, 24, 32, 48])
    expect(radiusTokens).toMatchObject({ input: 16, card: 12, control: 8, pill: 999 })
    expect(Object.keys(elevationTokens)).toEqual(['flat', 'raised'])
    expect(motionTokens).toMatchObject({ fast: 150, base: 200, slow: 250 })
    expect(iconSizeTokens).toMatchObject({ sm: 16, md: 20, lg: 24 })
  })
})
