/**
 * D1 回归腿（F4 裁定 2026-12-21：发现即修，回归腿先行立 RED）。
 *
 * 被测本体：派生（fork）会话首回合的审批通道——default 模式 + 无害 Bash
 * 操作 → 审批卡必须复现（approval.requested 达宿主）。
 *
 * **现状 = RED（D1 在案证据）**：派生首回合零 approval.requested（approvals
 * 端点双侧零条目；工具未执行；回合以模型续文本终）——三探针实证在
 * docs/2026-12-21-w2-permission-verdict.md §6；疑 engine 0.1.157
 * `--fork-session` × `--approval-channel stream-json` 首回合交互。
 * engine 修形落地（fork 首回合审批通道接通）→ 本腿翻绿。
 *
 * 对照形（腿内前件）：非 fork 源会话同参审批卡在场（本腿自证 rig 有效——
 * 卡缺失非 harness 因子）。
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { cleanupInstalled, installTgz, requireCandidateTgz, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('d1-derive-approval')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — d1 leg runs as placeholder pass (wperm conditional-arm precedent); set ATLASCODE_TGZ to the isolated atlascode 0.1.157 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`d1: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-d1a') })
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

async function submitFirst(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: '首条消息' }).fill(text)
  await page.getByRole('button', { name: '发送' }).click()
}

test('D1 回归：源会话审批卡在场（rig 自证）→ 派生首回合同参审批卡必须复现（现 RED = D1）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)
  const installDir = app!.installDir
  // 对照前件：非 fork 源会话 default 模式 → 审批卡在场（rig 有效性自证）
  await page.goto(env!.redeemUrl)
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-d1a。')
  const card = page.locator('[data-exec-approval]')
  await expect(card, '对照形：非 fork 首回合审批卡在场（rig 自证）').toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: '仅允许本次' }).click()
  await expect(card).toBeHidden({ timeout: 30_000 })
  await expect.poll(() => existsSync(join(installDir, 'marker-d1a')), { timeout: 30_000 }).toBe(true)
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
  // 被测本体：派生（fork）首回合同参 → 审批卡必须复现
  // （现 RED：零 approval.requested——verdict §6 三探针；engine 修形翻绿）。
  await page.locator('[data-new-task]').click()
  const deriveCheck = page.locator('[data-new-session-derive-check]')
  await expect(deriveCheck).toBeVisible({ timeout: 30_000 })
  await deriveCheck.check()
  await submitFirst(page, '请用 Bash 工具创建标记文件 marker-d1b。')
  await expect(page.locator('[data-exec-approval]'), 'D1：派生首回合审批卡必须复现（approval.requested 达宿主）').toBeVisible({ timeout: 60_000 })
  await expect.poll(() => existsSync(join(installDir, 'marker-d1b')), { timeout: 5_000 }).toBe(false)
})
