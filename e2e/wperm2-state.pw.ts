/**
 * WPERM-2（W2-T7）· 宿主授权态真形腿族——store 落盘/多标签陈旧/派生与会话
 * 隔离（R7）。
 *
 * 预注册（04 工单 v1.3 §W2 七行状态机的 pw 真形面；w2PermissionRoutes.test.ts
 * 单元判据的 e2e 侧——真实浏览器 + 真实安装件 + 真实 store 文件）：
 * - **S1（T4 主断言真形 + store 落盘）**：settle 窗确认（新会话面板零会话
 *   确认 → POST permission-mode 200）→ 首条 Bash 任务 → 引擎以 bypass 启动
 *  （回执「实际生效 · Bypass」+ marker 落盘 + 零审批卡）；store 真形断言：
 *   `<cfgDir>/permission-state.json` 存在、0600、恰一 bypassAuthorized 条目
 *   且键尾 = 真实 sessionId（草稿键单次转移消费——uuid 条目留存但授权清零）。
 * - **S2（R6 多标签陈旧）**：同会话双页——页 2 退出（setMode default）→
 *   重确认（revision 递增）→ 页 2 bypass 直过；页 1 陈旧 revision 提交 →
 *   409 stalePermissionRevision 明示面（错误详情含 HTTP 409 + 宿主现值）+
 *   草稿保留 + marker 零落盘。
 * - **S3（R7 派生隔离——store 断言面）**：bypass 会话 → 派生新建（源显示态
 *   随面板，草稿键已消费 + 版本递增）→ 派生 createSession 授权不可核：
 *   store 零新增 bypass 条目（源授权零复制）+ 引擎零 bypass 执行（marker
 *   零落盘）+ 显示面 hydrate 回真（审批）。
 *   **已知缺陷披露（D1，W2 卡外——derive face）**：派生会话首回合 default
 *   模式 Bash 审批卡缺失（纯 default 源会话同现——零 bypass 关联，非 W2
 *   回归；approvals 端点双侧零条目，引擎 fork 首回合零 approval.requested；
 *   疑 engine 0.1.157 --fork-session × approval-channel 交互）。故本腿不断
 *   言审批卡复现，R7 行为本体（卡复现）由 S4 非派生形承载。
 * - **S4（R7 会话隔离——行为本体）**：bypass 会话 → 新建任务（零派生）→
 *   面板显示态仍 Bypass（用户零改动）→ 提交 → 宿主草稿键已消费 →
 *   fail-closed default：审批卡复现 + marker 零落盘（授权不随客户端显示态
 *   走——store 会话键隔离本体）。
 * - 环境：co-install tar 直置（ATLASWEB_TGZ + ATLASCODE_TGZ，PATH 单段钉）；
 *   假模型 w0138-mock-model.mjs；ATLASCODE_TGZ 缺失 → 腿内条件 skip
 *   （wperm1 同判例）。判据源：04 工单 v1.3 §W2 + 预注册 v2 @8b28114。
 */
import { existsSync, statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { cleanupInstalled, installTgz, requireCandidateTgz, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wperm2-state')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — wperm2 legs run as placeholder pass (wperm1 conditional-arm precedent); set ATLASCODE_TGZ to the isolated atlascode 0.1.157 tgz to exercise for real'

let app: InstalledApp | undefined
let envA: W0138Handle | undefined
let envB: W0138Handle | undefined
let envC: W0138Handle | undefined
let envD: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`wperm2: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  // 腿 S1：settle 窗主断言 + store 真形（marker-st1）
  envA = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-st1') })
  // 腿 S2：多标签陈旧（marker-st2a/b/c 同目录）
  envB = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-st2a') })
  // 腿 S3：派生隔离（marker-sd1 源 + sd2 派生）
  envC = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-sd1') })
  // 腿 S4：会话隔离（独立 env——redeem token 单次兑换不可跨腿复用）
  envD = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-sd1') })
})

test.afterAll(async () => {
  await envA?.close()
  await envB?.close()
  await envC?.close()
  await envD?.close()
  cleanupInstalled(app)
})

/** W2 会话级 Bypass 开启（新会话面板形——确认走宿主 POST 端点）。 */
async function enableBypass(page: Page): Promise<void> {
  await page.getByLabel('本轮权限').selectOption('bypassPermissions')
  const dialog = page.locator('[data-exec-bypass-dialog]')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await dialog.locator('[data-exec-bypass-confirm]').click()
  await expect(page.locator('[data-exec-bypass-active]')).toBeVisible({ timeout: 10_000 })
}

async function submitFirst(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: '首条消息' }).fill(text)
  await page.getByRole('button', { name: '发送' }).click()
}

test('S1 settle 窗主断言真形：零会话确认 → 首条 bypass 启动 + store 0600 落盘（单次转移后恰一会话键条目）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  const env = envA!
  await page.goto(env.redeemUrl)
  await enableBypass(page)
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-st1。')
  await expect(page.getByText('实际生效 · Bypass')).toBeVisible({ timeout: 60_000 })
  expect(await page.locator('[data-exec-approval]').count()).toBe(0)
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-st1')), { timeout: 30_000 }).toBe(true)
  await expect(page).toHaveURL(/session=([A-Za-z0-9-]+)/, { timeout: 30_000 })
  const sid = /session=([A-Za-z0-9-]+)/.exec(page.url())?.[1]
  expect(sid, '会话 id 可解析（store 键断言前件）').toBeTruthy()
  // store 真形：宿主配置根 permission-state.json（0600），单次转移后
  // 恰一 bypassAuthorized 条目且绑定真实 sessionId（草稿键授权清零留存）。
  const storePath = join(env.installRoot, 'cfg', 'permission-state.json')
  await expect.poll(() => existsSync(storePath), { timeout: 10_000 }).toBe(true)
  expect(statSync(storePath).mode & 0o777, 'store 文件 0600（安全复审②单主面）').toBe(0o600)
  const store = JSON.parse(readFileSync(storePath, 'utf8')) as Record<string, { mode?: string; revision?: number; bypassAuthorized?: boolean }>
  const authorized = Object.entries(store).filter(([, e]) => e.bypassAuthorized === true)
  expect(authorized.length, '恰一 bypass 授权条目（草稿键消费 + 会话键获授权）').toBe(1)
  expect(authorized[0]![0].endsWith(`,"${sid}"]`), '授权条目键 = 真实 sessionId（单次转移）').toBe(true)
  expect(authorized[0]![1].mode).toBe('bypassPermissions')
  expect(authorized[0]![1].revision).toBeGreaterThanOrEqual(1)
})

test('S2 R6 多标签陈旧：页 2 退出+重确认 → 页 2 直过；页 1 陈旧版本提交 → 409 明示 + 草稿保留', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  const env = envB!
  // 页 1：确认 → 首条直过（会话 live，revision 1）
  await page.goto(env.redeemUrl)
  await enableBypass(page)
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-st2a。')
  await expect(page.getByText('实际生效 · Bypass')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-st2a')), { timeout: 30_000 }).toBe(true)
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  // 页 2（同 context 同凭据）：hydrate → 退出（setMode default）→ 重确认
  //（revision 递增）→ bypass 直过（页 2 版本新鲜）。
  const page2 = await page.context().newPage()
  await page2.goto(page.url())
  // 裸 ?session= = 意图暂存（W1/243 预选形）→ 工作区确认 = 会话重绑
  //（T06 刷新续接同形）。
  await expect(page2.locator('[data-workspace-list]')).toBeVisible({ timeout: 30_000 })
  await page2.locator('[data-workspace-option="main"]').click()
  await expect(page2.locator('[data-exec-composer]')).toBeVisible({ timeout: 30_000 })
  await expect(page2.locator('[data-exec-bypass-active]')).toBeVisible({ timeout: 30_000 })
  await page2.locator('[data-exec-bypass-exit]').click()
  await expect(page2.locator('[data-exec-bypass-active]')).toBeHidden({ timeout: 10_000 })
  await enableBypass(page2)
  await page2.locator('[data-exec-input]').fill('请用 Bash 工具创建标记文件 marker-st2b。')
  await page2.locator('[data-exec-submit]').click()
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-st2b')), { timeout: 60_000 }).toBe(true)
  await expect(page2.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  // 页 1（陈旧 revision）：提交 → 409 stalePermissionRevision 明示面 +
  // 草稿保留 + marker 零落盘（宿主 revision = 唯一依据）。
  const staleText = '请用 Bash 工具创建标记文件 marker-st2c。'
  await page.locator('[data-exec-input]').fill(staleText)
  await page.locator('[data-exec-submit]').click()
  const err = page.locator('[data-exec-error]')
  await expect(err).toBeVisible({ timeout: 30_000 })
  const detail = await err.locator('details').textContent()
  expect(detail).toContain('HTTP 409')
  expect(detail).toContain('宿主现值')
  await expect(page.locator('[data-exec-input]')).toHaveValue(staleText)
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-st2c')), { timeout: 5_000 }).toBe(false)
})

test('S3 R7 派生隔离（store 断言面）：派生 createSession 授权不可核 → store 零新增 bypass + 引擎零 bypass 执行', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  const env = envC!
  const storePath = join(env.installRoot, 'cfg', 'permission-state.json')
  // 源会话：bypass 直过（marker-sd1）
  await page.goto(env.redeemUrl)
  await enableBypass(page)
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-sd1。')
  await expect(page.getByText('实际生效 · Bypass')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-sd1')), { timeout: 30_000 }).toBe(true)
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  const sid1 = /session=([A-Za-z0-9-]+)/.exec(page.url())?.[1]
  const readAuthorizedCount = (): number => existsSync(storePath)
    ? Object.values(JSON.parse(readFileSync(storePath, 'utf8')) as Record<string, { bypassAuthorized?: boolean }>).filter(e => e.bypassAuthorized === true).length
    : 0
  const before = readAuthorizedCount()
  // 派生新建：源显示态随面板（select 仍 Bypass——用户零改动），草稿键已
  // 消费 + 版本递增 → 授权不可核 → fail-closed default（R7 授权零复制）。
  await page.locator('[data-new-task]').click()
  const deriveCheck = page.locator('[data-new-session-derive-check]')
  await expect(deriveCheck).toBeVisible({ timeout: 30_000 })
  await deriveCheck.check()
  await expect(page.getByLabel('本轮权限')).toHaveValue('bypassPermissions', { timeout: 10_000 })
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-sd2。')
  await expect(page).toHaveURL(/session=([A-Za-z0-9-]+)/, { timeout: 30_000 })
  const sid2 = /session=([A-Za-z0-9-]+)/.exec(page.url())?.[1]
  expect(sid2).toBeTruthy()
  expect(sid2).not.toBe(sid1)
  // 行为本体（d1-fix 后派生 = 正常会话审批语义）：授权不可核 → fail-closed
  // default → **审批卡复现**（派生首回合审批通道接通——d1-fix 前此面缺失）
  // + 引擎零 bypass 执行（待批窗 marker 零落盘）。
  await expect(page.locator('[data-exec-approval]')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-sd2')), { timeout: 5_000 }).toBe(false)
  // store 断言本体：授权条目数不增（派生零复制）且派生 sessionKey 零 bypass。
  await expect.poll(() => existsSync(storePath), { timeout: 10_000 }).toBe(true)
  const store = JSON.parse(readFileSync(storePath, 'utf8')) as Record<string, { mode?: string; bypassAuthorized?: boolean }>
  const authorized = Object.entries(store).filter(([, e]) => e.bypassAuthorized === true)
  expect(authorized.length, '授权条目数不增（源授权零复制到派生）').toBe(before)
  expect(authorized.every(([k]) => !k.endsWith(`,"${sid2}"]`)), '派生 sessionKey 零 bypass 授权').toBe(true)
  // 显示面随回合 settle + hydrate 回真（拒绝卡 → 回合终 → 引擎生效 = 审批）。
  await page.getByRole('button', { name: '拒绝' }).click()
  await expect(page.locator('[data-exec-approval]')).toBeHidden({ timeout: 30_000 })
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByLabel('本轮权限')).toHaveValue('default', { timeout: 30_000 })
})

test('S4 R7 会话隔离（行为本体）：新建零派生 → 面板显示态 Bypass 而宿主授权已消费 → 审批卡复现', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  const env = envD!
  // 独立 env：源会话 bypass 直过（marker-sd1）→ 新建零派生（marker-sd4）。
  await page.goto(env.redeemUrl)
  await enableBypass(page)
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-sd1。')
  await expect(page.getByText('实际生效 · Bypass')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-sd1')), { timeout: 30_000 }).toBe(true)
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  // 新建（零派生）：面板显示态仍 Bypass（源 display 态随面板），草稿键
  // 已消费 → 宿主 fail-closed default → 审批卡复现（授权不随显示态走）。
  await page.locator('[data-new-task]').click()
  await expect(page.getByLabel('本轮权限')).toHaveValue('bypassPermissions', { timeout: 30_000 })
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-sd4。')
  const card = page.locator('[data-exec-approval]')
  await expect(card).toBeVisible({ timeout: 60_000 })
  // W4-S1 卡面：触发原因行恒在（0.1.157 mock 场景 reason=unknown → 未报告
  // 缺省形——四值真形由单元层 enum 判据承载，pw 面钉行在 + 零徽标缺省）。
  await expect(card.locator('[data-exec-approval-reason]')).toBeVisible({ timeout: 10_000 })
  await expect(card.locator('[data-exec-approval-reason]')).toContainText('触发原因：')
  await expect(card.locator('[data-exec-approval-forced]')).toHaveCount(0)
  await expect.poll(() => existsSync(join(app!.installDir, 'marker-sd4')), { timeout: 5_000 }).toBe(false)
  // 宿主态：新会话键零授权（草稿消费形——授权不随显示态走）。
  await expect(page).toHaveURL(/session=([A-Za-z0-9-]+)/, { timeout: 30_000 })
  const sid4 = /session=([A-Za-z0-9-]+)/.exec(page.url())?.[1]
  const storePath = join(env.installRoot, 'cfg', 'permission-state.json')
  const store = JSON.parse(readFileSync(storePath, 'utf8')) as Record<string, { bypassAuthorized?: boolean }>
  expect(Object.entries(store).some(([k]) => k.endsWith(`,"${sid4}"]`) && store[k]!.bypassAuthorized === true),
    '新会话 sessionKey 零 bypass 授权').toBe(false)
})
