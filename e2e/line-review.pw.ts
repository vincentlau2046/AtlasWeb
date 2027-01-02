import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'

installReclaimBarrier('line-review')

test('桌面逐条评审，旧版本拦截，窄屏重选', async ({ page }, info) => {
  test.setTimeout(160_000)
  const codeTgz = requireAtlascodeTgz()
  test.skip(!codeTgz, '需要 AtlasCode 包')
  const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
    markerPath: info.outputPath('marker'), trustSeed: true })
  try {
    let supported = false
    try {
      const cli = join(env.installRoot, 'install', 'node_modules', '.bin', 'atlas')
      const output = execFileSync(cli, ['reviews', 'capabilities', '--json'], {
        cwd: env.workspaceDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, HOME: env.homeDir, ATLAS_CONFIG_DIR: env.configDir },
      })
      supported = JSON.parse(output).review_receipt === 1
    } catch { /* Test the legacy path for a CLI without this capability. */ }
    if (process.env.ATLAS_REQUIRE_REVIEW_RECEIPT === '1') expect(supported).toBe(true)
    const file = join(env.workspaceDir, 'review.txt')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('review-seed-fixture')
    await page.locator('[data-new-session-submit]').click()
    const approve = page.locator('[data-exec-approve]')
    await expect(approve).toBeVisible({ timeout: 45_000 })
    await approve.press('Enter')
    const latest = page.locator('[data-latest-delivery]')
    await expect(latest).toBeVisible({ timeout: 45_000 })
    expect(readFileSync(file, 'utf8')).toBe('First draft\nSecond draft\n')

    await latest.press('Enter')
    const panel = page.locator('[data-deliverables]')
    await panel.getByRole('button', { name: '最大化' }).click()
    await panel.locator('[data-delivery-kind="added"] > summary').press('Enter')
    await panel.getByRole('button', { name: '选行评审' }).press('Enter')
    for (const [line, note] of [[1, 'review-one-fixture'], [2, 'review-two-fixture']] as const) {
      await panel.getByRole('button', { name: '修改后第 ' + line + ' 行' }).press('Enter')
      await panel.getByLabel('修订意见').fill(note)
      await expect.poll(() => panel.locator('.patch-review-note').evaluate(el => getComputedStyle(el).gridColumnStart)).toBe('2')
      await panel.getByRole('button', { name: '保存评审意见' }).press('Enter')
      await expect(panel.locator('[data-line-review]').filter({ hasText: note })).toBeVisible()
      await expect(panel.getByLabel('修订意见')).toHaveCount(0)
    }
    const one = panel.locator('[data-line-review]').filter({ hasText: 'review-one-fixture' })
    const two = panel.locator('[data-line-review]').filter({ hasText: 'review-two-fixture' })
    await expect(panel.locator('[data-line-review]')).toHaveCount(2)
    await one.getByRole('button', { name: '处理此条' }).press('Enter')
    await expect(page.locator('[data-active-review]')).toContainText('review-one-fixture')
    await expect(page.locator('[data-exec-input]')).toBeFocused()
    await page.locator('[data-exec-input]').press('Enter')
    await expect(approve).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-steer-send]')).toHaveCount(0)
    expect(readFileSync(file, 'utf8')).toBe('First draft\nSecond draft\n')
    await approve.press('Enter')
    await expect(page.locator('[data-transcript]')).toContainText('REVIEW-ONE-DONE', { timeout: 45_000 })
    await expect(latest).toBeVisible()
    await latest.press('Enter')
    const expected = supported ? 'changed' : 'unverified'
    await expect(one.locator('[data-review-status]')).toHaveAttribute('data-review-status', expected)
    if (supported) {
      await one.getByRole('button', { name: '查看修订差异' }).press('Enter')
      await expect(panel.locator('[data-delivery-kind="modified"] > summary')).toBeFocused()
      await expect(panel.locator('.patch-view')).toContainText('First revised')
    }
    expect(readFileSync(file, 'utf8')).toBe('First revised\nSecond draft\n')

    const calls = readFileSync(env.mockCountFile, 'utf8')
    await two.getByRole('button', { name: '处理此条' }).press('Enter')
    await expect(page.locator('[data-active-review]')).toContainText('review-two-fixture')
    await expect(page.locator('[data-exec-input]')).toBeFocused()
    await page.locator('[data-exec-input]').press('Enter')
    await expect(two.locator('[data-review-status]')).toHaveAttribute('data-review-status', 'stale')
    await expect(page.locator('[data-exec-error]')).toContainText('文件版本已改变')
    expect(readFileSync(env.mockCountFile, 'utf8')).toBe(calls)
    await page.screenshot({ path: info.outputPath('desktop-stale-review.png') })
    const reselect = two.getByRole('button', { name: '重新选行' })
    await expect(panel).not.toHaveAttribute('data-overlay', 'true')
    await reselect.focus()
    await page.setViewportSize({ width: 390, height: 800 })
    await expect(panel).toHaveAttribute('data-overlay', 'true')
    await expect(reselect).toBeFocused()
    await page.keyboard.press('Enter')
    await two.getByRole('button', { name: '当前文件第 2 行' }).press('Enter')
    await expect(two.getByLabel('修订意见')).toHaveValue('review-two-fixture')
    await page.screenshot({ path: info.outputPath('narrow-reselect.png') })
    await two.getByRole('button', { name: '保存新选区' }).press('Enter')
    await expect(two.locator('[data-review-status]')).toHaveAttribute('data-review-status', 'ready')
    await two.getByRole('button', { name: '处理此条' }).press('Enter')
    await expect(page.locator('[data-active-review]')).toContainText('review-two-fixture')
    await expect(page.locator('[data-exec-input]')).toBeFocused()
    await page.locator('[data-exec-input]').press('Enter')
    await expect(approve).toBeVisible({ timeout: 45_000 })
    await approve.press('Enter')
    await expect(page.locator('[data-transcript]')).toContainText('REVIEW-TWO-DONE', { timeout: 45_000 })
    await expect(latest).toBeVisible()
    await latest.press('Enter')
    await expect(two.locator('[data-review-status]')).toHaveAttribute('data-review-status', expected)
    await expect(one.locator('[data-review-status]')).toHaveAttribute('data-review-status', expected)
    expect(readFileSync(file, 'utf8')).toBe('First revised\nSecond revised\n')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.setViewportSize({ width: 1440, height: 900 })
    await panel.getByRole('button', { name: '最大化' }).click()
    if (supported) {
      await expect(panel.getByRole('button', { name: '查看修订差异' })).toHaveCount(2, { timeout: 30_000 })
      await two.getByRole('button', { name: '查看修订差异' }).press('Enter')
      await expect(panel.locator('.patch-view')).toContainText('Second revised')
    }
    await page.screenshot({ path: info.outputPath('desktop-review-receipts.png') })
  } finally { await env.close() }
})
