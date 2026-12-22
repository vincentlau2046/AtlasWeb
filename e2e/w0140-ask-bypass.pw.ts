/**
 * W-0140 卡 2 gate 腿 e 活体：Bypass 模式完整提问回路（0.1.167 模式短路销项直证）。
 *
 * 判据（F4 宿主呈现判据②同形）：bypass + --ask-channel 显式通道 → 宿主获
 * 提问回路。Bypass 授权流 = W2-T4 settle 窗（bypassConfirmed 单次转移——
 * 草稿键授权态判定，未核 = fail-closed default + 明示分列）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0140-ask-bypass')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0140-bypass leg runs as placeholder pass; set ATLASCODE_TGZ to the atlascode 0.1.167 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0140-ask-bypass: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0140-bypass'), trustSeed: true })
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

test('AC-06 gate 腿 e 活体：Bypass 模式完整提问回路——卡片呈现 → 提交 → 引擎续跑终局', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  await page.goto(env!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('ask-proof 请通过提问确认方案')
  const modeSelect = page.getByRole('combobox', { name: '本轮权限' })
  await expect(modeSelect).toBeVisible({ timeout: 15_000 })
  await modeSelect.selectOption({ label: 'Bypass' })
  // Bypass 确认流（W2-T4：bypassConfirmed 单次转移——确认对话框挡发送）。
  await page.locator('[data-exec-bypass-confirm]').click()
  await page.getByRole('button', { name: '发送' }).click()

  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()

  const card = page.locator('[data-ask-card]')
  await expect(card, 'Bypass 模式 ask 卡片在场（短路销项直证）').toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-ask-question="选哪个方案?"]')).toBeVisible()

  const askId = await card.first().getAttribute('data-ask-id')
  await page.locator('[data-ask-option="甲方案"] input').first().check()
  await page.locator('[data-ask-submit]').click()
  await expect(page.locator('[data-ask-cards]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByText('done', { exact: true }).first(), 'Bypass 模式引擎续跑终局在案').toBeVisible({ timeout: 30_000 })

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
