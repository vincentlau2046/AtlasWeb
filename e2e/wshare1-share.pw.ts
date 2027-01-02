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
 * ⑤ 剪贴板拒绝腿（F4 回票阻发范围 ①）：零权限 context → 复制失败反馈面
 *    （'复制失败' + data-copy-error）+ 2s 窗复原——§5-10 不静默。
 * ⑥ 切会话收合腿（F4 阻发范围 ②）：开菜单跨会话切走即收合 + copied 反馈
 *    面重置（无 stale 已复制）。
 * ⑦ 远端图导出腿（F4 阻发范围 ③ 装包路径面）：img-0001 会话 → 导出实读
 *    = 零 <img> 零远端域 + alt 兜底 + CSP 在场 + 末条在场。
 * ⑧ 内容 pins（thinking 排除 / system 引用 / fence 原文 / 恶意文本转义 /
 *    零 <script> 等）留单测 exportSession.test.tsx +
 *    conversationMarkdown.test.tsx + shareMenu.test.tsx——pw 不复述。
 *
 * 判别力（工单 §4-T4）：①②（③④随动）对 0.1.16 锚件
 * （build/anchor-archive/atlaswork-atlasweb-0.1.16-b8e2d343.tgz，零 share 面）
 * RED（data-share-toggle 缺席正形）→ 对本候选 tgz GREEN。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin, makeMessage,
  mkdtempSafe, type InstalledApp, type InstalledBinHandle,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wshare1-share')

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

/** 远端图 markdown 会话——F4 回票 §5-8 导出剥离腿⑦ fixture（2 条消息）。 */
function seedImageSession(mainDir: string): void {
  const titleLine = `${JSON.stringify({ type: 'custom-title', sessionId: 'img-0001', customTitle: 'Image session' })}\n`
  writeFileSync(join(mainDir, 'img-0001.jsonl'), titleLine + [
    makeMessage(
      { uuid: 'm001', role: 'user', text: '看图：![atlas 猫](https://example.invalid/cat.png)' },
      null, 'img-0001', '2026-11-20T10:01:00.000Z',
    ),
    makeMessage(
      { uuid: 'm002', role: 'assistant', text: '图收到（alt 兜底演示针脚）。' },
      'm001', 'img-0001', '2026-11-20T10:02:00.000Z',
    ),
  ].join(''), 'utf8')
}

/** 只读宿主共用：浏览器兑换打开 + ?session 预开；fullReady 时等末条消息落地（readySelector 缺省 m004 = short-0001 末条）。 */
async function openSession(page: Page, host: InstalledBinHandle, sessionId: string, opts?: { fullReady?: boolean; readySelector?: string }): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?session=${sessionId}`)
  if (opts?.fullReady) {
    await expect(page.locator(opts.readySelector ?? '[data-message-id="m004"]')).toBeVisible({ timeout: 20_000 })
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

    await toggle.press('ArrowDown')
    const menu = page.locator('[data-share-menu]')
    const exportItem = menu.getByRole('menuitem', { name: '导出 HTML 快照' })
    const copyItem = menu.getByRole('menuitem', { name: '复制 Markdown' })
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('role', 'menu')
    await expect(menu).toHaveAttribute('aria-label', '分享会话')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(exportItem).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(copyItem).toBeFocused()
    await page.keyboard.press('Home')
    await expect(exportItem).toBeFocused()
    await page.keyboard.press('End')
    await expect(copyItem).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(toggle).toBeFocused()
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

    // F4 回票（§5-8 实件契约，装包路径面）：保存真下载并实读——doctype 静态形
    // + 末条在场（全量史非部分）+ 零 <script> + 零远端 src（无额外网络契约）。
    const html = readFileSync(await download.path(), 'utf8')
    expect(html.startsWith('<!doctype html>'), 'standalone doctype').toBe(true)
    expect(html).toContain('Short sample message m004: fixed four-message opening.')
    expect(html.toLowerCase()).not.toContain('<script')
    expect(html).not.toContain('src="http')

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

// ——— 腿 ⑤：剪贴板拒绝 → 可见失败反馈面（工单 §5-10：不静默；F4 0.1.17 复核阻发项）———

test('WSHARE1 ⑤: clipboard denial shows the visible copy-failure face, then reverts', async ({ browser }) => {
  test.setTimeout(120_000)
  // writeText 拒绝注入（NotAllowedError = 权限拒绝形）：headless chromium 对
  // clipboard-write 随用户激活自动授予，真权限面无法稳定逼拒绝——init script
  // 把 navigator.clipboard.writeText 换成恒拒 promise（writeClipboard catch
  // 分支 → false）→ 菜单项必须显失败面。零剪贴板权限 context 双保险。
  const context = await browser.newContext()
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
        writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')),
      },
    })
  })
  const baseDir = mkdtempSafe('atlasweb-wshare1-deny-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  try {
    const page = await context.newPage()
    await openSession(page, host, 'short-0001', { fullReady: true })
    await page.locator('[data-share-toggle]').click()
    const copyItem = page.locator('[data-share-copy-md]')
    await expect(copyItem).toBeVisible()

    await copyItem.click()
    // 失败反馈面（§5-10 不静默）：复制失败 + data-copy-error。
    await expect(copyItem).toHaveText('复制失败', { timeout: 5_000 })
    await expect(copyItem).toHaveAttribute('data-copy-error', 'true')

    // 反馈窗收口（2s 先例形）：标签复原（非永久死态）。
    await expect(copyItem).toHaveText('复制 Markdown', { timeout: 4_000 })
    await expect(copyItem).not.toHaveAttribute('data-copy-error')
  } finally {
    await context.close()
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

// 腿 ⑤：内容 pins 留单测（exportSession.test.tsx + conversationMarkdown.test.tsx
// + shareMenu.test.tsx）——pw 不复述（工单 §4-T4 字面）。

// ——— 腿 ⑥：切会话收合开菜单 + 反馈面重置（F4 回票阻发范围 ②：开菜单不跨会话残留）———

test('WSHARE1 ⑥: switching sessions collapses an open share menu and resets copy feedback', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wshare1-switch-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  const otherRow = page.locator('.web-code-nav-row[data-session-id="other-0001"]')
  try {
    await openSession(page, host, 'short-0001', { fullReady: true })
    const toggle = page.locator('[data-share-toggle]')

    // 判别面（F4 阻发范围 ②）：键盘激活切会话（Enter 无 mousedown，绕开
    // 既有外点收合通道）→ 菜单必须随会话切换收合（candidate 缺陷形：开菜单
    // 跨会话残留——无外点 mousedown 时收合 effect 缺位）。
    await toggle.click()
    await expect(page.locator('[data-share-menu]')).toBeVisible()
    await otherRow.locator('.web-code-nav-main').focus()
    await page.keyboard.press('Enter')
    await expect(otherRow).toHaveAttribute('data-selected', 'true')
    await expect(page.locator('[data-share-menu]')).toHaveCount(0)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // 反馈面重置：short-0001 复制成功（已复制在窗内）→ 键盘切走（菜单收合）
    // → 切回重开 → 标签复原 '复制 Markdown'（无 stale 已复制/data-copied 面）。
    await openSession(page, host, 'short-0001', { fullReady: true })
    await toggle.click()
    await page.locator('[data-share-copy-md]').click()
    await expect(page.locator('[data-share-copy-md]')).toHaveText('已复制', { timeout: 2_000 })
    await otherRow.locator('.web-code-nav-main').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-share-menu]')).toHaveCount(0)
    await openSession(page, host, 'short-0001', { fullReady: true })
    await toggle.click()
    const copyItem = page.locator('[data-share-copy-md]')
    await expect(copyItem).toBeVisible()
    await expect(copyItem).toHaveText('复制 Markdown')
    await expect(copyItem).not.toHaveAttribute('data-copied')
  } finally {
    host.close()
  }
})

// ——— 腿 ⑦：远端图会话导出 = 零 <img> 零远端域，alt 兜底 + 严格 CSP（F4 回票阻发范围 ③ 装包路径面）———

test('WSHARE1 ⑦: exporting a session with remote-image markdown emits no <img>, no remote origin, alt-text fallback', async ({ page }) => {
  test.setTimeout(120_000)
  const baseDir = mkdtempSafe('atlasweb-wshare1-img-')
  const { mainDir } = createSessionRoot(baseDir)
  seedImageSession(mainDir)
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await openSession(page, host, 'img-0001', { fullReady: true, readySelector: '[data-message-id="m002"]' })
    await page.locator('[data-share-toggle]').click()
    await expect(page.locator('[data-share-menu]')).toBeVisible()

    const downloadPromise = page.waitForEvent('download')
    await page.locator('[data-share-export-html]').click()
    const download = await downloadPromise
    expect(download.suggestedFilename(), 'sanitized filename shape').toMatch(/^atlasweb-img-0001-\d{8}\.html$/)

    const html = readFileSync(await download.path(), 'utf8')
    // 静态/无额外网络契约：末条在场 + 零 <img> 零远端域零 <script> + CSP 在场。
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('图收到（alt 兜底演示针脚）。')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('example.invalid')
    expect(html.toLowerCase()).not.toContain('<script')
    expect(html).not.toContain('src="http')
    expect(html).toContain('Content-Security-Policy')
    // alt 文本兜底在场（作者语义不丢）。
    expect(html).toContain('atlas 猫')
  } finally {
    host.close()
  }
})
