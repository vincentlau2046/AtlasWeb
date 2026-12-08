/**
 * W-SHARE-1 分享面 pw 腿（工单 docs/2026-12-08-wshare1-0.1.17-ticket.md §3
 * T4 预注册；候选 tgz 时段 = 测的=发布的，ATLASWEB_TGZ 必带）。
 *
 * 腿 → 判据（工单 §4-T4 字面）：
 * ① 菜单开合面：toggle 点击 → data-share-menu 在场 + aria-expanded 双态 +
 *    Esc 收合 + 外点收合（browser-only effect 真浏览器面）+ aria-haspopup 形钉。
 * ② 导出下载腿：waitForEvent('download') + suggestedFilename 形
 *    `atlasweb-<sessionId8>-<YYYYMMDD>.html`（本地日期，snapshotFileName 契约；
 *    short-0001 → 前 8 位 `short-00`）+ 导出后菜单收合面。
 * ③ 剪贴板腿：grant clipboard-read/write → 复制 Markdown → readText ==
 *    预期 md 前缀（`## User / <ISO>` + 首条正文逐字）+ data-copied 反馈窗
 *    （2s 先例形；真剪贴板 = writeClipboard 浏览器胶水的 pw 覆盖面）。
 * ④ 空会话禁用腿：零消息会话（仅 custom-title 的 jsonl）→ disabled +
 *    title 诚实文案（§5-3 部分导出不冒充全量）；点击零菜单出场。
 * ⑤ 内容 pins（thinking 排除 / system 引用 / fence 原文 / 恶意文本转义 /
 *    零 <script> 等）留单测 exportSession.test.tsx +
 *    conversationMarkdown.test.tsx + shareMenu.test.tsx——pw 不复述。
 *
 * 判别力（工单 §4-T4）：①②（③④随动）对 0.1.16 锚件
 * （build/anchor-archive/atlaswork-atlasweb-0.1.16-b8e2d343.tgz，零 share 面）
 * RED（data-share-toggle 缺席正形）→ 对本候选 tgz GREEN。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin,
  mkdtempSafe, type InstalledApp, type InstalledBinHandle,
} from './fixtures/installedApp'

// 真剪贴板腿③：Chromium 权限授予（file-wide，其余腿无感）。
test.use({ permissions: ['clipboard-read', 'clipboard-write'] })

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** 零消息会话（仅 custom-title 行）——空会话禁用腿④ fixture。 */
function seedEmptySession(mainDir: string): void {
  writeFileSync(
    join(mainDir, 'empty-0001.jsonl'),
    `${JSON.stringify({ type: 'custom-title', sessionId: 'empty-0001', customTitle: 'Empty session' })}\n`,
    'utf8',
  )
}

/** 只读宿主共用：浏览器兑换打开 + ?session 预开；fullReady 时等末条消息落地。 */
async function openSession(page: Page, host: InstalledBinHandle, sessionId: string, opts?: { fullReady?: boolean }): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?session=${sessionId}`)
  if (opts?.fullReady) {
    await expect(page.locator('[data-message-id="m004"]')).toBeVisible({ timeout: 20_000 })
  } else {
    await expect(page.locator('[data-conversation-header]')).toBeVisible({ timeout: 20_000 })
  }
}

// ——— 腿 ①：菜单开合 + aria-expanded 双态 + Esc/外点收合 ———

test('WSHARE1 ①: header share menu opens with menu semantics; Esc and outside click collapse', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wshare1-open-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openSession(page, host, 'short-0001', { fullReady: true })
    const toggle = page.locator('[data-share-toggle]')
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-haspopup', 'menu')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator('[data-share-menu]')).toHaveCount(0)

    // 展开：menu 语义 + 双态翻转。
    await toggle.click()
    const menu = page.locator('[data-share-menu]')
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('role', 'menu')
    await expect(menu).toHaveAttribute('aria-label', '分享会话')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    // Esc 收合（window keydown browser-only effect）。
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // 再开 → 外点收合（document mousedown 外部）。
    await toggle.click()
    await expect(menu).toBeVisible()
    await page.locator('[data-transcript]').click()
    await expect(menu).toHaveCount(0)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  } finally {
    host.close()
  }
})

// ——— 腿 ②：导出 HTML 下载 + 文件名形 ———

test('WSHARE1 ②: export HTML downloads as atlasweb-<sessionId8>-<YYYYMMDD>.html and collapses the menu', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wshare1-dl-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openSession(page, host, 'short-0001', { fullReady: true })
    await page.locator('[data-share-toggle]').click()
    await expect(page.locator('[data-share-menu]')).toBeVisible()

    // 文件名形（snapshotFileName 契约）：sessionId 前 8 位 + 本地 YYYYMMDD。
    const now = new Date()
    const yyyymmdd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const downloadPromise = page.waitForEvent('download')
    await page.locator('[data-share-export-html]').click()
    const download = await downloadPromise
    expect(download.suggestedFilename(), 'export filename shape (sessionId8 + local date)').toBe(
      `atlasweb-short-00-${yyyymmdd}.html`,
    )

    // 导出后菜单收合（T3 形：出手即收）。
    await expect(page.locator('[data-share-menu]')).toHaveCount(0)
  } finally {
    host.close()
  }
})

// ——— 腿 ③：复制 Markdown → 真剪贴板读回 == 预期前缀 ———

test('WSHARE1 ③: copy Markdown writes the expected prefix to the real clipboard with copied feedback', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wshare1-clip-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openSession(page, host, 'short-0001', { fullReady: true })
    await page.locator('[data-share-toggle]').click()
    await expect(page.locator('[data-share-menu]')).toBeVisible()

    await page.locator('[data-share-copy-md]').click()
    // copied 反馈窗（2s 先例形；writeClipboard resolve 后 label 翻转）。
    await expect(page.locator('[data-share-copy-md]')).toHaveText('已复制', { timeout: 2_000 })

    // 真剪贴板读回：前缀逐字（## User / <ISO> + 首条正文）+ 次条头在场。
    const md = await page.evaluate(() => navigator.clipboard.readText())
    expect(
      md.startsWith('## User / 2026-11-20T10:01:00.000Z\n\nShort sample message m001: fixed four-message opening.'),
      'clipboard markdown must start with the User heading + first message verbatim',
    ).toBe(true)
    expect(md).toContain('## Assistant / 2026-11-20T10:02:00.000Z')
    expect(md).toContain('Short sample message m004: fixed four-message opening.')
  } finally {
    host.close()
  }
})

// ——— 腿 ④：空会话禁用 + 诚实 title + 点击零菜单 ———

test('WSHARE1 ④: empty session disables the share entry with honest title; no menu appears', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wshare1-empty-')
  const { mainDir } = createSessionRoot(baseDir)
  seedEmptySession(mainDir)
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openSession(page, host, 'empty-0001')
    // 零消息面在场（EmptyState）——确认打开的确实是零消息会话。
    await expect(page.locator('[data-empty-state]')).toBeVisible()

    const toggle = page.locator('[data-share-toggle]')
    await expect(toggle).toBeDisabled()
    await expect(toggle).toHaveAttribute('title', '当前会话还没有可分享的内容')

    // disabled 按钮点击零菜单出场（诚实显面：无内容可分享）。
    await toggle.click({ force: true })
    await expect(page.locator('[data-share-menu]')).toHaveCount(0)
  } finally {
    host.close()
  }
})

// 腿 ⑤：内容 pins 留单测（exportSession.test.tsx 8 腿 + conversationMarkdown.test.tsx
// 7 腿 + shareMenu.test.tsx 6 腿）——pw 不复述（工单 §4-T4 字面）。
