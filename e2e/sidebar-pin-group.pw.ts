/**
 * W-SIDE-1 pw 腿（工单 docs/2026-12-06-sidebar-pin-group-ticket.md §3，
 * 0.1.13 波）——侧栏 pin/group 面真候选件端到端（readonly 宿主为主 +
 * exec 宿主一条 S11）。
 *
 * S1 置顶持久化 / S2 置顶序（pinnedAt 倒序；同毫秒 tiebreak = unit 腿
 * sessionSidecar.test.ts 已证，UI 序由本腿承载）/ S3 分组（行内表单
 * fill+Enter 两步链——0.1.14 W-FILE-1 T3 改形，prompt 面拆除）/ S4 单归属 /
 * S5 移出 / S6 删组 / S7 删会话级联三面同清（DOM +
 * 磁盘双证）/ S8 搜索零变 / S9 a11y（aria-pressed/aria-expanded 翻面 +
 * 键盘 Tab/Enter 可达）/ S10 pins/groups sidecar 缺席零回归（零分节扁平
 * DOM；control.json 自 0.1.12 起为控制面常态落盘，不在断言面）/
 * S11 exec 宿主置顶不扰会话流 / S12 pin×group 双现正交。
 *
 * 全部正断言走已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥
 * bun），禁源码宿主回退。菜单揭示 = opacity/pointer-events 机制（:hover/
 * :focus-within）——交互先 hover 行容器再点菜单钮；键盘腿走 focus+Tab。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin,
  launchInstalledBinExecution, mkdtempSafe,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('sidebar-pin-group')

let installed: ReturnType<typeof installTgz>

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** 独立宿主 + 三会话 fixture（short-0001 / long-0360 / other-0001）。 */
async function launchWithSessions(): Promise<{
  baseUrl: string; redeemUrl: string; mainDir: string; close(): void; cleanup(): void
}> {
  const baseDir = mkdtempSafe('atlasweb-wside1-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  return {
    baseUrl: host.baseUrl,
    redeemUrl: host.redeemUrl,
    mainDir,
    close: host.close,
    cleanup(): void {
      rmSync(baseDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    },
  }
}

const row = (page: import('@playwright/test').Page, id: string, scope = '') =>
  page.locator(scope !== '' ? `${scope} [data-session-id="${id}"]` : `[data-session-id="${id}"]`)

/** 只读腿共用开门序（wuse2 openReadOnlyApp 同形）：兑换 → 开根 → 应用在屏。 */
async function openApp(page: import('@playwright/test').Page, baseUrl: string, redeemUrl: string): Promise<void> {
  await page.goto(redeemUrl)
  await page.goto(`${baseUrl}/`)
  await expect(page.getByRole('textbox', { name: '搜索会话' })).toBeVisible({ timeout: 20_000 })
}

/**
 * 行菜单揭示前提（wuse2 revealRowMenu 同形）：hover 行容器 + poll 菜单
 * span 的 computed opacity=1（揭示态挂父 span——钮自身 opacity 恒 '1'，
 * poll 钮是空转；Playwright visible 判对 opacity 无感，须算样式）。
 */
async function revealMenuButton(page: import('@playwright/test').Page, sessionId: string, selector: string, text?: string, scope?: string) {
  await row(page, sessionId, scope).hover()
  const button = row(page, sessionId, scope).locator(selector, text !== undefined ? { hasText: text } : undefined)
  await expect.poll(() => button.evaluate(el =>
    getComputedStyle(el.closest('[data-session-menu], [data-session-group-menu]') ?? el).opacity
  ), { timeout: 5_000 }).toBe('1')
  return button
}

/**
 * 「新建分组并移入」两步链（0.1.14 W-FILE-1 T3 改形）：data-group-create →
 * 行内表单（[data-group-create-input] autoFocus 画入）→ fill + Enter 提交，
 * 表单随提交即撤（onGroupCreateSubmit 先清 creatingGroupId 再走两步链）。
 * window.prompt 面已拆除——旧 dialog-accept 形（预挂 page.on handler 防
 * renderer 冻结互等死锁）随之失效，不再需要。
 */
async function createGroupAndMoveIn(page: import('@playwright/test').Page, sessionId: string, title: string): Promise<void> {
  await (await revealMenuButton(page, sessionId, '[data-group-create]')).click()
  const input = page.locator('[data-group-create-input]')
  await expect(input).toBeVisible()
  await input.fill(title)
  await input.press('Enter')
  await expect(page.locator('[data-group-create-form]')).toHaveCount(0)
}

test('S1: 置顶持久化——pin → reload → 置顶区在（行同 id）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await expect(row(page, 'short-0001')).toBeVisible()
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="pin"]')).click()
    await expect(page.locator('[data-section="pinned"]')).toBeVisible()
    await page.reload()
    await expect(page.locator('[data-section="pinned"] [data-session-id="short-0001"]'))
      .toHaveCount(1)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S2: 置顶序——pin A 再 pin B → B 在 A 上（pinnedAt 倒序）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await (await revealMenuButton(page, 'long-0360', '[data-session-action="pin"]')).click()
    await (await revealMenuButton(page, 'other-0001', '[data-session-action="pin"]')).click()
    const pinnedRows = page.locator('[data-section="pinned"] [data-session-id]')
    await expect(pinnedRows).toHaveCount(2)
    await expect(pinnedRows.nth(0)).toHaveAttribute('data-session-id', 'other-0001')
    await expect(pinnedRows.nth(1)).toHaveAttribute('data-session-id', 'long-0360')
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S3: 分组——新建组「项目」→ 会话移入 → 组区渲染（data-section=group + 组头 + 行）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '项目')
    const group = page.locator('[data-section="group"]')
    await expect(group).toHaveCount(1)
    await expect(page.locator('[data-group-header]')).toHaveText('项目')
    await expect(group.locator('[data-session-id="short-0001"]')).toHaveCount(1)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S4: 单归属——A 组行移入 B 组 → A 组无此 id、B 组有', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '甲组')
    await createGroupAndMoveIn(page, 'long-0360', '乙组')
    // short-0001（甲组成员）子菜单选「乙组」。
    await (await revealMenuButton(page, 'short-0001', '[data-group-choice]', '乙组')).click()
    const headers = page.locator('[data-group-header]')
    await expect(headers).toHaveCount(2)
    const groupA = page.locator('[data-section="group"]', { has: page.locator('[data-group-header]', { hasText: '甲组' }) })
    const groupB = page.locator('[data-section="group"]', { has: page.locator('[data-group-header]', { hasText: '乙组' }) })
    await expect(groupA.locator('[data-session-id="short-0001"]')).toHaveCount(0)
    await expect(groupB.locator('[data-session-id="short-0001"]')).toHaveCount(1)
    await expect(groupA.locator('[data-group-empty]')).toBeVisible() // 空组保留（管理面可见）
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S5: 移出——null 派发 → 回未分组区（组空态在场）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '暂存')
    await (await revealMenuButton(page, 'short-0001', '[data-group-remove]')).click()
    await expect(page.locator('[data-section="rest"] [data-session-id="short-0001"]')).toHaveCount(1)
    await expect(page.locator('[data-section="group"] [data-group-empty]')).toBeVisible()
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S6: 删组——组头消失、成员回落 rest（groups 清空 → 零分节扁平）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '将删组')
    await expect(page.locator('[data-section="group"]')).toHaveCount(1)
    await page.locator('[data-group-delete]').click()
    await expect(page.locator('[data-section="group"]')).toHaveCount(0)
    await expect(page.locator('[data-section]')).toHaveCount(0) // 组清空 → hasSidebarState 假 → 扁平现状
    await expect(page.locator('[data-session-list] [data-session-id="short-0001"]')).toHaveCount(1)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S7: 删会话级联——行、pin、组成员位三面同清（DOM reload + 磁盘双证）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '级联组')
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="pin"]')).click()
    await expect(page.locator('[data-section="pinned"]')).toBeVisible()
    // 删除链（W-USE-2 同族）：hover → delete → 确认框。pin×group 双现态下
    // 全局行定位器命中 2 元素（strict violation）——定点 pinned 区实例触发
    // （级联全局生效）。
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="delete"]', undefined, '[data-section="pinned"]')).click()
    await page.locator('[data-delete-dialog] [data-confirm-delete]').click()
    await page.reload()
    await expect(page.locator('[data-session-id="short-0001"]')).toHaveCount(0)
    await expect(page.locator('[data-section="pinned"]')).toHaveCount(0)
    await expect(page.locator('[data-group-empty]')).toBeVisible() // 组保留，成员位清
    // 磁盘证据：pins.json 清 + groups.json 成员位清（级联写面真落盘）。
    const pinsPath = join(host.mainDir, '.atlasweb', 'pins.json')
    const groupsPath = join(host.mainDir, '.atlasweb', 'groups.json')
    expect(existsSync(pinsPath)).toBe(true)
    expect((JSON.parse(readFileSync(pinsPath, 'utf8')) as { pins: unknown[] }).pins).toEqual([])
    const groups = (JSON.parse(readFileSync(groupsPath, 'utf8')) as { groups: Array<{ title: string; members: string[] }> }).groups
    expect(groups).toHaveLength(1)
    expect(groups[0]!.members).toEqual([])
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S8: 搜索零变——分组态下搜索命中行为不变（data-search-hit 在）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '搜索共存组')
    await page.getByLabel('搜索会话').fill('QUAHOG-MID-NEEDLE')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-search-hit]')).toHaveCount(1)
    // 分组面不被搜索面挤出（两区共存）。
    await expect(page.locator('[data-section="group"]')).toHaveCount(1)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S9: a11y——aria-pressed 翻面、组头 aria-expanded 翻面、键盘 Tab/Enter 可达菜单动作', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    // pin aria-pressed 翻面（鼠标面）——先于组建：pin×group 双现会令全局行
    // 定位器命中 2 元素，翻转断言在单实例态做（双现面 S12 已证，不重复）。
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="pin"]')).click()
    const pin = row(page, 'short-0001').locator('[data-session-action="pin"]')
    await expect(pin).toHaveAttribute('aria-pressed', 'true')
    // 直推波 UI 本地化（T0-pw 2026-12-21）：英文 aria-label → 中文（取消置
    // 顶）——可达名本地化随产品语，翻面语义（aria-pressed）本体不变。
    await expect(pin).toHaveAttribute('aria-label', '取消置顶')
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="pin"]')).click()
    await expect(pin).toHaveAttribute('aria-pressed', 'false')
    // 组建（对话框链）→ 组头翻面。
    await createGroupAndMoveIn(page, 'short-0001', '可及组')
    const header = page.locator('[data-group-header]')
    await expect(header).toHaveAttribute('aria-expanded', 'true')
    await header.click()
    await expect(header).toHaveAttribute('aria-expanded', 'false')
    await header.click()
    await expect(header).toHaveAttribute('aria-expanded', 'true')
    // 键盘面：主钮 focus → Tab 入菜单（:focus-within 揭示）→ Enter 触发 pin。
    await row(page, 'long-0360').locator('button').first().focus()
    await page.keyboard.press('Tab')
    const keyboardPin = row(page, 'long-0360').locator('[data-session-action="pin"]')
    await expect(keyboardPin).toBeFocused()
    await expect.poll(() => keyboardPin.evaluate(el =>
      getComputedStyle(el.closest('[data-session-menu], [data-session-group-menu]') ?? el).opacity
    ), { timeout: 5_000 }).toBe('1')
    await page.keyboard.press('Enter')
    await expect(keyboardPin).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('[data-section="pinned"] [data-session-id="long-0360"]')).toHaveCount(1)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S10: 零回归——pins/groups 缺席 → 零分节扁平 DOM（行集原样）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    // 前提收窄（run2 复盘）：.atlasweb/ 自 0.1.12 控制面起每 scope 落
    // control.json——W-SIDE-1 断言面 = pins/groups 两 sidecar 缺席。
    expect(existsSync(join(host.mainDir, '.atlasweb', 'pins.json'))).toBe(false)
    expect(existsSync(join(host.mainDir, '.atlasweb', 'groups.json'))).toBe(false)
    await openApp(page, host.baseUrl, host.redeemUrl)
    await expect(page.locator('[data-section]')).toHaveCount(0)
    await expect(page.locator('[data-group-header]')).toHaveCount(0)
    const rows = page.locator('[data-session-list] [data-session-id]')
    await expect(rows).toHaveCount(3)
    // 行集断言（run3 复盘：扁平序 = upstream carrier 序直通，非本波面——
    // W-USE-2 基线腿亦不断序）：三 id 各现 1 + 零分节零组头。
    await expect(page.locator('[data-session-list] [data-session-id="short-0001"]')).toHaveCount(1)
    await expect(page.locator('[data-session-list] [data-session-id="long-0360"]')).toHaveCount(1)
    await expect(page.locator('[data-session-list] [data-session-id="other-0001"]')).toHaveCount(1)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S11: exec 宿主——置顶不扰 execution 会话流（打开已 pin 会话照常回放）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.setViewportSize({ width: 1280, height: 800 })
    await openApp(page, host.baseUrl, host.redeemUrl)
    await expect(row(page, 'short-0001')).toBeVisible()
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="pin"]')).click()
    await expect(page.locator('[data-section="pinned"] [data-session-id="short-0001"]')).toHaveCount(1)
    // 打开已 pin 会话 → 回放照常（置顶面与执行流正交）。
    await row(page, 'short-0001').locator('button').first().click()
    await expect(page.getByText('Execution leg message m001'), '已 pin 会话回放在屏')
      .toBeVisible({ timeout: 20_000 })
    await expect(page.locator('[data-section="pinned"]')).toBeVisible()
  } finally {
    host.close()
  }
})

test('S12: pin×group 双现正交——同 id 置顶 + 归组 → 两区各现一次、rest 无', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await createGroupAndMoveIn(page, 'short-0001', '双现组')
    await (await revealMenuButton(page, 'short-0001', '[data-session-action="pin"]')).click()
    await expect(page.locator('[data-session-id="short-0001"]')).toHaveCount(2)
    await expect(page.locator('[data-section="pinned"] [data-session-id="short-0001"]')).toHaveCount(1)
    await expect(page.locator('[data-section="group"] [data-session-id="short-0001"]')).toHaveCount(1)
    await expect(page.locator('[data-section="rest"] [data-session-id="short-0001"]')).toHaveCount(0)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S13: 分组行内表单——Esc 取消 + 焦点还原触发钮 + aria-label（W-FILE-1 T3 钉 9 焦点环）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await (await revealMenuButton(page, 'short-0001', '[data-group-create]')).click()
    const input = page.locator('[data-group-create-input]')
    await expect(input).toBeVisible()
    await expect(input).toHaveAttribute('aria-label', '新分组名称')
    await expect(input).toBeFocused() // autoFocus 画入
    await input.press('Escape')
    await expect(page.locator('[data-group-create-form]')).toHaveCount(0)
    // 焦点还原（restoreRef 同族）：关闭后触发钮（+）复焦。
    await expect(row(page, 'short-0001').locator('[data-group-create]')).toBeFocused()
    await expect(page.locator('[data-section="group"]')).toHaveCount(0)
  } finally {
    host.close()
    host.cleanup()
  }
})

test('S14: 分组行内表单——空值 Enter 关闭零组 + 失焦取消（W-FILE-1 T3 钉 9）', async ({ page }) => {
  const host = await launchWithSessions()
  try {
    await openApp(page, host.baseUrl, host.redeemUrl)
    await (await revealMenuButton(page, 'short-0001', '[data-group-create]')).click()
    const input = page.locator('[data-group-create-input]')
    await expect(input).toBeVisible()
    // 空值 Enter：trim 空 → 关闭 no-op（零组零提交）。
    await input.fill('   ')
    await input.press('Enter')
    await expect(page.locator('[data-group-create-form]')).toHaveCount(0)
    await expect(page.locator('[data-section="group"]')).toHaveCount(0)
    // 失焦取消：重开（他行）→ fill → 点搜索框（输入失焦）→ 表单关闭零组。
    await (await revealMenuButton(page, 'long-0360', '[data-group-create]')).click()
    const input2 = page.locator('[data-group-create-input]')
    await expect(input2).toBeVisible()
    await input2.fill('弃组')
    await page.getByLabel('搜索会话').click()
    await expect(page.locator('[data-group-create-form]')).toHaveCount(0)
    await expect(page.locator('[data-section="group"]')).toHaveCount(0)
  } finally {
    host.close()
    host.cleanup()
  }
})
