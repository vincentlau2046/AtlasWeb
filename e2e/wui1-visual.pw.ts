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
  mkdtempSafe, type InstalledApp, type InstalledBinHandle,
} from './fixtures/installedApp'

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
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.goto(host.redeemUrl)
      await page.goto(`${host.baseUrl}/?session=short-0001`)
      await expect(page.locator('[data-settings-toggle]')).toBeVisible({ timeout: 20_000 })
      if (scheme === 'dark') await expectDark(page, true)

      const ratio = await page.evaluate(() => {
        const lum = (c: string): number => {
          const m = c.match(/rgba?\(([^)]+)\)/)
          if (m === null) return -1
          const [r, g, b] = m[1].split(',').map(s => Number(s.trim()) / 255)
          const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
          return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
        }
        const contrast = (fg: string, bg: string): number => {
          const l1 = lum(fg)
          const l2 = lum(bg)
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
        }
        const body = document.querySelector('.web-code-message-body')
        if (body === null) return -1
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
        return contrast(cs.color, bg)
      })
      expect(ratio, `contrast ${scheme}`).toBeGreaterThanOrEqual(4.5)
    }
  } finally {
    await host.close()
  }
})
