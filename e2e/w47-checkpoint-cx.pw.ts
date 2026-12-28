/**
 * W47 首卡 T5b 验收腿：checkpoint/CX Web 消费活体（工单 v1.0 §2 T5——
 * docs/2026-12-28-w47-card1-checkpoint-cx-ticket.md；判据形 = W-UI1 新判据
 * ——computed/found-in-screen 为准）。
 *
 * 五腿对表（CD-01~08/X1-8 Web 侧映射裁剪）：
 * - W47-CX-1（CX-01/X1）：设置「项目上下文」tab——plugins/skills/hooks 真清单
 *   投影表 + unsupported 稳定注记（副作用零面——真 CLI 清单渲染）。
 * - W47-CX-6（CX-06/X6）：context 未知 → estimation unavailable 诚实显文
 *   （禁伪造 0 直证）。
 * - W47-CD-7（CD-07/D7）：changes 非 Git 工作区 → not_git_repo 业务形专面
 *   显文（D6 rc0 error 闭集）。
 * - W47-CD-5（CD-05/D5 前段）：checkpoint 块渲染（empty/list 形）+ 预览入口。
 * - W47-CD-1（CD-01/D1/D2）：Write 审批真回合 → file_preview 臂卡面在屏
 *   （path/content_state 分列）→ 批准 → 文件落盘（D4 CAS 显文位随在）。
 */
import { expect, test } from '@playwright/test'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w47-checkpoint-cx')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w47 legs run as placeholder pass; set ATLASCODE_TGZ to exercise for real'

let app: InstalledApp | undefined
let envCx: (W0138Handle & { installRoot: string }) | undefined
let envChanges: (W0138Handle & { installRoot: string }) | undefined
let envCp: (W0138Handle & { installRoot: string }) | undefined
let envWrite: (W0138Handle & { installRoot: string }) | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w47-checkpoint-cx: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  envCx = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w47-cx'), trustSeed: true })
  envChanges = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w47-changes'), trustSeed: true })
  envCp = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w47-cp'), trustSeed: true })
  envWrite = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w47-write'), trustSeed: true })
})

test.afterAll(async () => {
  await envCx?.close()
  await envChanges?.close()
  await envCp?.close()
  await envWrite?.close()
  cleanupInstalled(app)
})

async function openPanel(page: import('@playwright/test').Page, env: W0138Handle & { installRoot: string }, prompt: string): Promise<void> {
  await page.goto(env.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill(prompt)
  await page.getByRole('button', { name: '发送' }).click()
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()
}

test('W47-CX-1/CX-6：项目上下文 tab——真清单投影 + unsupported 注记 + context 诚实显文', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envCx!
  await openPanel(page, env, 'hello')
  await page.getByRole('button', { name: '设置' }).click()
  await page.getByRole('button', { name: '项目上下文' }).click()
  const panel = page.locator('[data-context-workspace="main"]')
  await expect(panel, 'CX 面板呈现').toBeVisible({ timeout: 30_000 })
  // 真清单投影表三件（plugins 真清单 ≥0 条或空态均在形——形状门后渲染）。
  await expect(panel.locator('[data-context-projection="plugins"]')).toBeVisible()
  await expect(panel.locator('[data-context-projection="skills"]')).toBeVisible()
  await expect(panel.locator('[data-context-projection="hooks"]')).toBeVisible()
  // unsupported 稳定注记（CX-07——零可点击入口面）。
  await expect(panel.locator('[data-context-unsupported]')).toContainText('只读投影')
  // context 诚实显文（CX-06——estimation unavailable 禁伪造 0）。
  await expect(panel.locator('[data-context-tokens]')).toContainText('不伪造')
})

test('W47-CD-7：changes 非 Git 工作区 → not_git_repo 业务形专面显文（D7）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envChanges!
  await openPanel(page, env, 'hello')
  await page.locator('.web-code-deliverables-title').click()
  await page.locator('[data-panel-tab="workspace"]').click()
  const block = page.locator('[data-exec-changes-block]')
  await block.locator('summary').click()
  await expect(block.locator('[data-changes-business="not_git_repo"]'), '非 Git 闭集显文').toBeVisible({ timeout: 30_000 })
})

test('W47-CD-5 前段：checkpoint 块渲染 + list/empty 形（D5 前段）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envCp!
  await openPanel(page, env, 'hello')
  await page.locator('.web-code-deliverables-title').click()
  await page.locator('[data-panel-tab="workspace"]').click()
  const block = page.locator('[data-exec-checkpoint-block]')
  await block.locator('summary').click()
  await expect(block.locator('[data-checkpoint-empty], [data-checkpoint-list]'), 'empty/list 二形其一').toBeVisible({ timeout: 30_000 })
})

test('W47-CD-1：Write 审批真回合 → file_preview 臂卡面 → 批准落盘（D1/D2）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envWrite!
  // prompt 关键词 = mock 模型规则 4.5（w47-write-preview → Write tool_use）——
  // 模型替身 fixture 驱动，engine 审批链（file_preview 臂装配/决策期绑定/写
  // 落盘）全真 0.1.181。
  await openPanel(page, env, 'w47-write-preview 请创建 hello-w47.txt')
  const arm = page.locator('[data-file-preview-arm]')
  await expect(arm, 'file_preview 臂卡面在屏').toBeVisible({ timeout: 60_000 })
  await expect(arm.locator('[data-file-path]')).toContainText('hello-w47')
  // 批准 → 引擎执行 → 文件落盘（D1 全弧）。
  await page.locator('[data-exec-approve]').first().click()
  await expect.poll(() => existsSync(join(env.workspaceDir, 'hello-w47.txt')), '批准后文件落盘').toBe(true, { timeout: 60_000 })
})
