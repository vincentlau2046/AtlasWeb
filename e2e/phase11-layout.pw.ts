import { expect, test } from '@playwright/test'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'

test('会话排版在桌面和窄屏保留正文与键盘操作', async ({ page }, info) => {
  test.setTimeout(120_000)
  const env = await startW0138Env({
    webTgz: requireCandidateTgz(),
    codeTgz: requireAtlascodeTgz()!,
    trustSeed: true,
    markerPath: info.outputPath('marker'),
  })
  try {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(env.redeemUrl)
    const first = page.locator('[data-new-session-input]')
    await first.press('Shift+Tab')
    await first.press('Tab')
    await first.focus()
    await page.screenshot({ path: info.outputPath('01-start.png'), animations: 'disabled' })

    await first.fill('w47-write-preview')
    await page.locator('[data-new-session-submit]').click()
    const approval = page.locator('[data-exec-approval]')
    await expect(approval).toBeVisible({ timeout: 45_000 })
    await page.screenshot({ path: info.outputPath('02-running.png'), animations: 'disabled' })
    await approval.getByRole('button', { name: '拒绝' }).press('Enter')
    const transcript = page.locator('[data-transcript]')
    await expect(transcript.getByText('W47-WRITE-DONE', { exact: true })).toBeVisible({ timeout: 30_000 })
    const message = transcript.locator('[data-role="user"][data-message-id]').first()
    const copy = message.getByRole('button', { name: '复制消息链接' })
    await copy.focus()
    await expect(copy).toBeFocused()
    await page.screenshot({ path: info.outputPath('03-settled.png'), animations: 'disabled' })
    if (process.env.ATLAS_VISUAL_BASELINE !== '1') {
      await expect(message.locator('.web-code-message-actions')).toBeVisible()
      const width = await message.evaluate(node => node.getBoundingClientRect().width)
      expect(width).toBeLessThan(480)
    }
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 })
      if (width === 390) await page.keyboard.press('Escape')
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: info.outputPath(`settled-${width}.png`), animations: 'disabled' })
    }
  } finally {
    await env.close()
  }
})
