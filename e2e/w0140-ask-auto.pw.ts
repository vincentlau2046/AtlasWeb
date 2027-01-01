/**
 * W-0140 卡 2 gate 腿 e 活体：Auto 模式完整提问回路（0.1.167 模式短路销项直证）。
 *
 * 判据（F4 宿主呈现判据②收档）：0.1.166 前 autoDecide 短路跳过 ask 分支
 * （分类器车道）——0.1.167 模式短路销项 = auto/bypass + --ask-channel 显式
 * 通道 → 宿主获提问回路（ask 卡片呈现 + 答案回写 + 引擎续跑终局）。
 * trustSeed ∧ autoCapable 双种子（T06 扩展 F 形）→ capabilities auto
 * available → UI 权限切「自动」→ ask-proof 活体全链。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0140-ask-auto')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0140-auto leg runs as placeholder pass; set ATLASCODE_TGZ to the atlascode 0.1.167 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0140-ask-auto: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0140-auto'), trustSeed: true, autoCapable: true })
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

test('AC-06 gate 腿 e 活体：Auto 模式完整提问回路——卡片呈现 → 提交 → 引擎续跑终局（0.1.167 模式短路销项直证）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  await page.goto(env!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('ask-proof 请通过提问确认方案')
  // 权限切「自动」（trustSeed ∧ autoCapable 双种子 → auto available——未信任态 combobox disabled 的销项面）。
  const modeSelect = page.getByRole('combobox', { name: '本轮权限' })
  await expect(modeSelect).toBeVisible({ timeout: 15_000 })
  await modeSelect.selectOption({ label: '自动审批' })
  await page.getByRole('button', { name: '发送' }).click()

  // 会话 id（URL 深链）。
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()

  // Auto 模式提问回路：卡片呈现（0.1.167 模式短路销项直证——0.1.166 此处
  // 走分类器零卡片）。
  const card = page.locator('[data-ask-card]')
  await expect(card, 'Auto 模式 ask 卡片在场（短路销项直证）').toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-ask-question="选哪个方案?"]')).toBeVisible()

  // 提交 → 引擎续跑终局（tool_result 实收 = 唯一成功判据）。
  const askId = await card.first().getAttribute('data-ask-id')
  await page.locator('[data-ask-option="甲方案"] input').first().check()
  await page.locator('[data-ask-submit]').click()
  await expect(page.locator('[data-ask-cards]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByText('done', { exact: true }).first(), 'Auto 模式引擎续跑终局在案').toBeVisible({ timeout: 30_000 })

  // 一次性 wire 形（Auto 回路同门）。
  const sessionId = decodeURIComponent(page.url().match(/[?&]session=([^&]+)/)![1]!)
  const second = await page.evaluate(async ({ id, sid }) => {
    const res = await fetch(`/execution/asks/${id}/answers`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workspaceId: 'main', sessionId: sid, answers: { '选哪个方案?': '乙方案' } }),
    })
    return { status: res.status, body: await res.json().catch(() => null) as { code?: string } | null }
  }, { id: askId!, sid: sessionId })
  expect(second.status).toBe(409)
  expect(second.body?.code).toBe('alreadyAnswered')
})
