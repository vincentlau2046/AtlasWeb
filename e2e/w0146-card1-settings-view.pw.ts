/**
 * W45 卡 1 T4 验收腿：settings view 消费三域活体（工单 v1.0 §1 T4——
 * docs/2026-12-26-w0146-card1-settings-view-ticket.md）。
 *
 * 五腿对表（CS-01/04/05/06/07 裁剪）：
 * - W45-CS-1（CS-01/S1 变体）：user+project 双层 providers → view.origin
 *   分列直证（data-cs1-provider-origin）+ 无串读（各保己源）。
 * - W45-CS-2（CS-04）：分类器失败腿——small 角色指 garbage 端点 → auto 模式
 *   Bash 工具 → unparseable → 自动审批分类器诊断块显文 n=a+b+c 口径 + 硬拒绝
 *   零新发射（B-form 守恒直证）+ 正文零泄露（CS-04）。
 * - W45-CS-3（CS-05）：auto_diagnostic 零噪音钉（unverified 常态零显文）+
 *   脱敏断言扩全域（provider-read + permission-mode 响应 + UI HTML 零凭证）。
 * - W45-CS-4（CS-06）：旧引擎（0.1.170）全缺席零解析失败——provider 面基座
 *   照旧 + 零 view 块 + 零诊断行（ATLASCODE_170_TGZ 条件臂——DEG-a 先例形）。
 * - W45-CS-5（CS-07）：corrupt user settings → settings_file_errors 明文显文
 *   + 面板不崩（禁伪空表——基座表单仍在）。
 */
import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import net from 'node:net'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, writeSeedSettings, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0146-card1-settings-view')

const codeTgz = requireAtlascodeTgz()
const oldCodeTgz = process.env.ATLASCODE_170_TGZ && process.env.ATLASCODE_170_TGZ.startsWith('/') ? process.env.ATLASCODE_170_TGZ : null
const SKIP_REASON = 'ATLASCODE_TGZ not set — card1 legs run as placeholder pass; set ATLASCODE_TGZ to exercise for real'

let app: InstalledApp | undefined
let envView: (W0138Handle & { installRoot: string }) | undefined
let envRedact: (W0138Handle & { installRoot: string }) | undefined
let envGarbage: (W0138Handle & { installRoot: string }) | undefined
let envOld: (W0138Handle & { installRoot: string }) | undefined
let envCorrupt: (W0138Handle & { installRoot: string }) | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0146-card1: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  envView = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0146-view'), trustSeed: true })
  envRedact = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0146-redact'), trustSeed: true })
  envGarbage = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0146-garbage'), trustSeed: true })
  envCorrupt = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0146-corrupt'), trustSeed: true })
  if (oldCodeTgz) {
    envOld = await startW0138Env({ webTgz, codeTgz: oldCodeTgz, markerPath: join(app.installDir, 'marker-w0146-old'), trustSeed: true })
  }
})

test.afterAll(async () => {
  await envView?.close()
  await envRedact?.close()
  await envGarbage?.close()
  await envOld?.close()
  await envCorrupt?.close()
  cleanupInstalled(app)
})

function cli(env: W0138Handle & { installRoot: string }, args: string[]): { stdout: string; stderr: string; code: number } {
  const atlasBin = join(env.installRoot, 'install', 'node_modules', '.bin', 'atlas')
  const r = spawnSync(atlasBin, args, {
    cwd: env.workspaceDir,
    env: { ...process.env, HOME: env.homeDir, ATLAS_CONFIG_DIR: env.configDir },
    encoding: 'utf8',
    timeout: 30_000,
  })
  return { stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim(), code: r.status ?? -1 }
}

async function openPanel(page: import('@playwright/test').Page, env: W0138Handle & { installRoot: string }): Promise<void> {
  await page.goto(env.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('hello')
  await page.getByRole('button', { name: '发送' }).click()
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()
  await page.locator('.web-code-deliverables-title').click()
  await page.locator('[data-panel-tab="tasks"]').click()
  await expect(page.locator('[data-project-tasks]'), '项目节在场').toBeVisible({ timeout: 60_000 })
  await page.locator('[data-details-close]').click()
}

async function openProviderSettings(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: '设置' }).click()
  await page.getByRole('button', { name: '模型与供应商' }).click()
  await expect(page.getByRole('region', { name: '模型与供应商' })).toBeVisible({ timeout: 30_000 })
}

test('W45-CS-1：user+project 双层 providers → view.origin 分列直证 + 无串读（CS-01）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envView!
  // project 层补第二 provider（引擎 settings 分层合并——view.origin 分列源）。
  const mockBase = JSON.parse(readFileSync(join(env.configDir, 'settings.json'), 'utf8')) as { providers: Record<string, { baseURL: string }> }
  const projectDir = join(env.workspaceDir, '.atlas')
  mkdirSync(projectDir, { recursive: true })
  writeFileSync(join(projectDir, 'settings.json'), JSON.stringify({
    providers: { 'proj-p': { baseURL: mockBase.providers.inferfabric.baseURL, apiKey: 'proj-placeholder-not-real', api: 'openai-completions', models: [{ id: 'pp1' }] } },
  }), 'utf8')

  await openPanel(page, env)
  await openProviderSettings(page)
  const view = page.locator('[data-cs1-view="ok"]')
  await expect(view, 'view 块呈现（宿主投影回读）').toBeVisible({ timeout: 30_000 })
  await expect(view.locator('[data-cs1-provider-origin="user"]'), 'user 层 origin 分列').toContainText('inferfabric')
  await expect(view.locator('[data-cs1-provider-origin="project"]'), 'project 层 origin 分列').toContainText('proj-p')
  // 无串读：各 provider origin 恒己源（user 行零 project 字样、反向亦然）。
  const userRow = await view.locator('[data-cs1-provider-origin="user"]').innerText()
  const projectRow = await view.locator('[data-cs1-provider-origin="project"]').innerText()
  expect(userRow).toContain('inferfabric')
  expect(userRow).not.toContain('proj-p')
  expect(projectRow).toContain('proj-p')
  expect(projectRow).not.toContain('inferfabric')
})

test('W45-CS-2：分类器失败腿 → Auto 诊断块 n=a+b+c 显文 + 硬拒绝零新发射（B-form 守恒）+ 正文零泄露（CS-04）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envGarbage!
  // garbage 端点（恒 200 非 JSON——classifier unparseable 注入源）。
  const garbageMarker = 'CS2B-GARBAGE-MARKER-' + Math.random().toString(36).slice(2, 10)
  const server = net.createServer(sock => {
    sock.on('data', () => { sock.on('error', () => {}); sock.end(`HTTP/1.1 200 OK\r\ncontent-type: application/json\r\n\r\n${garbageMarker}`) })
    sock.on('error', () => {})
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const gport = (server.address() as { port: number }).port
  try {
    // settings 重写：small → garbage（classifier 注入）；fast/premium → mock
    //（main 回合照常 mock——defaultRole 改 fast 避主模型被指 garbage）。
    const mockBase = JSON.parse(readFileSync(join(env.configDir, 'settings.json'), 'utf8')) as { providers: Record<string, { baseURL: string }> }
    const mockURL = mockBase.providers.inferfabric.baseURL
    writeFileSync(join(env.configDir, 'settings.json'), JSON.stringify({
      defaultRole: 'fast',
      providers: {
        inferfabric: { baseURL: mockURL, apiKey: 'e2e-test-placeholder-not-a-real-key', api: 'openai-completions', models: [{ id: 'MockModel-1', supportsAutoMode: true }] },
        'garbage-p': { baseURL: `http://127.0.0.1:${gport}/v1`, apiKey: 'garbage-placeholder', api: 'openai-completions', models: [{ id: 'g1' }] },
      },
      modelRoles: {
        small: { provider: 'garbage-p', models: [{ model: 'garbage-p/g1' }] },
        fast: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
        premium: { provider: 'inferfabric', models: [{ model: 'inferfabric/MockModel-1' }] },
      },
    }), 'utf8')

    await openPanel(page, env)
    // auto 模式可选（small 池非空——端点健康非门，T06 实勘形）。
    const mode = page.getByLabel('本轮权限')
    await expect(mode).toBeVisible({ timeout: 30_000 })
    await mode.selectOption('auto')
    // 显式 Bash 形（mock 规则 5）→ auto 分类器裁决 → garbage → unparseable。
    await page.getByRole('textbox', { name: '发送消息' }).fill('请用 Bash 工具创建标记文件 marker-cs2b')
    await page.getByRole('button', { name: '发送' }).click()

    // 硬拒绝守恒前置读（turn 前基线）。
    const baseline = await page.request.get(env.baseUrl + '/execution/approval-denials?' + new URLSearchParams({ workspaceId: 'main' }))
    const baselineEntries = ((await baseline.json()) as { entries?: unknown[] }).entries ?? []

    // 自动审批分类器诊断块：开启拉取 → 回合 result 落账 → n=a+b+c 口径显文。
    await page.locator('.session-tools > summary').click()
    const block = page.locator('[data-cs2b-auto-failure-block]')
    await expect(block, '自动审批分类器诊断块在屏（离硬拒绝块分立）').toBeVisible({ timeout: 30_000 })
    await block.locator('summary').click()
    // garbage 200 非 JSON → 引擎 ModelPoolExhausted 形 = service_error（引擎侧
    // 直探定谳 2026-12-27：probe-cs2b——permission_denials[{auto_failure_kind:
    // 'service_error'}] 在件 + APPROVAL_DENIED 零发射）。读面先证落账（result
    // 事件——回合终态权威）→ 块开合重拉（details 开态单次拉取语义同族）。
    const sid = () => new URL(page.url()).searchParams.get('session') ?? ''
    try {
      await expect.poll(async () => {
        const d = await page.request.get(env.baseUrl + '/execution/auto-failure-diagnostics?' + new URLSearchParams({ workspaceId: 'main', sessionId: sid() }))
        return ((await d.json()) as { entries?: unknown[] }).entries?.length ?? 0
      }, { timeout: 120_000, message: 'auto-failure 落账（result 读面——sessionId 域键）' }).toBeGreaterThanOrEqual(1)
    } catch (e) {
      const d = await page.request.get(env.baseUrl + '/execution/auto-failure-diagnostics?' + new URLSearchParams({ workspaceId: 'main', sessionId: sid() }))
      process.stderr.write('DIAG-FACE: ' + (await d.text()).slice(0, 500) + '\n')
      const m = await page.request.get(env.baseUrl + '/execution/permission-mode?' + new URLSearchParams({ workspaceId: 'main', sessionId: sid() }))
      process.stderr.write('PERM-MODE: ' + (await m.text()).slice(0, 500) + '\n')
      process.stderr.write('PAGE-TEXT: ' + (await page.locator('body').innerText()).slice(-700).replace(/\n/g, ' | ') + '\n')
      throw e
    }
    await block.locator('summary').click()
    await block.locator('summary').click()
    await expect(block.locator('[data-cs2b-auto-failure-entry]').first(), 'service_error 聚合显文（n=a+b+c 口径）')
      .toContainText('service_error×1', { timeout: 30_000 })
    await expect(block.locator('[data-cs2b-auto-failure-entry]').first()).toContainText('自动审批分类器异常 1 次')

    // B-form 守恒直证：硬拒绝面零新发射（classifier 失败不入 approval_denied）。
    const after = await page.request.get(env.baseUrl + '/execution/approval-denials?' + new URLSearchParams({ workspaceId: 'main' }))
    const afterEntries = ((await after.json()) as { entries?: unknown[] }).entries ?? []
    expect(afterEntries.length, '硬拒绝零新发射（mapDenyEvent→null 守恒）').toBe(baselineEntries.length)

    // 正文零泄露（CS-04）：garbage 体不复现于 UI 与读面。
    const pageText = await page.locator('body').innerText()
    expect(pageText, 'garbage 正文零泄露（UI 面）').not.toContain(garbageMarker)
    const diag = await page.request.get(env.baseUrl + '/execution/auto-failure-diagnostics?' + new URLSearchParams({ workspaceId: 'main' }))
    expect(await diag.text(), 'garbage 正文零泄露（读面）').not.toContain(garbageMarker)
  } finally { server.close() }
})

test('W45-CS-3：auto_diagnostic 零噪音钉 + 脱敏断言扩全域（CS-05）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envRedact!
  await openPanel(page, env)
  // 零噪音钉：unverified 常态 → 诊断行零显文。
  await expect(page.locator('[data-cs2a-auto-diag]'), 'unverified 常态零显文').toHaveCount(0)
  // 脱敏扩全域：provider-read + permission-mode 响应 + UI HTML 零凭证。
  const read = await page.request.post(env.baseUrl + '/execution/provider-read', { data: { workspaceId: 'main' } })
  expect(read.status()).toBe(200)
  const readBody = await read.text()
  expect(readBody, 'provider-read 零凭证值').not.toContain('e2e-test-placeholder-not-a-real-key')
  const mode = await page.request.get(env.baseUrl + '/execution/permission-mode?' + new URLSearchParams({ workspaceId: 'main' }))
  const modeBody = await mode.text()
  expect(modeBody, 'permission-mode 零凭证值').not.toContain('e2e-test-placeholder-not-a-real-key')
  await openProviderSettings(page)
  const html = await page.locator('body').innerHTML()
  expect(html, 'UI HTML 零凭证值（hasKey 布尔面非值）').not.toContain('e2e-test-placeholder-not-a-real-key')
})

test('W45-CS-4：旧引擎（0.1.170）全缺席零解析失败——基座照旧 + 零 view 块（CS-06）', async ({ page }) => {
  test.skip(!codeTgz || !oldCodeTgz, 'ATLASCODE_170_TGZ not set — CS-06 leg runs as placeholder pass (DEG-a 先例形)')
  test.setTimeout(300_000)
  const env = envOld!
  await openPanel(page, env)
  await openProviderSettings(page)
  // 基座照旧（providers/roles 面活体——0.1.152+ 形）。
  await expect(page.getByRole('region', { name: '模型与供应商' }).locator('fieldset').first()).toBeVisible()
  // 零 view 块 + 零诊断行（旧引擎 additive 全缺席——宿主零解析失败）。
  await expect(page.locator('[data-cs1-view]')).toHaveCount(0)
  await expect(page.locator('[data-cs2a-auto-diag]')).toHaveCount(0)
  await page.locator('[data-settings-close]').click()
  await page.locator('.session-tools > summary').click()
  await expect(page.locator('[data-cs2b-auto-failure-block]'), 'CS2b 块在屏但零条目（读面空态）').toBeVisible()
})

test('W45-CS-5：corrupt user settings → settings_file_errors 明文显文 + 面板不崩（CS-07）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envCorrupt!
  await page.goto(env.redeemUrl)
  // corrupt 注入（start 后——settings 读面懒解析容忍形）。
  writeFileSync(join(env.configDir, 'settings.json'), '{corrupt', 'utf8')
  await openProviderSettings(page)
  const view = page.locator('[data-cs1-view="ok"]')
  await expect(view, 'corrupt 错误面明文显文').toContainText('配置文件读取异常：user: corrupt', { timeout: 30_000 })
  // 面板不崩（禁伪空表——刷新面 + 基座区块仍在屏）。
  await expect(page.getByRole('button', { name: '刷新配置' })).toBeEnabled()
  await expect(page.getByRole('region', { name: '模型与供应商' })).toBeVisible()
})
