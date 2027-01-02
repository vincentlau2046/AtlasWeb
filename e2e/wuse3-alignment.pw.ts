/**
 * W-USE-3「对标体验 I」波 pw 腿（工单 docs/2026-12-03-wuse3-thinking-regen-ticket.md
 * §1 验收判据；F4 裁定 (b) 范围 2026-12-03：S1/S2 thinking pw 腿移出 0.1.8 判据，
 * 随 AtlasCode 0.1.141 缝位波补。后链工单 0.1.9（T2）S1 腿归位本文件——
 * 本文件承载 S1/S3/S4/S5 腿；S2 能力门控随缝位波另计）。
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
 * 2. S4 编辑预填（近似形）：hover「编辑」→ Composer 预填 ≡ 原消息 text 块串联
 *    原文；修改后提交内容 = 修改稿；历史保留。
 * 3. S5 加载过渡面：?session 预开 + replay 请求延迟（page.route）→ 在途
 *    data-loading 在场、空态缺席；落地后转录行在场、loading 清（与真空会话
 *    可区分——「加载中」不得误述为「没有消息」）。
 * 4. S1 公开回复：历史的内部标记不占中栏空间，正文与复制保留用户可见内容。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, createSessionRoot, createThinkingSessionRoot, installTgz,
  launchInstalledBin, launchInstalledBinExecution, mkdtempSafe,
  type ExecutionHostHandle, type InstalledApp, type InstalledBinHandle,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wuse3-alignment')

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

// ——— S4 编辑预填（近似形）———

test('edit prefill: composer seeds the original text; modified text submits as the new turn', async ({ page }) => {
  test.setTimeout(300_000)
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host)

    // 作用面：最后一条 user 消息（short-0001 = m003）恰一编辑钮。
    const edit = page.locator('[data-edit-prefill]')
    await expect(edit).toHaveCount(1)

    // 点按 → 预填 ≡ 原消息 text 块串联原文（v1.1 预填源钉；execution host
    // 种子文案 = installedApp.ts:393「Execution leg message m003: …」）。
    await edit.click()
    const input = page.locator('[data-exec-input]')
    await expect(input).toHaveValue('Execution leg message m003: seeded opening.')

    // 修改稿提交（修改后提交内容 = 修改稿）。
    await input.fill('wuse3 S4 modified turn text')
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 180_000 })

    // 收敛：修改稿以新 user 回合在转录在场；历史保留（m003/m004 原样）。
    await expect(page.locator('[data-stream-row]')).toHaveCount(0)
    const transcriptText = await page.locator('[data-transcript]').textContent() ?? ''
    expect(transcriptText).toContain('wuse3 S4 modified turn text')
    await expect(page.locator('[data-transcript] [data-message-id="m003"]')).toHaveCount(1)
    await expect(page.locator('[data-transcript] [data-message-id="m004"]')).toHaveCount(1)
  } finally {
    host.close()
  }
})

// ——— S5 加载过渡面（只读宿主；replay 延迟确定性化）———

test('S5: delayed replay shows the loading face in-flight, transcript lands after', async ({ page }) => {
  test.setTimeout(120_000)
  // 只读宿主 + 短样本 fixture（fixed four-message opening）。
  const baseDir = mkdtempSafe('atlasweb-wuse3-s5-')
  const { mainDir } = createSessionRoot(baseDir)
  const host: InstalledBinHandle = await launchInstalledBin(installed, mainDir)
  try {
    await page.goto(host.redeemUrl)
    // replay 请求延迟 1.5s：加载窗口确定性在场（无时序竞态）。
    let replayCount = 0
    await page.route('**/sessions/*/replay*', async route => {
      replayCount++
      await new Promise(resolve => setTimeout(resolve, 1500))
      await route.continue()
    })
    await page.goto(`${host.baseUrl}/?session=short-0001`)

    // 在途：loading 面在场（role=status + data-loading），空态缺席——
    // 「加载中」不得误述为「会话没有消息」。
    const loading = page.locator('[data-loading="true"]')
    await expect(loading).toBeVisible({ timeout: 20_000 })
    await expect(loading).toHaveAttribute('role', 'status')
    await expect(page.locator('[data-empty-state]')).toHaveCount(0)
    await expect(loading.locator('.web-code-loading-row')).toHaveCount(3)

    // 落地：转录行在场、loading 清、replay 恰一次（无重复开会话）。
    await expect(page.locator('[data-transcript] [data-message-id]')).toHaveCount(4, { timeout: 20_000 })
    await expect(page.locator('[data-loading="true"]')).toHaveCount(0)
    expect(replayCount).toBe(1)
  } finally {
    host.close()
  }
})

async function openThinkingSession(page: Page, host: InstalledBinHandle, sessionId: string): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?session=${sessionId}`)
  await expect(page.locator('[data-message-id="m002"]')).toBeVisible({ timeout: 20_000 })
}

test('S1 legacy transcript maintains public replies without rendering internal content', async ({ page }) => {
  const { mainDir } = createThinkingSessionRoot(mkdtempSafe('atlasweb-wuse3-s1-'))
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openThinkingSession(page, host, 'think-0001')
    const transcript = page.locator('[data-transcript]')
    await expect(transcript).toContainText('QUIETREPLY-VISIBLE-2b90')
    await expect(transcript).not.toContainText(/QUIETTHINK-BODY-7c41|SIG-CANARY/)
    for (const [id, reply] of [['plain-0001', 'plain visible reply'], ['empty-think-0001', 'empty-thinking visible reply']]) {
      await page.goto(`${host.baseUrl}/?session=${id}`)
      await expect(transcript).toContainText(reply)
      await expect(transcript.locator('[data-thinking-panel]')).toHaveCount(0)
    }
  } finally {
    host.close()
  }
})

test('S1 copy zero-leak: clipboard equals text-only message source (thinking + signature excluded)', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wuse3-s1c-')
  const { mainDir } = createThinkingSessionRoot(baseDir)
  const host: InstalledBinHandle = await launchInstalledBin(installed, mainDir)
  try {
    await openThinkingSession(page, host, 'think-0001')
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: host.baseUrl })

    // hover 显钮（wuse2 S4 同形）→ 复制 → Copied 反馈。
    const message = page.locator('[data-message-id="m002"]')
    await message.hover()
    const button = message.getByRole('button', { name: '复制消息' })
    await expect(button).toBeVisible()
    await expect.poll(() => button.evaluate(el => getComputedStyle(el).opacity), { timeout: 5_000 }).toBe('1')
    await button.click()
    await expect(page.locator('[data-copy-feedback]')).toContainText('已复制')

    // clipboard ≡ text 块原文（messagePlainText 契约）：thinking 正文与
    // signature（SIG-CANARY）双双零泄（映射钉 ②）。
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())
    expect(clipboard).toBe('QUIETREPLY-VISIBLE-2b90: the visible answer text block.')
  } finally {
    host.close()
  }
})

test('S1 long internal block leaves the public reply in the viewport', async ({ page }) => {
  const { mainDir } = createThinkingSessionRoot(mkdtempSafe('atlasweb-wuse3-s1l-'))
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openThinkingSession(page, host, 'longthink-0001')
    await expect(page.locator('[data-message-id="m002"] .web-code-text')).toBeInViewport()
    await expect(page.locator('[data-thinking-panel]')).toHaveCount(0)
  } finally {
    host.close()
  }
})
