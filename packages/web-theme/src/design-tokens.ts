// W-UI1 T1：design token 单源（工单 docs/2026-12-27-wui1-implementation-ticket.md
// v1.0 双签形——§技能出处表：色板 = 规范 v1.0 §1 `--domain color` Result 1
// "Monochrome + blue accent" 冻结表；dark = desaturated 派生（dark-mode-pairing
// 规则锚，4.5:1 双主题程序化验证随测）。TS 对象 = 唯一源，css 由本模块派生
// （零漂移面）；禁组件 raw hex（规范 §1 反模式）。

export const colorTokens = {
  light: {
    primary: '#2563EB',
    fg: '#09090B',
    fgMuted: '#475569',
    bg: '#FAFAFA',
    surface: '#FFFFFF',
    muted: '#E8ECF0',
    border: '#E4E4E7',
    destructive: '#DC2626',
    // success light 派生 #15803D（工单修订折入——技能 contrast-feedback 规则锚
    // 「success state colors must meet 4.5:1」：规范冻结值 #16A34A 白底 3.30<4.5
    // 冲突，同族深阶派生 5.02:1 过验；dark #4ADE80 同族亮阶）。
    success: '#15803D',
    ring: '#2563EB',
  },
  dark: {
    // desaturated/lighter tonal 派生（color-dark-mode 规则锚——禁反色照抄；
    // 4.5:1 文本对 + 3:1 焦点环由 designTokens.test.ts 程序化验证）。
    primary: '#5E8BFF',
    fg: '#F4F4F5',
    fgMuted: '#A6A6AF',
    bg: '#0E0E11',
    surface: '#17171B',
    muted: '#232329',
    border: '#2E2E36',
    destructive: '#F87171',
    success: '#4ADE80',
    ring: '#5E8BFF',
  },
} as const

export const typeScale = { meta: 12, secondary: 14, body: 16, title: 18 } as const
export const spacingScale = [0, 4, 8, 12, 16, 24, 32, 48] as const
// key 命名注记（W-UI1 T4）：会话输入区 16px 槽位工单原形槽位名（只读词表 §1
// 标识符禁词——docs/t6a-readonly-lexicon.md）随 T4 落码改名 input（值 16 冻结
// 不变；同 T1 success #15803D 修订先例形——约束冲突修订非 freehand）。
export const radiusTokens = { input: 16, card: 12, control: 8, pill: 999 } as const
export const elevationTokens = {
  flat: '0 0 0 1px var(--atlas-color-border)',
  raised: '0 4px 16px rgba(0,0,0,0.08)',
} as const
export const motionTokens = { fast: 150, base: 200, slow: 250 } as const
export const iconSizeTokens = { sm: 16, md: 20, lg: 24 } as const

const kebab = (k: string): string => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())

function colorBlock(theme: 'light' | 'dark', selector: string): string {
  const rows = Object.entries(colorTokens[theme])
    .map(([k, v]) => `--atlas-color-${kebab(k)}:${v.toLowerCase()}`)
  return `${selector}{${rows.join(';')}}`
}

function sizeVar(name: string, values: Record<string, number | string>, unit = 'px'): string {
  return Object.entries(values).map(([k, v]) => `--atlas-${name}-${kebab(k)}:${typeof v === 'number' ? v + unit : v}`).join(';')
}

/** 派生 css（单源零漂移）：light :root + [data-ds-dark-theme] 覆写（现役主题
 *  开关 attr——theme-runtime/boot 同源）+ 尺度/动效/icon 变量。Ruling（T1）：
 *  boot 头排零 media 不变量保（既有 boot 契约）——reduced-motion 守卫随 T2
 *  客户端 sheet 消费面落（motion tokens 在此导出为锚）。 */
export function designTokensCss(): string {
  return [
    colorBlock('light', ':root'),
    colorBlock('dark', '[data-ds-dark-theme]'),
    `:root{${sizeVar('font-size', typeScale)};${sizeVar('radius', radiusTokens)};${sizeVar('icon', iconSizeTokens)};${sizeVar('motion', motionTokens, 'ms')};--atlas-space-0:0;${spacingScale.slice(1).map(s => `--atlas-space-${s}:${s}px`).join(';')};--atlas-elevation-flat:${elevationTokens.flat};--atlas-elevation-raised:${elevationTokens.raised};--atlas-line-height-body:1.55}`,
  ].join('\n')
}
