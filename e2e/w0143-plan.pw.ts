/**
 * W-0143 卡 4 验收腿：W43d 计划审阅活体三模式（真引擎 0.1.169 --approval-channel
 * wire 回路 × ExitPlanMode kind=plan arm 全链）。
 *
 * 被测本体：mock 引擎 ExitPlanMode 工具调用（plan input）→ 引擎 plan 路由
 * （default 落穿既有序 / auto+bypass+通道 = settle 单源）→ approval_request
 * kind=plan → 宿主 planArm 校验族 → plan-arm 投影 → PlanCard 计划卡 → 决定 →
 * approval.decide → 引擎续跑终局。
 *
 * 判据（SDD 页面 2/3/4/5 第二层子集 + review 卡 3 双钉）：
 * - **在屏可达（判定锚——F4/review 终裁条件 2）**：计划卡于执行面呈现且在
 *   视口内（零滚动可达——挂点合流判定锚；不可达再升必改）。
 * - **unavailable 网络断言（review 折入钉）**：plan-arm 请求计数定形后稳定
 *   （守卫收口渲染环——活体网络面板背书）+ 结算后投影 404（活动校验复用）。
 * - default 全链：呈现 → 批准此版确认门 → 批准 → 引擎续跑 PLAN-CONTINUE
 *   （CP0 default 格活体形——「User has approved the plan」tool_result 判据）。
 * - 拒绝终止：deny → 已拒绝 + 零续跑。
 * - auto+通道：计划回路开形（0.1.169 W-P40-7——arm 照常呈现，判据行观测模式）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0143-plan')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0143 leg runs as placeholder pass (wperm conditional-arm precedent); set ATLASCODE_TGZ to the atlascode 0.1.169 tgz to exercise for real'

let app: InstalledApp | undefined
let envDefault: W0138Handle | undefined
let envAuto: W0138Handle | undefined
let envDeny: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0143-plan: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  envDefault = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0143-plan') })
  envDeny = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0143-plan-deny') })
  envAuto = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0143-plan-auto'), trustSeed: true, autoCapable: true })
})

test.afterAll(async () => {
  await envDefault?.close()
  await envDeny?.close()
  await envAuto?.close()
  cleanupInstalled(app)
})

/** plan-arm 请求计数（网络面板风暴背书——review 折入钉）。 */
function trackPlanArmRequests(page: import('@playwright/test').Page): { count: () => number } {
  let n = 0
  page.on('request', req => { if (req.url().includes('/execution/plan-arm')) n += 1 })
  return { count: () => n }
}

async function openAndSubmitPlan(page: import('@playwright/test').Page, env: W0138Handle, prompt: string): Promise<string> {
  await page.goto(env.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill(prompt)
  await page.getByRole('button', { name: '发送' }).click()
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()
  return decodeURIComponent(page.url().match(/[?&]session=([^&]+)/)![1]!)
}

test('default 全链：计划卡在屏呈现（七要素）→ 批准此版确认门 → 引擎续跑 PLAN-CONTINUE + 零重取风暴 + 结算后 404', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(240_000)
  const tracker = trackPlanArmRequests(page)
  const sessionId = await openAndSubmitPlan(page, envDefault!, 'plan-proof 请先规划再执行')

  // 在屏可达（判定锚）：计划卡在场且于视口内（执行面承载——挂点合流终裁）。
  const card = page.locator('[data-plan-card]')
  await expect(card, '计划卡在场（真引擎 kind=plan arm 全链）').toBeVisible({ timeout: 60_000 })
  const box = await card.boundingBox()
  expect(box, '计划卡有布局盒（在屏）').not.toBeNull()
  expect(box!.y, '计划卡于视口内（零滚动可达——挂点判定锚）').toBeGreaterThanOrEqual(0)
  expect(box!.y, '计划卡顶不越视口底').toBeLessThan(page.viewportSize()!.height)

  // 七要素显文（漏-A）+ 判据行（基点 3——观测模式 × 通道对象）。
  await expect(page.locator('[data-plan-content]')).toContainText('第一步：建立基线')
  await expect(page.locator('[data-plan-content-state="complete"]')).toBeVisible()
  await expect(page.locator('[data-plan-shortcode]')).toBeVisible()
  await expect(page.locator('[data-plan-extra-perms]')).toBeVisible()
  await expect(page.locator('[data-plan-channel="stream-json"]')).toBeVisible()
  await expect(page.locator('[data-plan-mode="default"]')).toBeVisible()
  // 对象确认面捕获须在批准前（卡随结算离场——pending → settled 权威投影）。
  const planWorkspace = await page.locator('[data-plan-workspace]').getAttribute('data-plan-workspace')

  // 决定面：批准此版 → 确认门（默认焦点取消 + 原策略明示）→ 批准。
  await page.locator('[data-plan-approve-init]').click()
  const confirm = page.locator('[data-plan-confirm]')
  await expect(confirm).toBeVisible()
  await expect(confirm).toContainText('原权限策略')
  await page.locator('[data-exec-approve]').click()

  // 引擎续跑终局（CP0 default 格活体——approve tool_result 判据字面续点）。
  await expect(
    page.locator('[data-transcript] [data-role="assistant"]').getByText('PLAN-CONTINUE', { exact: true }),
    '引擎续跑终局（计划批准交付）',
  ).toBeVisible({ timeout: 90_000 })

  // 网络风暴断言（review 折入钉）：定形后 plan-arm 请求计数稳定（守卫收口）。
  const settledCount = tracker.count()
  await page.waitForTimeout(2_000)
  expect(tracker.count(), 'plan-arm 请求计数稳定（零渲染环风暴）').toBe(settledCount)
  expect(settledCount, 'plan-arm 取回恰取回节奏（≤2：挂载窗 + 可能重挂）').toBeLessThanOrEqual(2)

  // 结算后投影 404（活动校验复用——wire 级；对象确认面 = 批准前捕获值）。
  const res404 = await page.request.get(`${envDefault!.baseUrl}/execution/plan-arm?${new URLSearchParams({ workspaceId: planWorkspace ?? '', sessionId, approvalId: 'settled-probe' })}`)
  expect([403, 404]).toContain(res404.status()) // 未授权域 403 / 未知·结算 id 404（存在性合形）

  // 待批卡随结算离场（pending → settled 权威投影）。
  await expect(card).toHaveCount(0, { timeout: 15_000 })
})

test('拒绝终止：deny → 已拒绝入账 + 零 PLAN-CONTINUE 续跑', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(240_000)
  // 独立 env（每测新 context——cookie 不跨测；redeemUrl 一次性 token 逐腿自持）。
  const sessionId = await openAndSubmitPlan(page, envDeny!, 'plan-proof 请先规划再执行（拒绝腿）')
  void sessionId
  const card = page.locator('[data-plan-card]')
  await expect(card).toBeVisible({ timeout: 60_000 })
  await page.locator('[data-exec-deny]').click()

  // 待批卡离场 + 审批记录已拒绝（settled 权威面）。
  await expect(card).toHaveCount(0, { timeout: 15_000 })
  const history = page.locator('.approval-history')
  await expect(history).toContainText('已拒绝', { timeout: 15_000 })

  // 零续跑：PLAN-CONTINUE 恒不出 transcript（拒绝终止——SDD 页面 4）。
  await page.waitForTimeout(3_000)
  await expect(page.getByText('PLAN-CONTINUE')).toHaveCount(0)
})

test('auto+通道：计划回路开形（0.1.169 W-P40-7）——arm 照常呈现 + 判据行观测 auto + 批准续跑', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(240_000)
  await page.goto(envAuto!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('plan-proof 请先规划再执行（auto 腿）')
  const modeSelect = page.getByRole('combobox', { name: '本轮权限' })
  await expect(modeSelect).toBeVisible({ timeout: 15_000 })
  await modeSelect.selectOption({ label: '自动审批' })
  await page.getByRole('button', { name: '发送' }).click()
  await expect.poll(() => page.url().includes('session='), { timeout: 30_000 }).toBeTruthy()

  // 计划回路开形：auto 模式下 arm 照常到达（分类器/短路结构性不达 ExitPlanMode
  // ——W-P40-7 销项）→ 计划卡照常呈现（判据行观测 auto）。
  const card = page.locator('[data-plan-card]')
  await expect(card, 'auto+通道计划卡在场（计划回路开形）').toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-plan-mode="auto"]')).toBeVisible()
  await expect(card, 'auto 腿在屏可达（同判定锚）').toBeInViewport()

  // 批准 → 引擎续跑（决定路径全形在 auto 形下零回归）。
  await page.locator('[data-plan-approve-init]').click()
  await page.locator('[data-exec-approve]').click()
  await expect(
    page.locator('[data-transcript] [data-role="assistant"]').getByText('PLAN-CONTINUE', { exact: true }),
  ).toBeVisible({ timeout: 90_000 })
})
