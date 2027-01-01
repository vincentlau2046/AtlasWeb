import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'

installReclaimBarrier('workbench-journey')

function turnCapabilities(env: Awaited<ReturnType<typeof startW0138Env>>) {
  try {
    const cli = join(env.installRoot, 'install', 'node_modules', '.bin', 'atlas')
    const data = JSON.parse(execFileSync(cli, ['turns', 'capabilities', '--json'], {
      cwd: env.workspaceDir, env: { ...process.env, HOME: env.homeDir, ATLAS_CONFIG_DIR: env.configDir },
      encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'],
    }))
    return { consumed: data?.v === 1 && data.ask_consumed === 1, record: data?.v === 1 && data.turn_record === 1 }
  } catch {
    return { consumed: false, record: false }
  }
}

for (const count of [2, 1, 0]) {
  test('提问、确认、逐文件审批、核实交付 ' + count + '/2', async ({ page }, info) => {
    test.setTimeout(180000)
    const codeTgz = requireAtlascodeTgz()
    test.skip(!codeTgz)
    const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
      trustSeed: true, markerPath: info.outputPath('marker') })
    try {
      const engineReceipts = turnCapabilities(env)
      const width = [390, 850, 1280][count]!
      await page.setViewportSize({ width, height: 800 })
      await page.goto(env.redeemUrl)
      await page.locator('[data-new-session-input],textarea').first().fill('ask-proof penguin 请选择交付方案')
      await page.locator('[data-new-session-submit]').click()
      const choice = page.locator('[data-ask-option="甲方案"] input')
      await expect(choice).toBeVisible({ timeout: 60000 })
      if (count === 1) {
        await expect.poll(() => new URL(page.url()).searchParams.get('workspace')).toBe('main')
        await page.reload()
      }
      await choice.check({ timeout: 30000 })
      await page.locator('[data-ask-submit]').press('Enter')
      await expect(page.locator('[data-ask-feedback]')).toContainText(engineReceipts.consumed ? '引擎已接收回答' : '回答已提交')
      await expect(page.locator('[data-transcript]')).toContainText('请确认', { timeout: 60000 })
      await expect(page.locator('[data-exec-approval]')).toHaveCount(0)
      await page.locator('[data-exec-input]').fill('确认方案 penguin-confirm\n交付文件：penguin-dash/index.html、penguin-dash/README.md')
      await page.locator('[data-exec-submit]').click()
      for (const [index, name] of ['index.html', 'README.md'].entries()) {
        const path = join(env.workspaceDir, 'penguin-dash', name)
        await expect(page.locator('[data-exec-approval]')).toContainText(name, { timeout: 45000 })
        expect(existsSync(path)).toBe(false)
        await page.locator(index < count ? '[data-exec-approve]' : '[data-exec-deny]').press('Enter')
      }
      const files = page.locator('[data-receipt-file]')
      await expect(files).toHaveCount(2, { timeout: 45000 })
      for (const index of [0, 1]) await expect(files.nth(index)).toContainText(index < count ? '可查看' : '未找到')
      await expect(files.getByRole('link')).toHaveCount(count)
      if (engineReceipts.record) {
        await page.locator('[data-latest-delivery]').click()
        await expect(page.locator('[data-engine-turn-receipt]')).toContainText('已完成')
        await page.locator('[data-details-close]').click()
        if (count === 0) {
          await page.reload()
          await page.locator('[data-latest-delivery]').click({ timeout: 30000 })
          await expect(page.locator('[data-engine-turn-receipt]')).toContainText('已完成')
          await page.locator('[data-details-close]').click()
          const session = new URL(page.url()).searchParams.get('session')
          expect(session).toBeTruthy()
          const calls = readFileSync(env.mockCountFile, 'utf8')
          const restarted = await env.restartHost()
          await page.goto(restarted.redeemUrl)
          await expect.poll(() => new URL(page.url()).searchParams.has('token')).toBe(false)
          const query = new URLSearchParams({ workspace: 'main', session: session! })
          await page.goto(restarted.baseUrl + '/?' + query)
          await page.locator('[data-latest-delivery]').click({ timeout: 30000 })
          await expect(page.locator('[data-engine-turn-receipt]')).toContainText('已完成')
          await expect(page.locator('[data-ask-card]')).toHaveCount(0)
          expect(readFileSync(env.mockCountFile, 'utf8')).toBe(calls)
          await page.locator('[data-details-close]').click()
        }
      }
      if (count) {
        const downloaded = page.waitForEvent('download')
        await files.first().getByRole('link').click()
        expect(readFileSync(await (await downloaded).path(), 'utf8')).toBe('<title>Penguin fixture</title>')
        await files.first().getByRole('button').click()
        await expect(page.locator('.workspace-preview')).toContainText('Penguin fixture')
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    } finally { await env.close() }
  })
}

test('提问中停止，失效旧请求，历史可读，手动继续', async ({ page }, info) => {
  const codeTgz = requireAtlascodeTgz()
  test.skip(!codeTgz)
  const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
    trustSeed: true, markerPath: info.outputPath('marker') })
  try {
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('ask-proof 请提问')
    await page.locator('[data-new-session-submit]').click()
    await expect(page.locator('[data-ask-submit]')).toBeVisible({ timeout: 60000 })
    await page.locator('[data-exec-cancel]').first().click()
    await expect(page.locator('[data-ask-card]')).toHaveCount(0, { timeout: 30000 })
    await expect(page.locator('[data-ask-feedback]')).toContainText(/中断|回合已停止/)
    await page.locator('[data-ask-feedback] button').click()
    await expect(page.locator('[data-exec-input]')).toHaveValue(/重新提出/)
    await expect(page.locator('[data-ask-card]')).toHaveCount(0)
  } finally { await env.close() }
})

test('两个标签页并发回答，成功响应丢失后按回执核实，不再提交', async ({ page, context }, info) => {
  const codeTgz = requireAtlascodeTgz()
  test.skip(!codeTgz)
  const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
    trustSeed: true, markerPath: info.outputPath('marker') })
  try {
    const engineReceipts = turnCapabilities(env)
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('ask-proof 请提问')
    await page.locator('[data-new-session-submit]').click()
    await expect(page.locator('[data-ask-submit]')).toBeVisible({ timeout: 60000 })
    const other = await context.newPage()
    await other.goto(page.url())
    const statuses: number[] = []
    await context.route('**/execution/asks/*/answers', async route => {
      const response = await route.fetch()
      statuses.push(response.status())
      if (response.ok()) await route.abort()
      else await route.fulfill({ response })
    })
    await Promise.all([page, other].map(tab => tab.locator('[data-ask-option="甲方案"] input').check()))
    await Promise.all([page, other].map(tab => tab.locator('[data-ask-submit]').click()))
    for (const tab of [page, other]) {
      await expect(tab.locator('[data-ask-feedback]')).toContainText(
        engineReceipts.consumed ? '引擎已接收回答' : '回答已提交')
      await expect(tab.locator('[data-ask-card]')).toHaveCount(0)
    }
    expect(statuses.sort()).toEqual([200, 409])
  } finally { await env.close() }
})
