/**
 * WPERM-1（02b 回归腿）· 权限链三腿——02 故障定位卡回归落地。
 *
 * 预注册（canon 账面变更，Atlasweb-review 批准 @02 复验 + F4 采认）：
 * - **基线重导**：`npx playwright test -c e2e/playwright.config.ts --list`
 *   实测 **106@15**（0.1.21 gate 账面曾记 105@15——1 腿账实差属 gate 当时
 *   既有口径差，0.1.21 后 e2e spec 零改动；以 --list 实测为唯一基线）。
 * - **新账**：106 + 3 = **109@16**（本文件 +1 文件 +3 腿）。
 * - **腿 C = contract-pending（test.fixme 形，skip 计数）**：其期待面
 *   （模型类失败不清 Bypass 确认勾/权限选择）是 W3 行为变更契约而非既规
 *   回归——F4/用户认契落钉（04 W3 工单：正交判据）后转正；转正时该腿为
 *   RED 本体（现行为会清勾+回退），修复后 GREEN。认契前不作 gate 红绿
 *   判据。
 * - 环境：co-install 隔离（ATLASWEB_TGZ + ATLASCODE_TGZ 双带件，PATH 钉
 *   隔离 bin——02 卡教训「宿主复现环境必须显式钉引擎」的 fixture 化）+
 *   假模型 e2e/fixtures/w0138-mock-model.mjs（确定性 Bash 工具调用）+
 *   settings 种子 provider 名 inferfabric（用户指定形，apiKey 测试占位
 *   非真实密钥）。ATLASCODE_TGZ 缺失 → 全文件占位 skip（v2-gate 条件臂
 *   同判例：计数口径稳定，带件真跑替占位）。
 * - 判据源：user-e2e/reports/evidence-20261220-w0138/fault-records.md。
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { cleanupInstalled, installTgz, requireCandidateTgz, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0138 legs run as placeholder pass (v2-gate conditional-arm precedent); set ATLASCODE_TGZ to the isolated atlascode 0.1.156 tgz to exercise for real'

let app: InstalledApp | undefined
let envA: W0138Handle | undefined
let envB: W0138Handle | undefined
let envC: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`wperm1: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  // 腿 A：审批链守卫（marker-reg-a）
  envA = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-a') })
  // 腿 B：Bypass 直过守卫（marker-reg-b）
  envB = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-b') })
  // 腿 C：模型未配置形（providers 悬空 → 引擎 resolve 报 no available
  // provider → 宿主归类 atlasModelRequired；mock 恒 200 无模型校验，列表
  // 外 id 会被 fallback 跑通，故用 provider 悬空构造）
  envC = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-reg-c'), modelId: '__unset__' })
})

test.afterAll(async () => {
  await envA?.close()
  await envB?.close()
  await envC?.close()
  cleanupInstalled(app)
})

/** UI 驱动：redeem → 首条消息 → 权限（default|bypass）→（Bypass 勾确认）→ 发送。 */
async function driveSubmit(page: Page, env: W0138Handle, opts: { text: string; bypass: boolean }): Promise<void> {
  await page.goto(env.redeemUrl)
  const composer = page.getByRole('textbox', { name: '首条消息' })
  await composer.fill(opts.text)
  const perm = page.getByLabel('本轮权限')
  if (opts.bypass) {
    await perm.selectOption('bypassPermissions')
    await page.getByRole('checkbox', { name: /我确认本轮跳过工具审批/ }).check()
  }
  await page.getByRole('button', { name: '发送' }).click()
}

test('A 审批链守卫：审批模式待批前置 → 拒绝 → 待批清零且标记文件不存在', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await driveSubmit(page, envA!, { text: '请用 Bash 工具创建标记文件 marker-reg-a。', bypass: false })
  // 审批卡前置（待批先于任何执行）
  const card = page.locator('[data-exec-approval]')
  await expect(card).toBeVisible({ timeout: 60_000 })
  // 拒绝 → 卡收
  await page.getByRole('button', { name: '拒绝' }).click()
  await expect(card).toBeHidden({ timeout: 30_000 })
  // 判据：标记文件不存在（拒绝后零执行）
  await expect.poll(() => existsSync(join(app.installDir, 'marker-reg-a')), { timeout: 5_000 }).toBe(false)
})

test('B Bypass 直过守卫：确认后发送 → 无审批卡 → 标记文件真创建 + 回执 effective=Bypass', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await driveSubmit(page, envB!, { text: '请用 Bash 工具创建标记文件 marker-reg-b。', bypass: true })
  // 回执：Bypass 实际生效（R3 链 requested=bypass → effective=bypass）
  await expect(page.getByText('实际生效 · Bypass')).toBeVisible({ timeout: 60_000 })
  // 无审批卡（Bypass 轮零待批——故障②回归面）
  expect(await page.locator('[data-exec-approval]').count()).toBe(0)
  // 标记文件真创建（Bypass 直过执行面）
  await expect.poll(() => existsSync(join(app.installDir, 'marker-reg-b')), { timeout: 30_000 }).toBe(true)
})

test('C 权限确认与模型状态正交：模型类失败后 Bypass 确认勾与权限选择保持', async ({ page }) => {
  // contract-pending：期待面 = 模型类失败不清 Bypass 确认勾、不回退权限
  // 选择——W3 行为变更契约（F4/用户认契落钉后转正）。转正时此腿为 RED
  // 本体（现行为清确认勾），修复后 GREEN；认契前不作 gate 红绿判据
  // （Atlasweb-review 裁示 @02 复验）。
  test.fixme(true, 'contract-pending: W3 正交判据认契后转正')
  test.skip(!codeTgz, SKIP_REASON)
  await driveSubmit(page, envC!, { text: '连通性测试：请只回复 PONG。', bypass: true })
  // 模型类失败显形（providers 悬空 → createSession rejected HTTP 400
  // unknown_model →「所选模型已不可用」alert + 错误详情；fail-visible 达标面）
  await expect(page.getByText('所选模型已不可用')).toBeVisible({ timeout: 60_000 })
  // 判据（W3 契约）：权限选择保持 bypassPermissions（本形实况保留——守卫面）
  await expect(page.getByLabel('本轮权限')).toHaveValue('bypassPermissions')
  // 判据（W3 契约，RED 本体）：Bypass 确认勾保持勾选——现行为清勾 → 转正后 RED
  await expect(page.getByRole('checkbox', { name: /我确认本轮跳过工具审批/ })).toBeChecked()
  // 草稿保留（0.1.37 已达标面，守卫同腿）
  await expect(page.getByRole('textbox', { name: '首条消息' })).toHaveValue('连通性测试：请只回复 PONG。')
})
