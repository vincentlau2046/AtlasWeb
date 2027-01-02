import { writeFileSync } from 'node:fs'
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
    writeFileSync(join(env.workspaceDir, 'brief.md'), '项目说明的已核对内容')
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
    await file.press('Enter')
    await expect(page.getByRole('dialog', { name: '文件预览' })).toContainText('项目说明的已核对内容')
    await page.screenshot({ path: info.outputPath('archived-read-preview.png'), animations: 'disabled' })
  } finally {
    await env.close()
  }
})
