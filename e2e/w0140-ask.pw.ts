/**
 * W-0140 卡 1 验收腿：AC-06 答案通道活体（真引擎 0.1.162 --ask-channel wire 回路）。
 *
 * 被测本体：mock 引擎 AskUserQuestion 工具调用 → 引擎 ask_user_request wire
 * （questions 全量结构化载荷）→ 宿主臂透传 → 问题卡片渲染 → 答案提交 →
 * ask_user_response 回写 → 引擎续跑终局。
 *
 * 判据（P40 §8.2 + review 注记①）：
 * - **wire 全链**：卡片渲染 = questions 载荷透传（option label/description/
 *   preview 面）；提交 = allowedKeys 白名单回写；一次性 = 已答 ask 二次 409。
 * - **独立通道分立**：ask 卡片零审批卡面字段（data-exec-approval 不在场）。
 * - **续跑闭合**：答案回写后引擎完成回合（assistant 终局在案）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0140-ask')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0140 leg runs as placeholder pass (wperm conditional-arm precedent); set ATLASCODE_TGZ to the atlascode 0.1.162 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0140-ask: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0140-ask') })
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

test('AC-06 答案通道活体：ask 卡片渲染（载荷透传）→ 提交 → 引擎续跑终局；一次性 409；零审批卡面', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  await page.goto(env!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('ask-proof 请通过提问确认方案')
  await page.getByRole('button', { name: '发送' }).click()

  // 会话 id（URL 深链）。
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()
  const sessionId = decodeURIComponent(page.url().match(/[?&]session=([^&]+)/)![1]!)

  // 问题卡片活体：questions 载荷透传渲染（wire ask_user_request → 宿主臂 →
  // 轮询投影 → 卡片）。option.preview 渲染面（review 注记①）。
  const card = page.locator('[data-ask-card]')
  await expect(card, 'ask 卡片在场（真引擎 wire 全链）').toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-ask-question="选哪个方案?"]')).toBeVisible()
  await expect(page.locator('[data-ask-option-label="甲方案"]')).toBeVisible()
  await expect(page.locator('[data-ask-option-description="方案一"]')).toBeVisible()
  await expect(page.locator('[data-ask-option-preview="甲方案"]')).toContainText('cfg-A')
  // 独立通道分立：零审批卡面字段（⑤反向分集）。
  await expect(page.locator('[data-exec-approval]')).toHaveCount(0)
  await page.locator('[data-pending-jump]').click()
  await expect(card).toBeFocused()
  // askId 提前抓（提交后 cards 消失——一次性腿的 wire 取证锚）。
  const askId = await card.first().getAttribute('data-ask-id')

  // 提交：选 甲方案 → 引擎续跑（mock rule 3 final_after_tool → 终局）。
  await page.locator('[data-ask-option="甲方案"] input').first().check()
  await page.locator('[data-ask-submit]').click()

  // 续跑闭合（0.1.40 gate 腿 b——Codex 判据：卡片消失≠成功，**引擎 tool_result
  // 实收答案续跑 = 唯一成功判据**）：表清 + assistant 终局在案（mock rule 3
  // final_after_tool 二调 → 'done' 对话区呈现 = 引擎实收答案续跑实证）。
  await expect(page.locator('[data-ask-cards]')).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByText('done', { exact: true }).first(), '引擎续跑终局在案（tool_result 实收）').toBeVisible({ timeout: 30_000 })

  // 一次性 wire 形：同 askId 二次提交 → 409 alreadyAnswered（resolved 镜像）。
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
