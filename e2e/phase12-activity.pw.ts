import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'

test('运行中读取接续到同一会话的历史文件', async ({ page }, info) => {
  test.setTimeout(90_000)
  const env = await startW0138Env({
    webTgz: requireCandidateTgz(),
    codeTgz: requireAtlascodeTgz()!,
    trustSeed: true,
    markerPath: info.outputPath('marker'),
  })
  try {
    writeFileSync(join(env.workspaceDir, 'brief.md'), '第一行\n项目说明的已核对内容\n第三行\n')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('Respond with a single word ready')
    await page.locator('[data-new-session-submit]').click()
    const transcript = page.locator('[data-transcript]')
    await expect(transcript.getByText('ready', { exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-exec-running]')).toHaveCount(0)
    const input = page.locator('[data-exec-input]')
    await input.fill('work-trace-read-proof 请核对项目说明')
    await input.press('Enter')
    await expect(transcript.locator('[data-live-tool-trail]')).toContainText('读取文件', { timeout: 30_000 })
    await expect(transcript.getByText('已核对项目说明。', { exact: true })).toBeVisible({ timeout: 45_000 })
    await page.reload()
    const trail = transcript.locator('[data-tool-trail]').filter({ hasText: '读取文件' })
    await trail.locator('summary').press('Enter')
    const file = trail.getByRole('button', { name: '查看 brief.md' })
    await expect(file).toBeVisible()
    await expect(trail).toContainText('读取时第 2 行')
    await file.press('Enter')
    await expect(page.getByRole('dialog', { name: '文件预览' })).toContainText('项目说明的已核对内容')
    await page.screenshot({ path: info.outputPath('archived-read-preview.png'), animations: 'disabled' })
  } finally {
    await env.close()
  }
})

test('三个直属子代理的完成、失败和停止保留在原回合', async ({ page }, info) => {
  test.setTimeout(120_000)
  const env = await startW0138Env({
    webTgz: requireCandidateTgz(), codeTgz: requireAtlascodeTgz()!,
    trustSeed: true, markerPath: info.outputPath('marker'),
  })
  try {
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('Respond with a single word ready')
    await page.locator('[data-new-session-submit]').click()
    const transcript = page.locator('[data-transcript]')
    await expect(transcript.getByText('ready', { exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-exec-running]')).toHaveCount(0)
    const input = page.locator('[data-exec-input]')
    await input.fill('parallel-agent-proof 请核对三份测试材料')
    await input.press('Enter')
    const approve = page.locator('[data-exec-approve]').first()
    for (let index = 0; index < 3; index++) {
      await expect(approve).toBeEnabled({ timeout: 25_000 })
      const approvalId = await approve.getAttribute('data-exec-approve')
      await approve.click()
      await expect(page.locator(`[data-exec-approve="${approvalId}"]`)).toHaveCount(0)
    }
    const live = transcript.locator('[data-live-tool-trail]')
    await expect(live.locator('[data-direct-agent]')).toHaveCount(3, { timeout: 20_000 })
    await live.locator('summary').press('Enter')
    const pending = live.locator('[data-direct-agent]').filter({ hasText: '核对待处理材料' })
    await pending.getByRole('button', { name: '停止 核对待处理材料' }).click()
    await expect(pending).toHaveAttribute('data-agent-status', 'cancelled')
    await expect(transcript.getByText('后台检查已委派。', { exact: true })).toBeVisible({ timeout: 45_000 })
    await page.reload()
    const tools = transcript.locator('[data-tool-trail]').filter({ hasText: '委派子任务' }).first()
    await tools.locator('summary').click()
    await tools.getByRole('button', { name: '查看子代理结果' }).click()
    await expect(tools.locator('[data-agent-status="completed"]')).toHaveCount(1, { timeout: 25_000 })
    await expect(tools.locator('[data-agent-status="failed"]')).toHaveCount(1)
    await expect(tools.locator('[data-agent-status="cancelled"]')).toHaveCount(1)
    await expect(transcript.getByText('代理停止后的晚到内容。')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('agent-history.png') })
  } finally { await env.close() }
})

test('历史检索可打开命中文件并按需读取实际命令输出', async ({ page }, info) => {
  test.setTimeout(90_000)
  const env = await startW0138Env({
    webTgz: requireCandidateTgz(), codeTgz: requireAtlascodeTgz()!,
    trustSeed: true, markerPath: info.outputPath('marker'),
  })
  try {
    mkdirSync(join(env.workspaceDir, 'notes'))
    writeFileSync(join(env.workspaceDir, 'notes', 'match.md'), 'MATCH-DETAIL-CANARY')
    writeFileSync(join(env.workspaceDir, 'notes', 'other.md'), 'unrelated')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('Respond with a single word ready')
    await page.locator('[data-new-session-submit]').click()
    const transcript = page.locator('[data-transcript]')
    await expect(transcript.getByText('ready', { exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-exec-running]')).toHaveCount(0)
    const input = page.locator('[data-exec-input]')
    await input.fill('work-trace-search-command-proof 请核对说明')
    await input.press('Enter')
    await page.locator('[data-exec-approve]').first().click({ timeout: 45_000 })
    await expect(transcript.getByText('检索和命令核对完成。', { exact: true })).toBeVisible({ timeout: 45_000 })
    await page.reload()
    const trail = transcript.locator('[data-tool-trail]').filter({ hasText: '搜索内容' })
    await trail.locator('summary').press('Enter')
    const match = trail.getByRole('button', { name: '查看 notes/match.md' })
    await expect(match).toBeVisible()
    await expect(trail.getByRole('button', { name: '查看 notes/other.md' })).toHaveCount(0)
    await match.press('Enter')
    await expect(page.getByRole('dialog', { name: '文件预览' })).toContainText('MATCH-DETAIL-CANARY')
    await page.keyboard.press('Escape')
    await expect(trail.getByText('PHASE12-COMMAND-PROOF', { exact: true })).toHaveCount(0)
    await trail.getByRole('button', { name: '查看命令输出' }).press('Enter')
    await expect(trail.getByLabel('标准输出')).toHaveText('PHASE12-COMMAND-PROOF')
    await page.screenshot({ path: info.outputPath('search-command.png') })
  } finally { await env.close() }
})

test('停止回合后刷新仍能读取同一会话并继续', async ({ page }, info) => {
  test.setTimeout(90_000)
  const env = await startW0138Env({
    webTgz: requireCandidateTgz(), codeTgz: requireAtlascodeTgz()!,
    trustSeed: true, markerPath: info.outputPath('marker'),
  })
  try {
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('Respond with a single word ready')
    await page.locator('[data-new-session-submit]').click()
    const transcript = page.locator('[data-transcript]')
    await expect(transcript.getByText('ready', { exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-exec-running]')).toHaveCount(0)
    const input = page.locator('[data-exec-input]')
    await input.fill('phase12-stop-proof 停止这一轮')
    await input.press('Enter')
    await expect.poll(() => existsSync(env.mockCountFile) && readFileSync(env.mockCountFile, 'utf8').includes('phase12_stop')).toBe(true)
    await page.getByRole('button', { name: '停止本轮' }).press('Enter')
    await expect(page.getByText('任务已取消', { exact: true })).toBeVisible({ timeout: 20_000 })
    await page.reload()
    await expect(transcript.getByText('ready', { exact: true })).toHaveCount(1)
    await expect(page.getByRole('region', { name: '回合结果' })).toContainText('已停止')
    const session = new URL(page.url()).searchParams.get('session')!
    const reopened = new URL((await env.restartHost()).redeemUrl)
    reopened.searchParams.set('session', session)
    await page.goto(reopened.toString())
    await expect(transcript.getByText('ready', { exact: true })).toHaveCount(1)
    await expect(page.getByRole('region', { name: '回合结果' })).toContainText('最近回合已停止')
    await input.fill('Respond with a single word recovered')
    await input.press('Enter')
    await expect(transcript.getByText('recovered', { exact: true })).toHaveCount(1, { timeout: 30_000 })
    await expect(transcript.getByText('STOP-LATE-CANARY')).toHaveCount(0)
  } finally { await env.close() }
})
