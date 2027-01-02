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
 * - **T06 核心形腿**（+1 → **114@16**；预注册
 *   docs/2026-12-21-t06-core-preregistration.md——F4 会签放行 + review
 *   预审三锐化折入）：Bypass 开启 → 同操作连续三轮直过（marker-t06-N
 *   逐轮 fs 主判据 + 零审批卡 + 「实际生效 · 完全权限」回执）→ page.reload()
 *   会话重绑 → 分支判别（引擎生效面先行 + 显示面 select 真相不变量：
 *   select 值 == 引擎生效；RED 形态分流——生效面绿而 select 红 = 分支 B
 *   授权显示反向谎报升 F4；生效面缺 = 续接缺失常规缺陷）→ 第四轮直过
 *   （续接非仅显示）→ data-exec-bypass-exit 退出 → 第五轮审批卡复现 +
 *   marker-5 零落盘。腿级 timeout 放宽 180s（预注册裁示③：单腿 5 轮 +
 *   reload 预算）。mock 规则 5 随腿扩展：prompt 显式 marker-<名> →
 *   $MOCK_MARKER 同目录同名落盘（wperm1 族重建路径逐字同原形，零波及）。
 *   分支 B 判定成立 → T06-B 修复卡 @64ef818（显示态单源化）闭卡，本腿
 *   转正 GREEN。
 * - **T06 扩展形腿**（+2 → **116@16**；预注册
 *   docs/2026-12-21-t06-extended-preregistration.md——F4 会签 + review
 *   预审双齐 2026-12-21）：E-审批三轮保持（默认 env：card → 仅允许本次
 *   → marker-ext-a-N → 回执「实际生效 · 审批」×3 + 选态零漂移 + 三轮各有
 *   卡 = 门未失守；明确不走 Always-offer 规则面——W4 域）+ F-Auto 三轮
 *   保持（信任种子 env：三轮文本回合回执「实际生效 · 自动审批」+ select 恒
 *   auto，hydrate 轴复用；**F 腿文本形定谳**——选态保持与显示一致为本体，
 *   auto 分类器执行 face 归 T04 双端验收不入 canon）。**review 硬要求**：
 *   F 腿 beforeAll 分段探针三段证据（workspace_untrusted → model_
 *   unsupported → available）留 fixture 判据（harness seedProbe），种子未
 *   生效腿 RED 带阶段归因，禁静默空转绿。轮间 settle 门折入（T06-B 教训）。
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
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wperm1-bypass')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — wperm1 legs run as placeholder pass (v2-gate conditional-arm precedent); set ATLASCODE_TGZ to the isolated atlascode 0.1.156 tgz to exercise for real'

let app: InstalledApp | undefined
let envA: W0138Handle | undefined
let envB: W0138Handle | undefined
let envC: W0138Handle | undefined
let envD: W0138Handle | undefined
let envE: W0138Handle | undefined
let envF: W0138Handle | undefined
let envG: W0138Handle | undefined
let envH: W0138Handle | undefined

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
  // 腿 T06：核心形序列（marker-t06-N 逐轮族——markerPath 指首件定同目录，
  // mock 规则 5 按 prompt 名落 $MOCK_MARKER 同目录 marker-t06-N）
  envF = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-t06-1') })
  // 腿 T06-E：审批三轮保持（默认 env；marker-ext-a-N 逐轮族）
  envG = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-ext-a-1') })
  // 腿 T06-F：Auto 三轮保持（信任种子 env——trustSeed + autoCapable 双键，
  // 分段探针三段证据留 seedProbe fixture 判据；F 腿文本回合零 marker 用途）
  envH = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-ext-f-unused'), trustSeed: true, autoCapable: true })
})

test.afterAll(async () => {
  await envA?.close()
  await envB?.close()
  await envC?.close()
  await envD?.close()
  await envE?.close()
  await envF?.close()
  await envG?.close()
  await envH?.close()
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
  await expect(page.getByText('实际生效 · 完全权限')).toBeVisible({ timeout: 60_000 })
  expect(await page.locator('[data-exec-approval]').count()).toBe(0)
  await expect.poll(() => existsSync(join(app.installDir, 'marker-reg-b')), { timeout: 30_000 }).toBe(true)
})

test('E1 确认独立于发送：零任务确认即常驻态 → 切回审批即退出', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  await page.goto(envE!.redeemUrl)
  const permissions = page.getByLabel('本轮权限')
  await permissions.selectOption('bypassPermissions')
  await expect(page.getByRole('dialog', { name: '开启完全权限？' })).toBeVisible()
  await expect(page.locator('[data-exec-bypass-cancel]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-exec-bypass-dialog]')).toHaveCount(0)
  await expect(permissions).toBeFocused()
  await expect(permissions).toHaveValue('default')
  await expect(page.locator('[data-exec-bypass-active]')).toHaveCount(0)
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

// —— T06 核心形腿（预注册 docs/2026-12-21-t06-core-preregistration.md；
// F4 会签放行 + review 预审三锐化折入：分支协议 / marker-N fs 主判据 /
// 单腿顺序形 + timeout 放宽）。被测本体 = 序列连续性（3 轮 + 刷新 +
// 第 4 轮 + 退出回归待批），拆腿即拆被测物。 ——
test('T06 核心形：Bypass 连续三轮直过 → 刷新续接（显示真相不变量）→ 第四轮直过 → 退出回归待批', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  // 预注册裁示③：单腿 5 轮 + reload 预算，腿级 timeout 相应放宽。
  test.setTimeout(180_000)
  const installDir = app!.installDir
  const marker = (n: number): string => join(installDir, `marker-t06-${n}`)
  // 第 1 轮（B 腿同形提交序）：开启态已在 → 首条任务直过——零审批卡 +
  // marker-1 落盘（fs 主判据）+「实际生效 · 完全权限」回执（引擎生效面）。
  await page.goto(envF!.redeemUrl)
  await enableBypass(page)
  await submitWithBypassOn(page, '请用 Bash 工具创建标记文件 marker-t06-1。')
  await expect(page.getByText('实际生效 · 完全权限')).toBeVisible({ timeout: 60_000 })
  expect(await page.locator('[data-exec-approval]').count()).toBe(0)
  await expect.poll(() => existsSync(marker(1)), { timeout: 30_000 }).toBe(true)
  // 会话已建：URL 写 ?session=（刷新后的自动恢复入口——续接前件）。
  await expect(page).toHaveURL(/session=/, { timeout: 30_000 })
  // 轮间 settle 门（T06-B 显示单源化后的序列语义）：回合终态（queue 清）
  // + 显示态 hydrate 就绪（未确认面清零 = 显示态已从引擎回执 re-derive，
  // payload 源就绪）——「连续三轮」= 逐轮完成序，非 run 内并发序。
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  // 第 2/3 轮：同操作连续直过（序列连续性本体；逐轮 marker 归属 =「各执
  // 行一次」）。续轮走会话内输入区（first-wave 续聊形）。
  for (const n of [2, 3]) {
    await expect(page.locator('[data-exec-input]')).toBeEditable({ timeout: 30_000 })
    await page.locator('[data-exec-input]').fill(`请用 Bash 工具创建标记文件 marker-t06-${n}。`)
    await page.locator('[data-exec-submit]').click()
    await expect.poll(() => existsSync(marker(n)), { timeout: 60_000 }).toBe(true)
    await expect(page.getByText('实际生效 · 完全权限')).toBeVisible({ timeout: 30_000 })
    expect(await page.locator('[data-exec-approval]').count()).toBe(0)
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
    await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  }
  // 刷新续接（预注册分支判别）：cookie 续 auth + ?session= 重绑。断言序
  // = 分支判别本体：引擎生效面先行（usePermissionMode 回显 = 引擎真值），
  // 显示面 select 随后钉显示真相不变量（select 值 == 引擎生效值）。
  await page.reload()
  // W1/243 意图预选形（手册验收行「刷新 → 切回会话」的直译）：reload 后 bare
  // ?session= = 意图暂存（工作区选择不绕行）→ 选择确认 = 切回会话（意图消费
  // → 会话重绑）。
  await expect(page.locator('[data-workspace-list]')).toBeVisible({ timeout: 30_000 })
  await page.locator('[data-workspace-option="main"]').click()
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('实际生效 · 完全权限')).toBeVisible({ timeout: 30_000 })
  // RED 形态分流（预注册分支协议，两形态皆不静默不适配）：本断言 RED 而
  // 上断言（生效面）绿 = 分支 B 授权显示反向谎报（显示 default 实启用，
  // 比 02 原缺陷更危）→ 升 F4 按授权显示谎报类缺陷办，腿留 RED 作证；
  // 上断言 RED = 引擎侧续接缺失（常规缺陷）。
  await expect(page.getByLabel('本轮权限'), '刷新后显示面须续接 Bypass（显示真相不变量；若本断言 RED 而生效面绿 = 分支 B 授权显示反向谎报，升 F4）').toHaveValue('bypassPermissions', { timeout: 30_000 })
  // 第四轮直过 = 续接非仅显示（引擎生效行为证据）。
  await expect(page.locator('[data-exec-input]')).toBeEditable({ timeout: 30_000 })
  await page.locator('[data-exec-input]').fill('请用 Bash 工具创建标记文件 marker-t06-4。')
  await page.locator('[data-exec-submit]').click()
  await expect.poll(() => existsSync(marker(4)), { timeout: 60_000 }).toBe(true)
  await expect(page.getByText('实际生效 · 完全权限')).toBeVisible({ timeout: 30_000 })
  expect(await page.locator('[data-exec-approval]').count()).toBe(0)
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  // 退出回归待批：输入区「退出」退 Bypass（预注册点名形）→ 常驻态消 →
  // 第五轮 → 审批卡复现（退出语义 = 待批回归本体）+ marker-5 零落盘
  // （未批准不执行）。
  await page.locator('[data-exec-bypass-exit]').click()
  await expect(page.locator('[data-exec-bypass-active]')).toBeHidden({ timeout: 10_000 })
  await expect(page.locator('[data-exec-input]')).toBeEditable({ timeout: 30_000 })
  await page.locator('[data-exec-input]').fill('请用 Bash 工具创建标记文件 marker-t06-5。')
  await page.locator('[data-exec-submit]').click()
  await expect(page.locator('[data-exec-approval]')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => existsSync(marker(5)), { timeout: 5_000 }).toBe(false)
})

// —— T06 扩展形双腿（预注册 docs/2026-12-21-t06-extended-preregistration.md；
// F4 会签 + review 预审双齐 2026-12-21：E 审批三轮保持 + F Auto 三轮保持 =
// 手册验收行后半「审批和 Auto 各连续三轮保持」。轮间 settle 门折入；分类器
// 执行 face 归 T04 双端验收不入 canon；E 腿明确不走 Always-offer 规则面
// （W4 域）。） ——

test('T06-E 审批三轮保持：逐轮审批门（卡→仅允许本次→marker→回执审批）+ 选态零漂移', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  const installDir = app!.installDir
  const markerA = (n: number): string => join(installDir, `marker-ext-a-${n}`)
  await page.goto(envG!.redeemUrl)
  for (const n of [1, 2, 3]) {
    if (n === 1) {
      await page.getByRole('textbox', { name: '首条消息' }).fill('请用 Bash 工具创建标记文件 marker-ext-a-1。')
      await page.getByRole('button', { name: '发送' }).click()
    } else {
      await expect(page.locator('[data-exec-input]')).toBeEditable({ timeout: 30_000 })
      await page.locator('[data-exec-input]').fill(`请用 Bash 工具创建标记文件 marker-ext-a-${n}。`)
      await page.locator('[data-exec-submit]').click()
    }
    // 审批门前置：卡在场 → 仅允许本次（仅本次形，Always-offer 规则面不沾）
    const card = page.locator('[data-exec-approval]')
    await expect(card).toBeVisible({ timeout: 60_000 })
    await page.getByRole('button', { name: '仅允许本次' }).click()
    await expect(card).toBeHidden({ timeout: 30_000 })
    await expect.poll(() => existsSync(markerA(n)), { timeout: 30_000 }).toBe(true)
    await expect(page.getByText('实际生效 · 审批')).toBeVisible({ timeout: 30_000 })
    // 轮间 settle 门（T06-B 教训：回合终态 + hydrate 就绪）
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
    await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  }
  // 保持断言：选态零漂移 + Bypass 未在场（三轮各有卡 = 审批门未失守）
  await expect(page.getByLabel('本轮权限')).toHaveValue('default')
  expect(await page.locator('[data-exec-bypass-active]').count()).toBe(0)
})

test('T06-F Auto 三轮保持：种子分段证据 pre-flight + 三轮回执「实际生效 · 自动审批」+ select 恒 auto', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  // review 硬要求 pre-flight：分段探针三段证据（harness seedProbe fixture
  // 判据）——种子未生效在此 RED 带阶段归因，禁静默空转绿。
  const probe = envH!.seedProbe
  expect(probe?.stageA, '分段 A（无信任种子、有模型）期待 workspace_untrusted——信任门未显影').toBe('workspace_untrusted')
  expect(probe?.stageB, '分段 B（+信任种子、无模型形）期待 model_unsupported——模型存在性门未显影').toBe('model_unsupported')
  expect(probe?.stageC, '分段 C（+真 settings 模型在 +supportsAutoMode）期待 auto.available=true—— operative 种子链未生效').toBe(true)
  await page.goto(envH!.redeemUrl)
  // capabilities auto.available 实证后 auto option enabled（种子链 e2e 侧面）
  await expect(page.getByLabel('本轮权限').locator('option[value="auto"]')).toBeEnabled({ timeout: 30_000 })
  await page.getByLabel('本轮权限').selectOption('auto')
  for (const n of [1, 2, 3]) {
    const text = `连通性测试 ${n}：请只回复 PONG。`
    if (n === 1) {
      await page.getByRole('textbox', { name: '首条消息' }).fill(text)
      await page.getByRole('button', { name: '发送' }).click()
    } else {
      await expect(page.locator('[data-exec-input]')).toBeEditable({ timeout: 30_000 })
      await page.locator('[data-exec-input]').fill(text)
      await page.locator('[data-exec-submit]').click()
    }
    // 回执真相 + 选态保持（hydrate 轴复用：bind 窗未确认 → 回显 auto → 显示 auto）
    await expect(page.getByText('实际生效 · 自动审批')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByLabel('本轮权限')).toHaveValue('auto', { timeout: 30_000 })
    expect(await page.locator('[data-exec-approval]').count()).toBe(0)
    // 轮间 settle 门
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
    await expect(page.locator('[data-exec-permission-unconfirmed]')).toHaveCount(0, { timeout: 30_000 })
  }
  // 保持终断言：三轮后选态零漂移
  await expect(page.getByLabel('本轮权限')).toHaveValue('auto')
})
