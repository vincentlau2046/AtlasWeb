// Installed AtlasWeb + AtlasCode and a deterministic model. Approval and
// denial both produce a final reply, so verify the actual file separately.
import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'

installReclaimBarrier('workbench-core')

for (const approve of [true, false]) {
  test(approve ? '工作台 · 审批到文件交付、抽屉和焦点恢复' : '工作台 · 窄屏拒绝不写文件', async ({ page }, testInfo) => {
    const codeTgz = requireAtlascodeTgz()
    test.skip(!codeTgz, '需要 ATLASCODE_TGZ')
    test.setTimeout(180_000)
    const env = await startW0138Env({
      webTgz: requireCandidateTgz(), codeTgz: codeTgz!, trustSeed: true,
      markerPath: testInfo.outputPath('marker'),
    })
    let releasePreview: (() => void) | undefined
    try {
      let previewRequests = 0
      if (approve) {
        const firstPreview = new Promise<void>(resolve => { releasePreview = resolve })
        await page.route('**/execution/approval-preview?*', async route => {
          previewRequests++
          if (previewRequests === 1) {
            await firstPreview
            return route.fulfill({ status: 503 })
          }
          return route.continue()
        })
      }
      execFileSync('git', ['init', '-q'], { cwd: env.workspaceDir })
      const result = join(env.workspaceDir, 'hello-w47.txt')
      const longName = 'test-' + '文'.repeat(64) + '.md'
      writeFileSync(join(env.workspaceDir, longName), 'fixture')
      await page.setViewportSize({ width: approve ? 1280 : 360, height: 800 })
      await page.goto(env.redeemUrl)
      await page.getByRole('textbox', { name: '首条消息' }).fill('w47-write-preview 请创建 hello-w47.txt')
      await page.getByRole('button', { name: '发送', exact: true }).click()
      const jump = page.locator('[data-pending-jump]')
      await expect(jump).toBeVisible({ timeout: 60_000 })
      await jump.press('Enter')
      const approval = page.locator('[data-exec-approval]')
      await expect(approval).toBeFocused()
      if (approve) {
        await expect(approval.getByRole('status')).toContainText('正在核对操作详情')
        await expect(approval.getByRole('button', { name: '仅允许本次' })).toBeDisabled()
        await expect(approval.getByRole('button', { name: '拒绝' })).toBeEnabled()
        await expect(approval.getByText('已禁用批准', { exact: false })).toHaveCount(0)
        expect(existsSync(result)).toBe(false)
        await approval.screenshot({ path: testInfo.outputPath('approval-preview-loading.png') })
        releasePreview?.()
        await expect(approval.getByRole('status')).toContainText('暂时无法读取操作详情')
        await expect(approval.getByRole('button', { name: '仅允许本次' })).toBeDisabled()
        await expect(approval.getByRole('button', { name: '拒绝' })).toBeEnabled()
        await approval.screenshot({ path: testInfo.outputPath('approval-preview-retry.png') })
        await approval.getByRole('button', { name: '重新加载操作详情' }).press('Enter')
        await expect(approval).toBeFocused()
        await expect(approval.getByRole('button', { name: '仅允许本次' })).toBeEnabled()
        expect(previewRequests).toBe(2)
      }
      await page.locator('[data-file-diff] summary').press('Enter')
      await expect(page.locator('[data-file-diff] pre')).toContainText('+wui1-liveness')
      expect(existsSync(result)).toBe(false)
      await page.locator(approve ? '[data-exec-approve]' : '[data-exec-deny]').press('Enter')
      await expect(page.locator('[data-exec-settled]')).toContainText(approve ? '已允许执行' : '已拒绝')
      await expect(page.locator('[data-transcript]')).toContainText('W47-WRITE-DONE', { timeout: 60_000 })
      expect(existsSync(result)).toBe(approve)
      if (approve) expect(readFileSync(result, 'utf8')).toBe('wui1-liveness')

      await expect(page.locator('[data-exec-running]')).toHaveCount(0, { timeout: 45_000 })
      const input = page.locator('[data-exec-input]')
      await input.fill('草稿保留')
      await expect(page.locator('[data-exec-submit]')).toBeEnabled()
      await input.press('Shift+Tab')
      await page.keyboard.press('Tab')
      const composerOrder = ['[data-exec-input]', '[data-exec-attach]', '[aria-label="本轮权限"]']
      if (await page.locator('[data-input-model]').isEnabled()) composerOrder.push('[data-input-model]')
      composerOrder.push('[data-exec-submit]')
      for (const selector of composerOrder) {
        await expect(page.locator(selector)).toBeFocused()
        const focusRing = selector === '[data-exec-input]'
          ? page.locator('.webcode-exec-composer-input:has([data-exec-input]:focus-visible)')
          : page.locator(selector)
        await expect(focusRing).toHaveCSS('outline-style', 'solid')
        await expect(focusRing).toHaveCSS('outline-width', '2px')
        if (selector !== '[data-exec-submit]') await page.keyboard.press('Tab')
      }
      const latest = page.locator('[data-latest-delivery]')
      await expect(page.locator('[data-turn-decisions]')).toContainText(approve ? '已允许执行' : '已拒绝')
      await latest.press('Enter')
      const panel = page.locator('[data-deliverables]')
      await expect(panel).toBeVisible()
      await expect(panel.locator('[data-details-close]')).toBeFocused()
      await expect(panel.locator('.delivery-turn')).toContainText(approve ? 'hello-w47.txt' : '本轮未检测到')
      if (approve) {
        await panel.locator('[data-delivery-kind="added"] > summary').click()
        const openPreview = panel.getByRole('button', { name: '查看当前文件' })
        await openPreview.press('Enter')
        await expect(page.getByRole('dialog', { name: '文件预览' })).toContainText('wui1-liveness')
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name: '文件预览' })).toHaveCount(0)
        await expect(panel).toBeVisible()
        await expect(openPreview).toBeFocused()
      }
      await panel.locator('[data-panel-tab="tasks"]').click()
      await panel.locator('[data-project-new]').click()
      await panel.locator('[data-form-field="subject"]').fill('未提交的任务')
      await panel.locator('[data-panel-tab="workspace"]').click()
      await expect(panel.getByText(longName)).toBeVisible()
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      for (const [width, center, modal] of [[1440, 720, false], [1280, 560, false], [1120, 480, false],
        [1024, 724, true], [390, 390, true], [360, 360, true]] as const) {
        await page.setViewportSize({ width, height: 800 })
        await expect.poll(() => panel.evaluate(el => el.matches(':modal'))).toBe(modal)
        await expect(page.locator('.atlas-thread')).toHaveCSS('width', center + 'px')
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      }
      await panel.locator('[data-panel-tab="tasks"]').click()
      await expect(panel.locator('[data-form-field="subject"]')).toHaveValue('未提交的任务')
      await page.keyboard.press('Escape')
      await expect(latest).toBeFocused()
      await expect(input).toHaveValue('草稿保留')
      if (approve) {
        const reply = page.locator('[data-role="assistant"]').filter({ hasText: 'W47-WRITE-DONE' })
        await reply.getByText('W47-WRITE-DONE', { exact: true }).evaluate(element => {
          const text = element.firstChild!
          const range = document.createRange()
          range.setStart(text, 4)
          range.setEnd(text, 9)
          const selection = window.getSelection()!
          selection.removeAllRanges()
          selection.addRange(range)
        })
        await reply.getByRole('button', { name: '引用到输入草稿' }).click()
        await expect(input).toBeFocused()
        await expect(input).toHaveValue('草稿保留\n\n引用 Atlas 回复\n\n> WRITE')
        await latest.press('Enter')
        await panel.locator('[data-delivery-kind="added"] > summary').press('Enter')
        await panel.getByRole('button', { name: '选行评审' }).press('Enter')
        const line = panel.getByRole('button', { name: '修改后第 1 行' })
        await line.press('Enter')
        await expect(line).toHaveAttribute('aria-pressed', 'true')
        await panel.getByLabel('修订意见').fill('请补上换行。')
        await page.screenshot({ path: testInfo.outputPath('line-review-narrow.png') })
        await page.emulateMedia({ colorScheme: 'dark' })
        await expect(page.locator('body[data-ds-dark-theme]')).toHaveCount(1)
        await page.screenshot({ path: testInfo.outputPath('line-review-dark-narrow.png') })
        await page.emulateMedia({ colorScheme: 'light' })
        await page.setViewportSize({ width: 1440, height: 900 })
        await panel.getByRole('button', { name: '最大化' }).click()
        await expect.poll(() => panel.locator('.patch-review-note').evaluate(el => getComputedStyle(el).gridColumnStart)).toBe('2')
        await expect(panel.getByLabel('修订意见')).toHaveValue('请补上换行。')
        await page.screenshot({ path: testInfo.outputPath('line-review-desktop.png') })
        await panel.getByRole('button', { name: '加入输入草稿' }).press('Enter')
        await expect(panel).not.toBeVisible()
        await expect(input).toBeFocused()
        await expect(input).toHaveValue(/草稿保留[\s\S]*> WRITE[\s\S]*hello-w47\.txt · 修改后 · 第 1 行[\s\S]*> wui1-liveness[\s\S]*请补上换行。/)
        await expect(input).toHaveAttribute('rows', '6')
        await expect.poll(() => input.evaluate((el: HTMLTextAreaElement) => el.selectionStart === el.value.length)).toBe(true)
        await expect(page.locator('[data-transcript]').getByText('W47-WRITE-DONE', { exact: true })).toHaveCount(1)
        expect(readFileSync(result, 'utf8')).toBe('wui1-liveness')
        await page.screenshot({ path: testInfo.outputPath('revision-draft-desktop.png') })
        await page.setViewportSize({ width: 360, height: 800 })
        // Hide the follow-up capture. The previous write remains in history
        // and must not be presented as the follow-up's result.
        await page.route('**/execution/delivery?*', async route => {
          const response = await route.fetch()
          const body = await response.json()
          await route.fulfill({
            response,
            json: { ...body, turns: body.turns?.slice(1) },
          })
        })
        await input.fill((await input.inputValue()) + '\n\nw47-write-preview 请核对 hello-w47.txt')
        await input.press('Enter')
        await expect(page.locator('[data-transcript]').getByText('W47-WRITE-DONE', { exact: true })).toHaveCount(2, { timeout: 60_000 })
        await expect(page.locator('[data-transcript]').getByText('修订意见：请补上换行。')).toBeVisible()
        await expect(latest).toBeVisible({ timeout: 60_000 })
        expect(readFileSync(result, 'utf8')).toBe('wui1-liveness')
        await latest.press('Enter')
        await expect(panel.getByText('未找到可归属到本轮的差异记录。')).toBeVisible()
        await expect(panel.locator('.delivery-turn')).toHaveCount(0)
        await panel.getByRole('combobox', { name: '选择轮次' }).selectOption({ index: 1 })
        await expect(panel.locator('.delivery-turn')).toContainText('hello-w47.txt')
        await page.keyboard.press('Escape')
      }
      await page.locator('[data-sessions-toggle]').press('Enter')
      await expect(page.locator('[data-sidebar-column] :focus')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-sessions-toggle]')).toBeFocused()
      await page.locator('[data-sessions-toggle]').click()
      await page.locator('[data-new-task]').click()
      await expect(page.locator('[data-sessions-toggle]')).toBeVisible()
      await expect(page.locator('[data-new-session-input]')).toBeVisible()
      expect(readFileSync(env.mockCountFile, 'utf8').trim().split('\n')).toHaveLength(approve ? 3 : 2)
    } finally {
      releasePreview?.()
      await env.close()
    }
  })
}
