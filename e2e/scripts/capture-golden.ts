// W-UI-1 T6 golden 截图集采集（ticket :64/:74）：0.1.11+ 回归地板。
// 独立脚本（bun 直驱 playwright chromium），非 .pw.ts 测试件——不入 canon
// 自动重采，冻结语义。每张：reducedMotion:'reduce' 仿真 + 定 viewport +
// 沉降等待 = 动画冻结态。输入 = ATLASWEB_TGZ 候选件（发布面同源）。
// 产出 e2e/golden/<version>/*.png（8 张面单，≤8/批 F4 审视纪律）。
// 授权形：launch token 单次有效（auth.ts 进程内存 Set）——每个浏览器上下文
// 独立宿主独立 redeem（与 wui1-visual 腿同形）。
import { chromium, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin,
  launchInstalledBinExecution, mkdtempSafe,
  type InstalledApp,
} from '../fixtures/installedApp'

const VERSION = '0.1.16'
const OUT = join(import.meta.dir, '..', 'golden', VERSION)
const VIEWPORT = { width: 1280, height: 800 }
const MOBILE = { width: 375, height: 720 }
const SETTLE_MS = 400

async function withPage(
  viewport: { width: number, height: number },
  fn: (page: Page) => Promise<void>,
): Promise<void> {
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport,
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
  })
  const page = await context.newPage()
  try {
    await fn(page)
  } finally {
    await context.close()
    await browser.close()
  }
}

/** 开 settings 面板 → 点 dark → 收面板（主题即时落 body[data-ds-dark-theme]）。 */
async function switchDark(page: Page): Promise<void> {
  await page.locator('[data-settings-toggle]').click()
  await page.locator('[data-settings-option="dark"]').waitFor({ state: 'visible', timeout: 5_000 })
  await page.locator('[data-settings-option="dark"]').click()
  await page.locator('body[data-ds-dark-theme]').waitFor({ timeout: 5_000 })
  await page.locator('[data-settings-toggle]').click() // 收面板
  await page.waitForTimeout(SETTLE_MS)
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  const tgz = process.env.ATLASWEB_TGZ!
  if (!tgz) throw new Error('ATLASWEB_TGZ required')
  const installed = installTgz(tgz)
  const sessionsRoot = mkdtempSafe('wui1-golden')
  createSessionRoot(sessionsRoot)
  const hosts: Array<{ close(): void }> = []
  try {
    // ---- 05/06：exec 宿主（composer 玻璃光/暗双面，同一上下文一次 redeem）----
    {
      const host = await launchInstalledBinExecution(installed, `${sessionsRoot}/main`)
      hosts.push(host)
      await withPage(VIEWPORT, async page => {
        await page.goto(host.redeemUrl)
        await page.goto(`${host.baseUrl}/?workspace=${host.workspaceId}&session=short-0001`)
        await page.locator('[data-exec-composer]').waitFor({ state: 'visible', timeout: 20_000 })
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '05-composer-light.png') })
        await switchDark(page)
        await page.locator('[data-exec-composer]').waitFor({ state: 'visible', timeout: 10_000 })
        await page.screenshot({ path: join(OUT, '06-composer-dark.png') })
      })
      host.close()
    }
    // ---- 07：exec 宿主 mobile drawer 开态（独立上下文独立 redeem）----
    {
      const host = await launchInstalledBinExecution(installed, `${sessionsRoot}/main`)
      hosts.push(host)
      await withPage(MOBILE, async page => {
        await page.goto(host.redeemUrl)
        await page.goto(`${host.baseUrl}/?workspace=${host.workspaceId}&session=short-0001`)
        await page.locator('[data-transcript]').waitFor({ state: 'visible', timeout: 20_000 })
        await page.locator('[data-sessions-toggle]').click()
        await page.locator('[data-sidebar-mask]').waitFor({ state: 'visible', timeout: 5_000 })
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '07-mobile-drawer-open.png') })
      })
      host.close()
    }
    // ---- 01/04/02/03：readonly 宿主单上下文（一次 redeem：光 → 面板 → 暗 → dialog）----
    {
      const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
      hosts.push(host)
      await withPage(VIEWPORT, async page => {
        await page.goto(host.redeemUrl)
        await page.goto(`${host.baseUrl}/?session=short-0001`)
        await page.locator('[data-settings-toggle]').waitFor({ state: 'visible', timeout: 20_000 })
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '01-readonly-light.png') })
        // 04 settings 面板 light（品牌/面板面）
        await page.locator('[data-settings-toggle]').click()
        await page.locator('[data-settings-panel]').waitFor({ state: 'visible', timeout: 5_000 })
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '04-settings-panel-light.png') })
        // 02 readonly dark（面板开着直接切 dark，收面板后定格 transcript 面）
        await page.locator('[data-settings-option="dark"]').click()
        await page.locator('body[data-ds-dark-theme]').waitFor({ timeout: 5_000 })
        await page.locator('[data-settings-toggle]').click()
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '02-readonly-dark.png') })
        // 03 删除 dialog dark（scrim + elevation-3 暗臂）——L6 已证开形
        const row = page.locator('[data-session-list] [data-session-id]').first()
        await row.hover()
        await row.locator('[data-session-action="delete"]').click()
        await page.locator('[data-delete-dialog]').waitFor({ state: 'visible', timeout: 5_000 })
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '03-dialog-dark.png') })
      })
      host.close()
    }
    // ---- 08：readonly 宿主空态光锥（独立上下文独立 redeem，light）----
    {
      const host = await launchInstalledBin(installed, `${sessionsRoot}/main`)
      hosts.push(host)
      await withPage(VIEWPORT, async page => {
        await page.goto(host.redeemUrl)
        await page.goto(host.baseUrl)
        await page.locator('[data-empty-state]').waitFor({ state: 'visible', timeout: 20_000 })
        await page.waitForTimeout(SETTLE_MS)
        await page.screenshot({ path: join(OUT, '08-empty-state-light.png') })
      })
      host.close()
    }
    console.log(`golden captured → ${OUT}`)
  } finally {
    for (const host of hosts) {
      try {
        host.close()
      } catch {}
    }
    cleanupInstalled(installed)
  }
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
