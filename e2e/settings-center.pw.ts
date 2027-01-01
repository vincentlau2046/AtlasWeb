import { expect, test } from '@playwright/test'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'

installReclaimBarrier('settings-center')

test('窄屏设置、历史返回、审批定位和草稿恢复', async ({ page }, info) => {
  test.setTimeout(180000)
  const codeTgz = requireAtlascodeTgz()
  test.skip(!codeTgz)
  const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
    trustSeed: true, markerPath: info.outputPath('marker') })
  try {
    await page.setViewportSize({ width: 500, height: 760 })
    await page.goto(env.redeemUrl)
    await page.locator('[data-new-session-input]').fill('ask-proof penguin 请选择交付方案')
    await page.locator('[data-new-session-submit]').click()
    await expect(page.locator('[data-ask-card]')).toBeVisible({ timeout: 60000 })
    await page.locator('[data-exec-input]').fill('确认方案 penguin-confirm\n交付文件：penguin-dash/index.html、penguin-dash/README.md')
    await page.locator('[data-sessions-toggle]').click()
    await page.locator('[data-settings-toggle]').click()
    await expect(page.locator('[data-settings-title]')).toBeFocused()
    await expect(page.locator('[data-ask-card]')).toBeHidden()
    await page.locator('[data-settings-category=appearance]').click()
    await page.locator('[data-settings-option=dark]').click()
    await expect(page.locator('[data-settings-option=dark]')).toHaveAttribute('aria-pressed', 'true')
    await page.goBack()
    await expect(page.locator('[data-settings-category=appearance]')).toBeVisible()
    await page.locator('[data-settings-pending]').click()
    await expect(page.locator('[data-ask-card]')).toBeFocused()
    await expect(page.locator('[data-exec-input]')).toHaveValue(/penguin-confirm/)
    await page.locator('[data-ask-option="甲方案"] input').check()
    await page.locator('[data-ask-submit]').click()
    await expect(page.locator('[data-ask-feedback]')).toContainText(/回答已提交|引擎已接收回答/)
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-approval]')).toBeVisible({ timeout: 60000 })
    await page.locator('[data-sessions-toggle]').click()
    await page.locator('[data-settings-toggle]').click()
    await page.locator('[data-settings-pending]').click()
    await expect(page.locator('[data-exec-approval]')).toBeFocused()
    await expect(page.locator('[data-exec-approve]')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(500)
  } finally { await env.close() }
})

test('供应商规范化脏态、冲突恢复、保存回读与按需探测', async ({ page }, info) => {
  test.setTimeout(180000)
  const codeTgz = requireAtlascodeTgz()
  test.skip(!codeTgz)
  const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
    trustSeed: true, markerPath: info.outputPath('marker') })
  let revision = 'r1'
  let baseUrl = 'https://example.invalid'
  let updates = 0
  let probes = 0
  let reads = 0
  try {
    await page.route('**/execution/provider-read', route => {
      reads++
      return route.fulfill({ json: { status: 'ok', revision, editable: true, roles: [], providers: [
        { id: 'sample', baseUrl, protocol: 'openai-completions', models: ['model-a'], hasKey: true },
      ] } })
    })
    await page.route('**/execution/provider-update', async route => {
      updates++
      const { input } = route.request().postDataJSON()
      if (input.revision !== revision) return route.fulfill({ json: { status: 'conflict' } })
      baseUrl = input.provider.baseUrl
      revision = 'r3'
      return route.fulfill({ json: { status: 'ok' } })
    })
    await page.route(/\/execution\/(provider-test|mcp-probe)$/, route => {
      probes++
      return route.fulfill({ json: { status: 'connected', tools: [] } })
    })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(env.redeemUrl)
    await page.locator('[data-settings-toggle]').click()
    const category = (id: string) => page.locator('[data-settings-category=' + id + ']')
    for (let index = 0; index < 20; index++) {
      await category(index % 2 === 0 ? 'providers' : 'appearance').click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    await category('providers').click()
    const provider = page.locator('.web-code-provider-settings fieldset').first().getByRole('combobox')
    await expect(provider).toBeVisible()
    await provider.selectOption('sample')
    const url = page.getByLabel('服务地址')
    await url.fill('  ' + baseUrl + '  ')
    await expect(page.getByRole('button', { name: '保存修改' })).toBeDisabled()
    await url.fill('https://updated.example.invalid')
    await category('appearance').click()
    await page.getByRole('button', { name: '继续编辑' }).click()
    await expect(url).toHaveValue('https://updated.example.invalid')
    await page.goBack()
    await page.getByRole('button', { name: '继续编辑' }).click()
    await expect(url).toHaveValue('https://updated.example.invalid')
    revision = 'r2'
    await page.getByRole('button', { name: '保存修改' }).click()
    await expect(page.locator('.web-code-provider-settings').getByRole('status')).toContainText('其他进程修改')
    await page.getByRole('button', { name: '刷新配置' }).click()
    await expect(url).toHaveValue('https://updated.example.invalid')
    await category('appearance').click()
    await page.getByRole('button', { name: '保存并离开' }).click()
    await expect(page.locator('[data-settings-heading]')).toHaveText('外观')
    expect(updates).toBe(2)
    expect(baseUrl).toBe('https://updated.example.invalid')
    expect(reads).toBeGreaterThanOrEqual(3)
    expect(probes).toBe(0)
    await page.locator('[data-settings-close]').click()
    await expect(page.locator('[data-settings-toggle]')).toBeFocused()
  } finally { await env.close() }
})

test('切换工作区丢弃迟到的供应商读取结果', async ({ page }, info) => {
  test.setTimeout(90000)
  const codeTgz = requireAtlascodeTgz()
  test.skip(!codeTgz)
  const env = await startW0138Env({ webTgz: requireCandidateTgz(), codeTgz: codeTgz!,
    trustSeed: true, markerPath: info.outputPath('marker') })
  let finishFirst = () => {}
  let markFirstStarted = () => {}
  const firstStarted = new Promise<void>(resolve => { markFirstStarted = resolve })
  const resumeFirst = new Promise<void>(resolve => { finishFirst = resolve })
  try {
    await page.route('**/execution/workspaces', route => route.fulfill({ json: {
      workspaces: [{ workspaceId: 'project-a' }, { workspaceId: 'project-b' }],
    } }))
    await page.route('**/execution/provider-read', async route => {
      const { workspaceId } = route.request().postDataJSON()
      if (workspaceId === 'project-a') {
        markFirstStarted()
        await resumeFirst
      }
      await route.fulfill({ json: { status: 'ok', revision: workspaceId, editable: true, roles: [],
        providers: [{ id: workspaceId, baseUrl: null, protocol: 'openai-completions', models: [], hasKey: false }] } })
    })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(env.redeemUrl)
    await page.locator('[data-settings-toggle]').click()
    await page.locator('[data-settings-category=providers]').click()
    const workspace = page.locator('.settings-workspace-picker select')
    await workspace.selectOption('project-a')
    await firstStarted
    await workspace.selectOption('project-b')
    const provider = page.locator('.web-code-provider-settings select').first()
    await expect(provider.locator('option[value=project-b]')).toHaveCount(1)
    const replied = page.waitForResponse(response => response.url().endsWith('/execution/provider-read') &&
      response.request().postDataJSON().workspaceId === 'project-a')
    finishFirst()
    await replied
    await expect(workspace).toHaveValue('project-b')
    await expect(provider.locator('option[value=project-a]')).toHaveCount(0)
  } finally { finishFirst(); await env.close() }
})
