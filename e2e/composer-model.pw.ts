import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { requireCandidateTgz } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'

installReclaimBarrier('composer-model')

test('模型在输入框右下角，排队续轮使用提交时的模型', async ({ page }, info) => {
  const code = requireAtlascodeTgz()
  test.skip(!code, '需要 AtlasCode 安装包')
  test.setTimeout(150_000)
  const env = await startW0138Env({
    webTgz: requireCandidateTgz(), codeTgz: code!,
    alternateModelId: 'MockModel-2', personal: true, trustSeed: true, markerPath: info.outputPath('marker'),
  })
  try {
    await page.setViewportSize({ width: 850, height: 800 })
    await page.goto(env.redeemUrl)
    const picker = page.locator('[data-input-model]')
    const firstInput = page.getByRole('textbox', { name: '首条消息' })
    const send = page.getByRole('button', { name: '发送', exact: true })
    const modelOne = 'inferfabric/MockModel-1'
    const modelTwo = 'inferfabric/MockModel-2'
    await expect(picker).toBeEnabled()
    await picker.selectOption(modelOne)
    await expect(picker).toHaveAccessibleName('模型')
    const [inputBox, pickerBox, sendBox] = await Promise.all([firstInput.boundingBox(), picker.boundingBox(), send.boundingBox()])
    expect(pickerBox!.y).toBeGreaterThanOrEqual(inputBox!.y + inputBox!.height)
    expect(sendBox!.x).toBeGreaterThanOrEqual(pickerBox!.x + pickerBox!.width)
    await firstInput.fill('w47-write-preview 请创建 hello-w47.txt')
    await send.click()
    const approval = page.locator('[data-exec-approve]')
    await expect(approval).toBeVisible({ timeout: 60_000 })
    await expect(picker).toHaveAccessibleName('下一轮模型')
    await expect(picker).toHaveValue(modelOne)
    await picker.selectOption(modelTwo)
    await page.getByRole('textbox', { name: '发送消息' }).fill('Reply with a single word SWITCHED')
    const queued = page.waitForResponse(response => new URL(response.url()).pathname === '/execution/turn.submit')
    await send.click()
    const accepted = await queued
    expect(accepted.status()).toBe(200)
    expect(accepted.request().postDataJSON().payload.model).toBe(modelTwo)

    // A later selection must not overwrite a queued request or the running turn.
    await picker.selectOption(modelOne)
    await approval.click()
    await expect(page.locator('[data-transcript]').getByText('SWITCHED', { exact: true })).toBeVisible({ timeout: 60_000 })
    const calls = readFileSync(env.mockCountFile, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    expect(calls.filter(call => ['w47_write', 'w47_final', 'text:SWITCHED'].includes(call.kind))
      .map(call => [call.kind, call.model])).toEqual([
      ['w47_write', 'MockModel-1'], ['w47_final', 'MockModel-1'], ['text:SWITCHED', 'MockModel-2'],
    ])
    await expect(picker).toHaveAccessibleName('模型')

    const malformed = accepted.request().postDataJSON()
    const rejection = await page.evaluate(async command => {
      command.id = crypto.randomUUID()
      command.payload.submitId = crypto.randomUUID()
      command.payload.model = '--not-a-model'
      const response = await fetch('/execution/turn.submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
      })
      return { status: response.status, code: (await response.json()).code }
    }, malformed)
    expect(rejection).toEqual({ status: 400, code: 'invalidModel' })
    await page.setViewportSize({ width: 360, height: 760 })
    await expect(picker).toBeInViewport()
    await expect(send).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  } finally {
    await env.close()
  }
})
