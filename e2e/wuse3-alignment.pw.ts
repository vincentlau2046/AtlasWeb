/**
 * W-USE-3「对标体验 I」波 pw 腿（工单 docs/2026-12-03-wuse3-thinking-regen-ticket.md
 * §1 验收判据；F4 裁定 (b) 范围 2026-12-03：S1/S2 thinking pw 腿移出 0.1.8 判据，
 * 随 AtlasCode 0.1.141 缝位波补——本文件只承载 S3/S4/S5 腿）。
 *
 * 全部正断言走已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥 bun），
 * 禁源码宿主回退。执行腿需 ATLASWEB_E2E_MINIMAL_PROFILE=1（最小剖面——
 * mcpServers 剥除，W-USE-2 同纪律）。引擎回合时延方差 10-120s+（leg 26 家规）：
 * 排空预算 ≥90s，负载峰 180s。
 *
 * 腿 → 判据（工单 §1 字面）：
 * 1. S3 重新生成：最后一条 user 消息 hover 动作「重新生成」点按 → 队列 running
 *    新 turnId（运行面在场）；在途时按钮 disabled；完成后队列排空、按钮复启用、
 *    转录追加新回合（历史保留——既有消息原样在场）。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** 执行腿共用：已安装 bin + --execution + 浏览器兑换打开（?session 预开短样本）。 */
async function openExecutionApp(page: Page, host: ExecutionHostHandle): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
}

// ——— S3 重新生成 ———

test('regenerate: click queues a new turn; disabled while in-flight; history preserved', async ({ page }) => {
  test.setTimeout(300_000)
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host)

    // 作用面：最后一条 user 消息（short-0001 = m003）恰一钮，初始启用。
    const regen = page.locator('[data-regenerate]')
    await expect(regen).toHaveCount(1)
    await expect(regen).toBeEnabled()
    const before = await page.locator('[data-transcript] [data-message-id]').count()
    expect(before).toBeGreaterThanOrEqual(4)

    // 点按 → 队列 running 新 turnId（运行面在场；本会话此前零在途回合）。
    await regen.click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })

    // 在途禁用（§2：disabled + aria-disabled + 降透明 0.38——透明度归 CSS，
    // pw 判 disabled/aria-disabled 属性面）。
    await expect(regen).toBeDisabled()
    await expect(regen).toHaveAttribute('aria-disabled', 'true')

    // 完成收敛：队列排空（引擎真回合，10-120s+ 方差），按钮复启用。
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 180_000 })
    await expect(page.locator('[data-stream-row]')).toHaveCount(0)
    await expect(regen).toBeEnabled()

    // 历史保留：既有消息原样在场（前 4 行 id 不变），转录追加新回合。
    const after = await page.locator('[data-transcript] [data-message-id]').count()
    expect(after).toBeGreaterThan(before)
    await expect(page.locator('[data-transcript] [data-message-id="m003"]')).toHaveCount(1)
    await expect(page.locator('[data-transcript] [data-message-id="m004"]')).toHaveCount(1)
  } finally {
    host.close()
  }
})
