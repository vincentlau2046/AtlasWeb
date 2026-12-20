/**
 * WPERM-1（02b→W3）· 权限链腿族——02 故障定位回归 + W3 交互换代候选腿。
 *
 * 预注册（canon 账面变更，Atlasweb-review 批准 @02 复验 + F4 采认；W3 增
 * 量随 04 工单 v1.1）：
 * - **基线重导**：`npx playwright test -c e2e/playwright.config.ts --list`
 *   实测 **106@15**（0.1.21 gate 账 105@15 = gate 当时既有账实差，以
 *   --list 实测为唯一基线）→ 02b 三腿后 109@16（实跑核）。
 * - **W3 增量**：+2 腿（D1 atlasModelRequired 臂形 + E1 对话框独立形）
 *   → **111@16**；B 腿/C 腿改 W3 会话级控件交互形（对 0.1.37 锚 RED =
 *   候选腿判别力范式，W3 实施后 GREEN）。C 腿 fixme 解除（W3 正交判据
 *   已落钉 @工单 v1.1——转正形）。
 * - **两形守卫**（Atlasweb-review 条件 1）：providers 悬空（unknown_model
 *   400 前置拒，envC）+ atlasModelRequired 臂（envD：mock 引擎分类错误——
 *   body.model ∉ mock /v1/models → 400 Unknown model → 引擎流内失败 →
 *   宿主 cliHealth.ts:19 regex 归类）。两形判据 = 模型类失败**不清会话
 *   权限选择 / Bypass 开启态** + 草稿保留 + 就地原因（alert）。
 * - 环境：co-install tar 直置（ATLASWEB_TGZ + ATLASCODE_TGZ 双带件，PATH
 *   单段钉）；假模型 w0138-mock-model.mjs（确定性 Bash + 引擎分类错误臂）；
 *   settings 种子 provider 名 inferfabric（用户指定形，apiKey 测试占位）。
 *   ATLASCODE_TGZ 缺失 → 腿内条件 skip（v2-gate 条件臂同判例）。
 * - 判据源：user-e2e/reports/evidence-20261220-w0138/fault-records.md +
 *   04 工单 v1.1 W3 节。
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { cleanupInstalled, installTgz, requireCandidateTgz, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — wperm1 legs run as placeholder pass (v2-gate conditional-arm precedent); set ATLASCODE_TGZ to the isolated atlascode 0.1.156 tgz to exercise for real'

let app: InstalledApp | undefined
let envA: W0138Handle | undefined
let envB: W0138Handle | undefined
let envC: W0138Handle | undefined
let envD: W0138Handle | undefined
let envE: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`wperm1: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  // 腿 A：审批链守卫（marker-reg-a）
  envA = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-a') })
  // 腿 B：Bypass 直过（marker-reg-b）
  envB = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-b') })
  // 腿 C：providers 悬空（unknown_model 400 前置拒——「所选模型已不可用」形）
  envC = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-c'), modelId: '__unset__' })
  // 腿 D1：atlasModelRequired 臂（models 列表外 id → mock 400 引擎分类错误 →
  // 引擎流内失败归类——「模型尚未配置」形；marker-reg-d）
  envD = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-d'), modelId: 'Unknown-Model' })
  // 腿 E1：对话框独立形（好模型独立实例——redeem 单次兑换，不与 B 共享）
  envE = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-e') })
})

test.afterAll(async () => {
  await envA?.close()
  await envB?.close()
  await envC?.close()
  await envD?.close()
  await envE?.close()
  cleanupInstalled(app)
})

/** 审批模式提交（零 Bypass 交互——腿 A 专用）。 */
async function submitDefault(page: Page, env: W0138Handle, text: string): Promise<void> {
  await page.goto(env.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill(text)
  await page.getByRole('button', { name: '发送' }).click()
}

/** W3 会话级 Bypass 开启（交互换代形）：下拉选 Bypass → 确认对话框 →
 *  确认（独立于发送，零任务）→ 常驻态现。对 0.1.37 锚 RED（交互不存在）。 */
async function enableBypass(page: Page): Promise<void> {
  await page.getByLabel('本轮权限').selectOption('bypassPermissions')
  const dialog = page.locator('[data-exec-bypass-dialog]')
  await expect(dialog).toBeVisible({ timeout: 10_000 })
  await dialog.locator('[data-exec-bypass-confirm]').click()
  await expect(page.locator('[data-exec-bypass-active]')).toBeVisible({ timeout: 10_000 })
}

/** W3 后 Bypass 已开启形的任务提交（草稿填 + 发送；开启态已在）。 */
async function submitWithBypassOn(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: '首条消息' }).fill(text)
  await page.getByRole('button', { name: '发送' }).click()
}

test('A 审批链守卫：审批模式待批前置 → 拒绝 → 待批清零且标记文件不存在', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await submitDefault(page, envA!, '请用 Bash 工具创建标记文件 marker-reg-a。')
  const card = page.locator('[data-exec-approval]')
  await expect(card).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: '拒绝' }).click()
  await expect(card).toBeHidden({ timeout: 30_000 })
  await expect.poll(() => existsSync(join(app.installDir, 'marker-reg-a')), { timeout: 5_000 }).toBe(false)
})

test('B Bypass 直过守卫：会话级开启 → 发送 → 无审批卡 → 标记文件真创建 + 回执 effective=Bypass', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await page.goto(envB!.redeemUrl)
  await enableBypass(page)
  await submitWithBypassOn(page, '请用 Bash 工具创建标记文件 marker-reg-b。')
  await expect(page.getByText('实际生效 · Bypass')).toBeVisible({ timeout: 60_000 })
  expect(await page.locator('[data-exec-approval]').count()).toBe(0)
  await expect.poll(() => existsSync(join(app.installDir, 'marker-reg-b')), { timeout: 30_000 }).toBe(true)
})

test('E1 确认独立于发送：零任务确认即常驻态 → 切回审批即退出', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await page.goto(envE!.redeemUrl)
  await enableBypass(page)
  // 独立于发送：零任务确认后常驻态在场（零会话零推理——URL 不跳 session）
  expect(page.url()).not.toContain('session=')
  // 切回审批 → 常驻态消（Bypass 退出）
  await page.getByLabel('本轮权限').selectOption('default')
  await expect(page.locator('[data-exec-bypass-active]')).toBeHidden({ timeout: 10_000 })
})

test('C 正交守卫（unknown_model 形）：模型类失败不清 Bypass 开启态/权限选择，草稿保留', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await page.goto(envC!.redeemUrl)
  await enableBypass(page)
  const draft = '连通性测试：请只回复 PONG。'
  await submitWithBypassOn(page, draft)
  // 就地原因（fail-visible）：unknown_model 400 →「所选模型已不可用」alert
  await expect(page.getByText('所选模型已不可用')).toBeVisible({ timeout: 60_000 })
  // W3 正交判据：Bypass 开启态保留（不清/不静默降级）
  await expect(page.locator('[data-exec-bypass-active]')).toBeVisible({ timeout: 10_000 })
  // 权限选择保持 bypassPermissions
  await expect(page.getByLabel('本轮权限')).toHaveValue('bypassPermissions')
  // 草稿保留
  await expect(page.getByRole('textbox', { name: '首条消息' })).toHaveValue(draft)
})

test('D1 正交守卫（atlasModelRequired 臂形）：引擎流内模型失败同判据', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await page.goto(envD!.redeemUrl)
  await enableBypass(page)
  const draft = '连通性测试：请只回复 PONG。'
  await submitWithBypassOn(page, draft)
  // 就地原因：引擎流内 400 → turn.failed → atlasModelRequired 归类 →「模型尚未配置」
  await expect(page.getByText('模型尚未配置')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-exec-bypass-active]')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByLabel('本轮权限')).toHaveValue('bypassPermissions')
  await expect(page.getByRole('textbox', { name: '首条消息' })).toHaveValue(draft)
})
