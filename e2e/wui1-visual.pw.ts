/**
 * W-UI-1「视觉系统专项」pw 腿（工单 docs/2026-12-03-wui1-visual-system-ticket.md
 * v1.1 §4，0.1.10 主波）。T1 主题系统接线腿（v1.1 重锚形——既有 web-theme 平台
 * 面断言，非新 token 体系）：切换腿 body[data-ds-dark-theme] 翻转 + design-platform
 * 暗别名生效 + views.css 暗臂 computed-style 在场 + presenter 状态断言 + 持久化
 * 经 ThemeSettingsStore + 跟随系统缺省 + 对比度双主题主场景（§2.7 硬钉）。
 *
 * 全部正断言走已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥 bun），
 * 禁源码宿主回退。只读宿主（launchInstalledBin + createSessionRoot seed）——
 * 主题腿零引擎消费，无 MINIMAL_PROFILE 需求。
 *
 * 预注册面对 0.1.9 冻结件（T1 前基线，台账 wui1 progress.md）：
 * - RED（T1 修形面）：L1 面板偏好态/选中态（W-FC-5 读面断——包裹形 store 下
 *   直读 undefined）；L2 面板重开后偏好态；L4 暗臂 computed-style（暗臂 0 规则）。
 * - GREEN（机制面，0.1.9 已通）：L1 body attr 翻转 + 暗别名值差；L2 body attr
 *   持久化；L3 跟随系统缺省 + media 活跟；L5 对比度地板（平台值护栏——双侧绿，
 *   红即平台回归）。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin,
  launchInstalledBinExecution, mkdtempSafe, type ExecutionHostHandle,
  type InstalledApp, type InstalledBinHandle,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wui1-visual')

let installed: InstalledApp
let sessionsRoot: string

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
  sessionsRoot = mkdtempSafe('wui1-sessions')
  createSessionRoot(sessionsRoot)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** 只读宿主开法：redeem → ?session 短样本（nav + 转录双面在场）。 */
async function openReadonlyApp(page: Page, host: InstalledBinHandle): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?session=short-0001`)
  await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
}

/** 面板打开态（设置 toggle 点开）。 */
async function openSettingsPanel(page: Page): Promise<void> {
  await page.locator('[data-settings-toggle]').click()
  await expect(page.locator('[data-settings-panel]')).toBeVisible()
}

/** body 暗属性在场断言（presenter/boot 双写者，属性面同一）。 */
async function expectDark(page: Page, on: boolean): Promise<void> {
  const attr = page.locator('body[data-ds-dark-theme]')
  if (on) await expect(attr).toHaveCount(1)
  else await expect(attr).toHaveCount(0)
}

// ——— L1 切换流：三态钮 → body attr 翻转 + 暗别名生效 + 面板活选中 ———

test('theme toggle: dark option flips palette attr + platform alias + panel live-selected', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)
    await openSettingsPanel(page)

    // 初态（缺省 system）：面板偏好态直出（W-FC-5 修复面——0.1.9 属性缺席红）。
    await expect(page.locator('[data-settings-panel]')).toHaveAttribute('data-settings-preference', 'system')
    await expectDark(page, false)

    // 点暗 → body attr 翻转（机制面）+ theme-source 属性（presenter 状态面）。
    await page.locator('[data-settings-option="dark"]').click()
    await expectDark(page, true)
    await expect(page.locator('html')).toHaveAttribute('data-ds-theme-source', 'dark')

    // design-platform 暗别名生效（computed 值差——alias 层暗块真值翻面）。
    const bgAlias = await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--dsw-alias-bg-layer-1').trim())
    expect(bgAlias).not.toBe('')
    expect(bgAlias.toLowerCase()).not.toBe('#fff')
    expect(bgAlias.toLowerCase()).not.toBe('#ffffff')

    // 面板活选中态（W-FC-5 修复面：useSyncExternalStore 订阅——0.1.9 set 后
    // 面板不重渲染，偏好态/选中态停滞 = 红）。
    await expect(page.locator('[data-settings-panel]')).toHaveAttribute('data-settings-preference', 'dark')
    await expect(page.locator('[data-settings-option="dark"]')).toHaveAttribute('data-settings-selected', 'true')
    await expect(page.locator('[data-settings-option="light"]')).not.toHaveAttribute('data-settings-selected')
  } finally {
    await host.close()
  }
})

// ——— L2 持久化：reload 后仍暗（store 持久化 → runtime adopt → presenter）———

test('theme persistence: dark survives reload via ThemeSettingsStore', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)
    await openSettingsPanel(page)
    await page.locator('[data-settings-option="dark"]').click()
    await expectDark(page, true)

    await page.reload()
    await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
    // 机制面（0.1.9 已通）：持久化 → boot/presenter 链 → body attr 存续。
    await expectDark(page, true)
    // 修复面（0.1.9 红）：面板重开后偏好态直出 dark。
    await openSettingsPanel(page)
    await expect(page.locator('[data-settings-panel]')).toHaveAttribute('data-settings-preference', 'dark')
    await expect(page.locator('[data-settings-option="dark"]')).toHaveAttribute('data-settings-selected', 'true')
  } finally {
    await host.close()
  }
})

// ——— L3 跟随系统缺省：system 解析 + media 活跟（prefers-color-scheme 仿真）———

test('theme system default: resolves via prefers-color-scheme and follows live media changes', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?session=short-0001`)
    await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
    // system 缺省 + OS 仿真暗 → 暗面（boot head + body script + presenter 三写者同向）。
    await expectDark(page, true)
    await expect(page.locator('html')).toHaveAttribute('data-ds-theme-source', 'system')

    // media 活跟：OS 翻亮 → presenter 即时撤暗（runtime media listener）。
    await page.emulateMedia({ colorScheme: 'light' })
    await expectDark(page, false)
    await expect(page.locator('html')).toHaveAttribute('data-ds-theme-source', 'system')
  } finally {
    await host.close()
  }
})

// ——— L4 views.css 暗臂（computed-style 断言——类在场不证效果，工单 §3-4）———

test('views.css dark arm: dialog scrim + shadow adapt computed values under dark palette', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)
    // 删除确认对话框（scrim + elevation 双暗臂消费面）。
    const row = page.locator('[data-session-list] [data-session-id]').first()
    await row.hover()
    await row.locator('[data-session-action="delete"]').click()
    await expect(page.locator('[data-delete-backdrop]')).toBeVisible()

    const readComputed = (): Promise<{ scrim: string; shadow: string }> => page.evaluate(() => {
      const backdrop = document.querySelector('[data-delete-backdrop]')
      const dialog = document.querySelector('[data-delete-dialog]')
      const bs = backdrop !== null ? getComputedStyle(backdrop) : null
      const ds = dialog !== null ? getComputedStyle(dialog) : null
      return {
        scrim: bs?.backgroundColor ?? '',
        shadow: ds?.boxShadow ?? '',
      }
    })
    const light = await readComputed()

    // 切暗（设置面板 → dark 钮；面板 absolute 于 sidebar header 且无 Esc 处理
    // 器——收起走 toggle click；面板开态遮 nav 行 hover 面，先收再开对话框）。
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-delete-backdrop]')).toHaveCount(0)
    await openSettingsPanel(page)
    await page.locator('[data-settings-option="dark"]').click()
    await expectDark(page, true)
    await page.locator('[data-settings-toggle]').click() // 收面板（无 Esc 处理器）
    await expect(page.locator('[data-settings-panel]')).toHaveCount(0)
    await row.hover()
    await row.locator('[data-session-action="delete"]').click()
    await expect(page.locator('[data-delete-backdrop]')).toBeVisible()
    const dark = await readComputed()

    // 暗臂 computed 差（0.1.9 暗臂 0 规则 → 双主题同值 = 红）。
    expect(dark.scrim).not.toBe(light.scrim)
    expect(dark.shadow).not.toBe(light.shadow)
    // 暗面 scrim 更深（token 收敛面：rgba 亮形 vs 暗形更深 alpha）。
    const alphaOf = (rgb: string): number => {
      const m = rgb.match(/rgba?\(([^)]+)\)/)
      if (m === null) return 1
      const parts = m[1].split(',').map(s => s.trim())
      return parts.length >= 4 ? Number(parts[3]) : 1
    }
    expect(alphaOf(dark.scrim)).toBeGreaterThanOrEqual(alphaOf(light.scrim))
  } finally {
    await host.close()
  }
})

// ——— L5 对比度地板（§2.7 硬钉：双主题主场景 ≥4.5；平台值护栏）———

test('contrast floor: transcript body text vs surface ≥4.5 in both palettes', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    const colors: Record<'light' | 'dark', string> = { light: '', dark: '' }
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto(host.redeemUrl)
      await page.goto(`${host.baseUrl}/?session=short-0001`)
      await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
      if (scheme === 'dark') await expectDark(page, true)

      const face = await page.evaluate(() => {
        // 色格式解析（T0-pw 2026-12-21）：直推波 token 引入 color-mix →
        // computed 为 color(srgb …) 宽域形——旧 rgba?() 正则不认（lum -1 →
        // 负比值假红）。canvas fillStyle 对 color(srgb) 原样回显不归一
        // （实探），故直接按分支解析 hex/rgb(a)/color(srgb)（分量 = 伽马
        // 编码 sRGB [0,1]，直入 lin）。
        const lum = (c: string): number => {
          const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*[\d.]+)?\)/.exec(c)
          let r: number, g: number, b: number
          if (srgb !== null) {
            r = Number(srgb[1])
            g = Number(srgb[2])
            b = Number(srgb[3])
          } else {
            const hex = /^#([0-9a-f]{6})$/i.exec(c)
            if (hex !== null) {
              const n = parseInt(hex[1]!, 16)
              r = ((n >> 16) & 255) / 255
              g = ((n >> 8) & 255) / 255
              b = (n & 255) / 255
            } else {
              const m = c.match(/rgba?\(([^)]+)\)/)
              if (m === null) return -1
              const parts = m[1]!.split(',').map(s => Number(s.trim()))
              r = parts[0]! / 255
              g = parts[1]! / 255
              b = parts[2]! / 255
            }
          }
          const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
          return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
        }
        const contrast = (fg: string, bg: string): number => {
          const l1 = lum(fg)
          const l2 = lum(bg)
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        }
        const body = document.querySelector('.web-code-message-body')
        if (body === null) return { ratio: -1, color: '' }
        const cs = getComputedStyle(body)
        let node: Element | null = body
        let bg = 'rgba(0, 0, 0, 0)'
        while (node !== null) {
          const c = getComputedStyle(node).backgroundColor
          if (c !== 'rgba(0, 0, 0, 0)') {
            bg = c
            break
          }
          node = node.parentElement
        }
        return { ratio: contrast(cs.color, bg), color: cs.color }
      })
      expect(face.ratio, `contrast ${scheme}`).toBeGreaterThanOrEqual(4.5)
      colors[scheme] = face.color
    }
    // W-UI-1 T2 勘误增强（T1 假绿堵面）：文本色随主题适配——:root 语义层冻结
    // 亮值时 fg/bg 同冻结成亮配对，比值照过；色差断言堵此类失败。
    expect(colors.dark, 'dark text adapts').not.toBe(colors.light)
  } finally {
    await host.close()
  }
})

// ——— L6 elevation 家族（W-UI-1 T2）：token 在场 + 消费面 computed + 暗臂差 ———

test('elevation family: tokens defined + dialog/panel/card consumption + dark-arm delta', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)

    // 面板（--elevation-2 消费面）。
    await openSettingsPanel(page)
    const panel = await page.evaluate(() => {
      const el = document.querySelector('[data-settings-panel]')
      const cs = el !== null ? getComputedStyle(el) : null
      return {
        e2: cs?.getPropertyValue('--elevation-2').trim() ?? '',
        shadow: cs?.boxShadow ?? '',
        radius: cs?.borderRadius ?? '',
      }
    })
    await page.locator('[data-settings-toggle]').click() // 收面板（无 Esc 处理器）
    await expect(page.locator('[data-settings-panel]')).toHaveCount(0)

    // user 消息卡（--elevation-1 token 读面）+ 卡面。
    const card = await page.evaluate(() => {
      const el = document.querySelector('.web-code-message[data-role="user"]')
      const cs = el !== null ? getComputedStyle(el) : null
      return {
        e1: cs?.getPropertyValue('--elevation-1').trim() ?? '',
        shadow: cs?.boxShadow ?? '',
        radius: cs?.borderRadius ?? '',
        bg: cs?.backgroundColor ?? '',
      }
    })

    // 删除对话框（--elevation-3 消费面）。
    const row = page.locator('[data-session-list] [data-session-id]').first()
    await row.hover()
    await row.locator('[data-session-action="delete"]').click()
    await expect(page.locator('[data-delete-backdrop]')).toBeVisible()
    const dialogLight = await page.evaluate(() => {
      const el = document.querySelector('[data-delete-dialog]')
      const cs = el !== null ? getComputedStyle(el) : null
      return {
        e3: cs?.getPropertyValue('--elevation-3').trim() ?? '',
        shadow: cs?.boxShadow ?? '',
        radius: cs?.borderRadius ?? '',
      }
    })
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-delete-backdrop]')).toHaveCount(0)

    // token 在场（T2 前基线：--elevation-* 未定义 → 空串 = 预注册红处）。
    expect(panel.e2, '--elevation-2 defined').not.toBe('')
    expect(card.e1, '--elevation-1 defined').not.toBe('')
    expect(dialogLight.e3, '--elevation-3 defined').not.toBe('')
    // 卡面（248 裁定 2026-12-21：flat tint 卡为意图采认——user 卡投影退场，
    // tint 底 + radius 保留；可回退设计决策记档，用户要阴影卡另裁即回）。
    expect(card.bg, 'user card tint surface (flat design)').not.toBe('rgba(0, 0, 0, 0)')
    expect(card.shadow, 'user card flat (no elevation shadow)').toBe('none')
    // 机制面（T1 已通，护栏）：对话框/面板投影几何 + radius token 消费。
    expect(dialogLight.shadow).not.toBe('none')
    expect(dialogLight.shadow).toContain('40px')
    expect(panel.shadow).toContain('16px')
    expect(card.radius).toBe('12px')
    expect(dialogLight.radius).toBe('12px')
    expect(panel.radius).toBe('8px')

    // 暗臂 elevation 差（暗形 shadow+glow 混合 ≠ 亮形）。
    await openSettingsPanel(page)
    await page.locator('[data-settings-option="dark"]').click()
    await expectDark(page, true)
    await page.locator('[data-settings-toggle]').click()
    await expect(page.locator('[data-settings-panel]')).toHaveCount(0)
    await row.hover()
    await row.locator('[data-session-action="delete"]').click()
    await expect(page.locator('[data-delete-backdrop]')).toBeVisible()
    const dialogDark = await page.evaluate(() => {
      const el = document.querySelector('[data-delete-dialog]')
      const cs = el !== null ? getComputedStyle(el) : null
      return {
        e3: cs?.getPropertyValue('--elevation-3').trim() ?? '',
        shadow: cs?.boxShadow ?? '',
      }
    })
    expect(dialogDark.e3, 'dark --elevation-3 override').not.toBe(dialogLight.e3)
    expect(dialogDark.shadow).not.toBe(dialogLight.shadow)
  } finally {
    await host.close()
  }
})

// ——— L7 玻璃 composer（W-UI-1 T2；执行宿主，MINIMAL_PROFILE=1 由 runner 供）———

test('composer readability: text vs effective surface composite contrast both palettes (+ submit CTA face)', async ({ page }) => {
  test.setTimeout(120_000)
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })

    const readGlass = (): Promise<{
      backdrop: string; bg: string; before: string
      containerRadius: string; btnRadius: string; btnBack: string
      containerColor: string; ancestorBg: string
    }> => page.evaluate(() => {
      const el = document.querySelector('[data-exec-composer]')
      const cs = el !== null ? getComputedStyle(el) : null
      let node: Element | null = el
      let ancestorBg = 'rgba(0, 0, 0, 0)'
      while (node !== null) {
        const c = getComputedStyle(node).backgroundColor
        if (c !== 'rgba(0, 0, 0, 0)') {
          ancestorBg = c
          break
        }
        node = node.parentElement
      }
      const btn = document.querySelector('[data-exec-submit]')
      return {
        backdrop: cs?.backdropFilter ?? '',
        bg: cs?.backgroundColor ?? '',
        before: el !== null ? getComputedStyle(el, '::before').backgroundImage : '',
        containerRadius: cs?.borderRadius ?? '',
        btnRadius: btn !== null ? getComputedStyle(btn).borderRadius : '',
        btnBack: btn !== null ? getComputedStyle(btn).backgroundColor : '',
        containerColor: cs?.color ?? '',
        ancestorBg,
      }
    })

    // 玻璃合成底对比度（容器文本色 vs glass rgba × 祖先不透明底 alpha 合成）。
    const compositeContrast = (): Promise<number> => page.evaluate(() => {
      const parse = (c: string): number[] | null => {
        // color(srgb …) 宽域形分支（T0-pw 2026-12-21，196 同根）：分量 =
        // 伽马编码 sRGB [0,1] → 0-255 标度。
        const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(c)
        if (srgb !== null) {
          const rgb = [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255]
          if (srgb[4] !== undefined) rgb.push(Number(srgb[4]))
          return rgb
        }
        const m = c.match(/rgba?\(([^)]+)\)/)
        if (m === null) return null
        return m[1].split(',').map(s => Number(s.trim()))
      }
      const lum = (rgb: number[]): number => {
        const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
        return 0.2126 * lin(rgb[0] / 255) + 0.7152 * lin(rgb[1] / 255) + 0.0722 * lin(rgb[2] / 255)
      }
      const contrast = (a: number[], b: number[]): number => {
        const l1 = lum(a)
        const l2 = lum(b)
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
      }
      const el = document.querySelector('[data-exec-composer]')
      if (el === null) return -1
      const cs = getComputedStyle(el)
      const glass = parse(cs.backgroundColor)
      const fg = parse(cs.color)
      if (glass === null || fg === null) return -1
      let node: Element | null = el
      let base: number[] | null = null
      while (node !== null) {
        const parsed = parse(getComputedStyle(node).backgroundColor)
        if (parsed !== null && (parsed.length < 4 || parsed[3] >= 1)) {
          base = parsed
          break
        }
        node = node.parentElement
      }
      if (base === null) return -1
      const alpha = glass.length >= 4 ? glass[3] : 1
      const composite = [0, 1, 2].map(i => glass[i] * alpha + base[i] * (1 - alpha))
      return contrast(fg, composite)
    })

    for (const scheme of ['light', 'dark'] as const) {
      if (scheme === 'dark') {
        await openSettingsPanel(page)
        await page.locator('[data-settings-option="dark"]').click()
        await expectDark(page, true)
        await page.locator('[data-settings-toggle]').click()
        await expect(page.locator('[data-settings-panel]')).toHaveCount(0)
      }
      const face = await readGlass()
      // 玻璃面退场 refit（335 裁定 2026-12-21 + 实探勘正）：直推波把
      // composer 玻璃契约整体退场——bg 透明 / backdrop-filter 绝迹 /
      // ::before 发丝线无 / 容器 radius 0——--surface-glass token 仅余
      // incidental 小件消费（名实漂移记设计系统债清单，后续 UI 波统一
      // 整）。F4 ③「半透底保留」前提随实探消解（无半透面可保）。refit =
      // 可读性守卫改形：composer 文本 vs 有效合成底 ≥4.5 双主题（护栏本
      // 体——透明面更须守）+ submit CTA 纯色 + radius 现行形。
      expect(face.bg, `composer transparent over page surface ${scheme}`).toBe('rgba(0, 0, 0, 0)')
      expect(face.btnRadius, `submit radius ${scheme}`).toBe('999px')
      expect(face.btnBack).toBe(scheme === 'light' ? 'rgb(37, 99, 235)' : 'rgb(94, 139, 255)')
      // 有效合成底对比度钉（护栏本体：composer 文本可读性，透明面直paint
      // 页面底色——合成对比度即真实对比度）。
      const ratio = await compositeContrast()
      expect(ratio, `composite contrast ${scheme}`).toBeGreaterThanOrEqual(4.5)
    }
  } finally {
    await host.close()
  }
})

// ——— L8 细滚动桿（W-UI-1 T2）：transcript + nav list webkit 6px ———

test('scrollbar: thin 6px webkit bar on transcript and nav list', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)
    const face = await page.evaluate(() => ({
      transcript: getComputedStyle(document.querySelector('.web-code-transcript')!, '::-webkit-scrollbar').width,
      nav: getComputedStyle(document.querySelector('.web-code-nav-list')!, '::-webkit-scrollbar').width,
      thumb: getComputedStyle(document.querySelector('.web-code-transcript')!, '::-webkit-scrollbar-thumb').backgroundColor,
      track: getComputedStyle(document.querySelector('.web-code-transcript')!, '::-webkit-scrollbar-track').backgroundColor,
    }))
    // T2 前基线：无 scrollbar 规则 → width 'auto' = 预注册红处。
    expect(face.transcript).toBe('6px')
    expect(face.nav).toBe('6px')
    expect(face.thumb).not.toBe('rgba(0, 0, 0, 0)')
    expect(face.track).toBe('rgba(0, 0, 0, 0)')
  } finally {
    await host.close()
  }
})

// ——— L9 消息入场（W-UI-1 T3）：keyframes 在场 + duration + stagger 级联 ———

test('message entrance: keyframes + surface duration + stagger cascade on rows', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)
    // 入场动画（250ms + 级联 ≤200ms）在本断言前已收敛——computed name/
    // duration/delay 面持存（fillMode both），读面无时序竞态。
    const rows = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('.web-code-message')).slice(0, 2)
      return els.map(el => {
        const cs = getComputedStyle(el)
        return {
          name: cs.animationName,
          duration: cs.animationDuration,
          delay: cs.animationDelay,
          fill: cs.animationFillMode,
        }
      })
    })
    expect(rows.length).toBeGreaterThanOrEqual(2)
    // T3 前基线：无入场规则 → name 'none' = 预注册红处。
    expect(rows[0]!.name).toContain('web-code-message-in')
    expect(rows[1]!.name).toContain('web-code-message-in')
    expect(rows[0]!.duration).toBe('0.25s')
    expect(rows[0]!.fill).toBe('both')
    // stagger 索引（视口级联）：行2 delay > 行1 delay。
    const delayMs = (d: string): number => (d.endsWith('ms') ? Number(d.slice(0, -2)) : Number(d.slice(0, -1)) * 1000)
    expect(delayMs(rows[1]!.delay)).toBeGreaterThan(delayMs(rows[0]!.delay))
  } finally {
    await host.close()
  }
})

// ——— L10 按压 scale（W-UI-1 T3）：:active transform computed 面 ———

test('press scale: action button computed transform under held pointer', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await openReadonlyApp(page, host)
    // 复制钮 hover 显隐（28×28 icon-only），按住读 :active transform。
    const row = page.locator('.web-code-message[data-role="user"]').first()
    await row.hover()
    const btn = row.locator('.web-code-copy-btn')
    await expect(btn).toBeVisible()
    const box = await btn.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
    await page.mouse.down()
    const pressed = await btn.evaluate(el => getComputedStyle(el).transform)
    await page.mouse.up()
    // T3 前基线：无按压规则 → 'none' = 预注册红处。
    expect(pressed).toContain('matrix')
    expect(pressed).toContain('0.96')
    // 松开复位（transform 面，§2 按压即回弹）。
    const released = await btn.evaluate(el => getComputedStyle(el).transform)
    expect(released).toBe('none')
  } finally {
    await host.close()
  }
})

// ——— L11 reduce-motion（W-UI-1 T3）：入场/按压/光标全关 computed 面 ———

test('reduce motion: no entrance animation under emulation', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?session=short-0001`)
    await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
    const face = await page.evaluate(() => {
      const row = document.querySelector('.web-code-message')
      const cs = row !== null ? getComputedStyle(row) : null
      return {
        name: cs?.animationName ?? '',
        duration: cs?.animationDuration ?? '',
      }
    })
    // motion.css caps all animations at 0.01ms. Computed seconds may be exponential.
    expect(face.name).toBe('none')
    expect(face.duration).toMatch(/s$/)
    const ms = parseFloat(face.duration) * (face.duration.endsWith('ms') ? 1 : 1000)
    expect(ms).toBeLessThanOrEqual(0.01)
  } finally {
    await host.close()
  }
})

// ——— L12 tabular-nums（W-UI-1 T4）：数字面等宽 computed ———

test('tabular numerals: meta + code faces use tabular-nums', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    // long-0360（fenced code 块样本，i%9 置码——short-0001 纯文本无 code 面）。
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?session=long-0360`)
    await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
    // 判据就绪等待（0.1.16 gate r1 定谳：replay 异步未落 → querySelector null
    // TypeError 竞态假红；settings-toggle 先于转录到达。断言本体 = 计算样式，
    // 本等待只收口渲染时序，零语义变更）。
    await page.locator('.web-code-message-meta').first().waitFor({ state: 'visible', timeout: 20_000 })
    await page.locator('.web-code-text pre code').first().waitFor({ state: 'attached', timeout: 20_000 })
    const face = await page.evaluate(() => ({
      meta: getComputedStyle(document.querySelector('.web-code-message-meta')!).fontVariantNumeric,
      code: getComputedStyle(document.querySelector('.web-code-text pre code')!).fontVariantNumeric,
    }))
    // T4 前基线：'normal' = 预注册红处。
    expect(face.meta).toContain('tabular-nums')
    expect(face.code).toContain('tabular-nums')
  } finally {
    await host.close()
  }
})

// ——— L13 空态 AtlasWork 徽标（W-UI-1 T4）：品牌识别 + 呼吸动效 + reduce 静帧 ———

test('empty state: AtlasWork mark + breathing animation + reduce static', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    // 无 ?session → idle 空态面（transcript 区）。
    await page.goto(host.redeemUrl)
    await page.goto(host.baseUrl)
    await expect(page.locator('[data-empty-state]')).toBeVisible({ timeout: 20_000 })
    const mark = page.locator('[data-empty-state] [data-brand-mark]')
    // T4 前基线：空态纯文本零徽标 → 计数 0 = 预注册红处。
    await expect(mark).toHaveCount(1)
    await expect(mark).toHaveAttribute('data-brand-mark', 'AtlasWork')
    await expect(page.locator('[data-sidebar-header]')).toContainText('@AtlasWork')
    const face = await page.evaluate(() => {
      const el = document.querySelector('[data-empty-state] [data-brand-mark]')
      const cs = el !== null ? getComputedStyle(el) : null
      return { name: cs?.animationName ?? '', duration: cs?.animationDuration ?? '' }
    })
    expect(face.name).toBe('web-code-cone-breathe')
    expect(face.duration).toBe('2s')
    // reduce 仿真：呼吸静帧（§2 动效钉）。
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.querySelector('[data-empty-state] [data-brand-mark]')!).animationName))
      .toBe('none')
  } finally {
    await host.close()
  }
})

// L14 检查实色发送按钮与图标的对比度。
test('composer submit: solid primary surface and high contrast icon', async ({ page }) => {
  test.setTimeout(120_000)
  // CTA 实体 = composer submit（NewSessionPanel exec 门控——readonly 零 CTA
  // 实体，index.tsx:291-293；恢复屏 Redeem 渐变归 L15）。
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
    const face = await page.locator('[data-exec-submit]').evaluate(el => {
      const cs = getComputedStyle(el)
      return { image: cs.backgroundImage, bg: cs.backgroundColor, color: cs.color }
    })
    expect(face.image).toBe('none')
    const lum = (c: string): number => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (m === null) return -1
      const [r, g, b] = m[1].split(',').map(s => Number(s.trim()) / 255)
      const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    }
    expect(face.color).toBe('rgb(255, 255, 255)')
    expect((lum(face.color) + 0.05) / (lum(face.bg) + 0.05)).toBeGreaterThanOrEqual(4.5)
  } finally {
    await host.close()
  }
})

// ——— L15 恢复屏刷（W-UI-1 T4）：品牌徽标 + CTA 渐变 + 词汇族连续 ———

test('recovery screen: brand mark + gradient CTA + vocabulary continuity', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    // 服务端消费单次 token → 携已消费 token 重访 → boot 兑换 401 → 恢复屏。
    const redeem = await fetch(host.redeemUrl)
    expect(redeem.ok, 'first redemption must succeed').toBe(true)
    await page.goto(`${host.baseUrl}/?token=${encodeURIComponent(host.token)}`)
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 20_000 })
    // T4 前基线：恢复屏零品牌零类化 → 徽标缺席 = 预注册红处。
    await expect(page.locator('[data-recovery-notice] [data-brand-mark]')).toHaveCount(1)
    const grad = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === '连接工作台')
      return btn !== null ? getComputedStyle(btn).backgroundImage : ''
    })
    expect(grad).toContain('linear-gradient')
    // 词汇族连续（A1 既设面——格 3 语义零漂移）。
    await expect(page.getByRole('textbox', { name: '启动令牌' })).toBeVisible()
    await expect(page.getByRole('button', { name: '连接工作台' })).toBeVisible()
  } finally {
    await host.close()
  }
})

// ——— L16 无横向滚动（W-UI-1 T5）：375 视口长码样本 ———

test('mobile 375: no horizontal scroll with fenced code blocks', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await page.setViewportSize({ width: 375, height: 720 })
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?session=long-0360`)
    // 375 窄缺省侧栏收起——settings-toggle 在 inert 侧栏内不可见；
    // 开屏锚 = 主列转录（内容在载代理）。
    await expect(page.locator('[data-transcript]')).toBeVisible({ timeout: 20_000 })
    const face = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      transcript: ((): number => {
        const el = document.querySelector('.web-code-transcript')
        return el !== null ? el.scrollWidth - el.clientWidth : 0
      })(),
    }))
    // T5 前基线：pre 无 overflow-x 规则 → 长码行撑破（预留勘误位：若平台
    // 已兜则此腿转护栏，入账）。
    expect(face.doc, 'document horizontal overflow').toBeLessThanOrEqual(0)
    expect(face.transcript, 'transcript horizontal overflow').toBeLessThanOrEqual(0)
  } finally {
    await host.close()
  }
})

// ——— L17 抽屉周期 + 触摸目标（W-UI-1 T5）：375 视口 ———

test('mobile 375: drawer cycle via toggle/mask + touch targets ≥44px', async ({ page }) => {
  const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
  try {
    await page.setViewportSize({ width: 375, height: 720 })
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?session=short-0001`)
    // 375 窄缺省侧栏收起——开屏锚 = 主列转录 + sessions-toggle（抽屉钮）。
    await expect(page.locator('[data-transcript]')).toBeVisible({ timeout: 20_000 })

    // drawer 机制（平台既有面，375 首验——预注册 GREEN 段）。
    await expect(page.locator('[data-sidebar-drawer]')).toHaveCount(1)
    await expect(page.locator('[data-sessions-toggle]')).toBeVisible()
    // 窄缺省 auto-collapsed：侧栏收起（inert 属性在场）。
    // 三态判别：'' = 关（inert 空 attr 在场）/ null = 开（attr 撤）——
    // ?? '' 塌缩形会把 null/'' 混同（腿 bug 教训）。
    const inertOf = (): Promise<string | null> => page.evaluate(() => {
      const el = document.querySelector('[class*="sidebarCol"]')
      return el !== null ? el.getAttribute('inert') : 'missing'
    })
    expect(await inertOf(), 'initial collapsed').toBe('')

    // toggle 开 → drawer 开（inert 撤 + mask 在场）→ mask 收 → 回初态。
    await page.locator('[data-sessions-toggle]').click()
    await expect.poll(inertOf, 'drawer open').toBe(null)
    const mask = page.locator('[data-sidebar-mask]')
    await expect(mask).toHaveCount(1)
    // mask 点击点须在抽屉面板（左缘覆盖区）之外——viewport 坐标直击
    //（probe 实证 elementFromPoint(350,300) = mask；locator force-click
    // 形此处有语义差，raw mouse.click 为已证开合形）。
    await page.mouse.click(350, 300)
    await expect.poll(inertOf, 'mask closes drawer').toBe('')
    await expect(page.locator('[data-sessions-toggle]')).toBeVisible()

    // 触摸目标 ≥44（媒体查询面——T5 前基线 22×22/28×28 = 预注册红处）。
    await page.locator('[data-sessions-toggle]').click()
    const sizes = await page.evaluate(() => {
      const box = (sel: string): number[] => {
        const el = document.querySelector(sel)
        if (el === null) return []
        const r = el.getBoundingClientRect()
        return [r.width, r.height]
      }
      return {
        action: box('.web-code-session-action'),
        copy: box('.web-code-copy-btn'),
        navRow: box('.web-code-nav-row'),
        settingsToggle: box('[data-settings-toggle]'),
      }
    })
    // 亚像素容差（F4 修复批勘正 2026-12-22）：getBoundingClientRect 浮噪
    // （43.99999237060547 形——44 钉盒于部分 DPR/度量组合下的 Blink 亚像
    // 累积，Mac 首跑「copy <44」同因）不打穿触标判据；真违例（28/22 基线）
    // 远低于容差带，a11y 意图不变。
    const TOUCH_FLOOR = 44 - 0.01
    for (const [name, [w, h]] of Object.entries(sizes)) {
      expect(w, `${name} width`).toBeGreaterThanOrEqual(TOUCH_FLOOR)
      expect(h, `${name} height`).toBeGreaterThanOrEqual(TOUCH_FLOOR)
    }
  } finally {
    await host.close()
  }
})

// ——— L18 移动 composer（W-UI-1 T5）：375 执行宿主触摸目标 + 零溢出 ———

test('mobile 375: composer touch targets ≥44px + no horizontal overflow', async ({ page }) => {
  test.setTimeout(120_000)
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.setViewportSize({ width: 375, height: 720 })
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
    // drawer 收起态下 composer 在 inert 侧栏内——toggle 开后可见。
    await page.locator('[data-sessions-toggle]').click()
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
    const face = await page.evaluate(() => {
      const input = document.querySelector('[data-exec-input]')
      const submit = document.querySelector('[data-exec-submit]')
      const ih = input !== null ? input.getBoundingClientRect().height : 0
      const sh = submit !== null ? submit.getBoundingClientRect().height : 0
      return {
        ih,
        sh,
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }
    })
    // T5 前基线：submit ~34px = 预注册红处。（亚像素容差同 737 腿——
    // getBoundingClientRect 浮噪 43.999… 形不打穿判据。）
    const TOUCH_FLOOR = 44 - 0.01
    expect(face.ih, 'composer input height').toBeGreaterThanOrEqual(TOUCH_FLOOR)
    expect(face.sh, 'composer submit height').toBeGreaterThanOrEqual(TOUCH_FLOOR)
    expect(face.doc, 'document horizontal overflow').toBeLessThanOrEqual(0)
  } finally {
    await host.close()
  }
})

test('readonly summary keeps the conversation available and exposes no task or approval commands', async ({ page }) => {
  const host = await launchInstalledBin(installed, sessionsRoot + '/main')
  try {
    await openReadonlyApp(page, host)
    const entry = page.getByRole('button', { name: '会话摘要' })
    await entry.press('Enter')
    const summary = page.getByRole('dialog', { name: '会话摘要' })
    await expect(summary).toBeVisible()
    await expect(summary.locator('[data-deliverables-derived]')).toBeVisible()
    await expect(page.locator('[data-exec-composer], [data-panel-tab], [data-pending-jump], [data-exec-approve]')).toHaveCount(0)
    await page.setViewportSize({ width: 640, height: 360 })
    await expect.poll(() => summary.evaluate(el => el.matches(':modal'))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(entry).toBeFocused()
    await expect(page.locator('[data-transcript]')).toBeVisible()
  } finally {
    await host.close()
  }
})
