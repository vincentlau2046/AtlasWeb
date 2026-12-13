/**
 * W-START-1 T2①② 个人模式判别腿（PW；工单 v1.2 @2d4fc15 §T2，canon
 * 105@15 增量 = +2 腿 +1 文件）。
 *
 * ① bare 登录端到端：隔离 HOME 管道贯通（监督器 + 子，必改 5——
 *    launchInstalledBinPersonal HOME 覆写）→ 隔离 HOME 预置 ~/.atlas =
 *    真实 ~/.atlas 拷贝（v1.2 种子源钉死——合成凭据跑不了真回合；落腿
 *    沙箱非泄出面）→ bin 裸跑 --no-open → data 0700 + secret-file 0600 +
 *    cfg 自举（~/.atlas 拷贝入 <data>/cfg 0600，内容 ≡ 种子 = per-start
 *    刷新直证）+ encode 路径存在（personalPaths 同一派生函数，禁字面）+
 *    友好链接（/auth/redeem?token 形）+ 端口 ∈ [8940, 8949]（v1.2 钉）→
 *    兑换 → POST /execution/sessions 真回合（新建会话同步全回合）→ 转录
 *    落 cfg/projects/<enc> 直证（引擎落盘不变量——必改 1 面本体）→ 新回合
 *    UI 会话页可用（[data-exec-composer]；ATLAS_CONFIG_DIR/scope 失配则
 *    此腿 RED = 判别力本体）。
 * ② 持久属性：run-1 bare（--no-open）redeem 得 cookie → run-2 同 HOME
 *    bare（新 token）→ 带 run-1 cookie GET / = 200（工单 v1.1 钉死字面）
 *    + GET /sessions = 200 判别面（GET / 为 auth 前静态壳——httpHost.ts
 *    2a-bis，无 cookie 亦 200，恒真面不具判别力；裁定注记 progress.md）
 *    + 无 cookie /sessions = 401 负控（200 出自 cookie 非路由敞开）+
 *    secret-file run-1/run-2 恒等（O_EXCL 永不重写真持久面）。
 *
 * 判别力：对 0.1.20 锚件（无个人模式）双腿 RED（bin 早退/无友好行）；
 * 对本波候选件 GREEN。两腿一律 --no-open（防真浏览器弹出）。真实 ~/.atlas
 * 只入腿沙箱（mkdtemp root，finally 即焚），零回写零外传。
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import {
  cleanupInstalled,
  installTgz,
  launchInstalledBinPersonal,
  mkdtempSafe,
  requireCandidateTgz,
  type InstalledApp,
} from './fixtures/installedApp'
import { minimalProfileSettings } from './fixtures/engineProfile'
// 监督器同一派生函数（工单 §T2①「路径走监督器同一派生函数禁字面」）——
// fixture sanitizePath 桥同例：e2e → 产品 src 单向引用，零反向。
import { personalPaths } from '../packages/web-host/src/personalMode'

const PONG_PROMPT = 'Reply with exactly the single word PONG and nothing else.'

let installed: InstalledApp
test.beforeAll(() => { installed = installTgz(requireCandidateTgz()) })
test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** 隔离 HOME 预置：真实 ~/.atlas 两文件拷贝（缺席即腿红非静默）+ 环境剖面门控。 */
function seedAtlasHome(root: string): string {
  const home = join(root, 'home')
  const atlasSrc = join(process.env.HOME ?? homedir(), '.atlas')
  mkdirSync(join(home, '.atlas'), { recursive: true })
  for (const name of ['settings.json', '.credentials.json']) {
    const src = join(atlasSrc, name)
    if (!existsSync(src)) {
      throw new Error(`fatal: ~/.atlas/${name} missing — real engine config prerequisite (ticket v1.2 seed-source pin)`)
    }
    const dst = join(home, '.atlas', name)
    if (name === 'settings.json' && process.env.ATLASWEB_E2E_MINIMAL_PROFILE === '1') {
      // 环境剖面门控沿用 execution legs 判例：真凭据保真 + mcpServers 剥除
      // （引擎 0.1.143 × 真 mcpServers = 回合后悬挂形——engineProfile 判别实证）。
      writeFileSync(dst, minimalProfileSettings(readFileSync(src, 'utf8')), 'utf8')
    } else {
      writeFileSync(dst, readFileSync(src), name === '.credentials.json' ? { mode: 0o600 } : undefined)
    }
  }
  return home
}

test('personal launch link opens the workbench without a second navigation', async ({ page }) => {
  const home = mkdtempSafe('atlasweb-first-open-')
  try {
    const host = await launchInstalledBinPersonal(installed, { home })
    try {
      await page.goto(host.redeemUrl)
      const input = page.locator('[data-new-session-input]')
      await expect(input).toBeEditable()
      expect(new URL(page.url()).searchParams.has('token')).toBe(false)
      expect(new URL(page.url()).pathname).toBe('/')
      await page.reload()
      await expect(input).toBeEditable()
      expect((await page.request.get(host.redeemUrl)).status()).toBe(401)
      await page.setViewportSize({ width: 375, height: 720 })
      const toggle = page.locator('[data-sessions-toggle]')
      await expect(toggle).toBeVisible()
      const workspace = page.locator('[data-workspace-option="main"]')
      await expect(workspace).toBeVisible()
      const buttonBox = (await toggle.boundingBox())!
      expect((await workspace.boundingBox())!.x).toBeGreaterThan(buttonBox.x + buttonBox.width)
      await expect(input).toBeInViewport()
      const upload = page.waitForResponse(r => new URL(r.url()).pathname === '/api/upload')
      await page.locator('[data-exec-file-input]').setInputFiles({
        name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('test attachment'),
      })
      const { path } = await (await upload).json()
      expect(path).toBeTruthy()
      await expect(page.locator('[data-new-session-submit]')).toBeEnabled()
      const submissions: { text: string; attachments: string[] }[] = []
      await page.route('**/execution/sessions', async route => {
        const { text, attachments } = route.request().postDataJSON()
        submissions.push({ text, attachments })
        await route.fulfill({ status: 502, json: { message: 'engine unavailable' } })
      })
      await input.fill('第一行')
      await input.press('Shift+Enter')
      await input.pressSequentially('abc')
      await input.dispatchEvent('compositionstart')
      await input.press('Enter')
      await input.dispatchEvent('compositionend')
      await input.press('ArrowRight')
      await expect(input).toHaveValue('第一行\nabc')
      await input.press('Enter')
      await expect(page.locator('[data-new-session-error]')).toContainText('任务启动失败')
      await expect(input).toHaveValue('第一行\nabc')
      await expect(page.locator('[data-strip-error]')).toHaveCount(0)
      await expect(page.locator('[data-exec-chip="notes.txt"]')).toBeVisible()
      const expected = { text: '第一行\nabc', attachments: [path] }
      expect(submissions).toEqual([expected])
      await page.locator('[data-new-session-submit]').click()
      await expect.poll(() => submissions).toEqual([expected, expected])
    } finally {
      await host.close()
    }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('① bare personal mode: bootstrap + friendly link + real turn transcript', async ({ page }) => {
  test.setTimeout(120_000)
  const root = mkdtempSafe('wstart1-p1-')
  const home = seedAtlasHome(root)
  const host = await launchInstalledBinPersonal(installed, { home })
  try {
    // 友好链接面：token 形 + 端口域（v1.2 钉：8940 起顺延上界 +9）。
    const u = new URL(host.redeemUrl)
    expect(u.pathname, 'friendly link = redeem token form').toBe('/auth/redeem')
    expect((u.searchParams.get('token') ?? '').length, 'token nonempty').toBeGreaterThan(0)
    const port = Number(u.port)
    expect(port, 'URL port within personal range [8940, 8949]').toBeGreaterThanOrEqual(8940)
    expect(port).toBeLessThanOrEqual(8949)
    // 自举面：data 0700 / secret-file 0600 / cfg 拷贝 0600 内容 ≡ 真实种子。
    expect(statSync(host.dataDir).mode & 0o777, 'data dir 0700').toBe(0o700)
    const paths = personalPaths(host.dataDir)
    expect(statSync(paths.secretPath).mode & 0o777, 'secret-file 0600').toBe(0o600)
    for (const name of ['settings.json', '.credentials.json']) {
      const p = join(paths.cfgDir, name)
      expect(statSync(p).mode & 0o777, `cfg ${name} 0600 (per-start copy)`).toBe(0o600)
      expect(
        readFileSync(p).equals(readFileSync(join(home, '.atlas', name))),
        `cfg ${name} content ≡ seeded real ~/.atlas copy`,
      ).toBe(true)
    }
    expect(existsSync(paths.scopeDir), 'encoded project dir exists (same derivation fn, no literal)').toBe(true)
    // 兑换 → 真回合（新建会话 = 同步全回合，6-10s 真引擎）。
    await page.goto(host.redeemUrl)
    const res = await page.request.post(`${host.baseUrl}/execution/sessions`, {
      data: { workspaceId: 'main', text: PONG_PROMPT },
      timeout: 90_000,
    })
    expect(res.status(), 'new-session real turn → 200 {sessionId}').toBe(200)
    const body = await res.json() as { sessionId?: unknown }
    expect(typeof body.sessionId, 'sessionId string').toBe('string')
    const sessionId = body.sessionId as string
    // 转录落盘直证：引擎写 <ATLAS_CONFIG_DIR>/projects/<enc>（必改 1 本体）。
    const transcript = join(paths.scopeDir, `${sessionId}.jsonl`)
    let onDisk = false
    for (let i = 0; i < 20 && !onDisk; i++) {
      onDisk = existsSync(transcript)
      if (!onDisk) await page.waitForTimeout(250)
    }
    expect(onDisk, `turn transcript landed in supervisor-derived scope dir`).toBe(true)
    expect(statSync(transcript).size, 'transcript nonempty').toBeGreaterThan(0)
    // 新回合 UI 可用（scope 失配 = 会话找不到 = 此腿 RED 的判别本体）。
    await page.goto(`${host.baseUrl}/?session=${encodeURIComponent(sessionId)}`)
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
  } finally {
    await host.close()
    rmSync(root, { recursive: true, force: true })
  }
})

test('② persistence: run-1 cookie authenticates run-2 with new token', async () => {
  test.setTimeout(120_000)
  const root = mkdtempSafe('wstart1-p2-')
  const home = seedAtlasHome(root)
  try {
    const run1 = await launchInstalledBinPersonal(installed, { home })
    const redeem1 = await fetch(run1.redeemUrl)
    expect(redeem1.status, 'run-1 redeem 200 + set-cookie').toBe(200)
    const setCookies = redeem1.headers.getSetCookie()
    const cookiePair = (setCookies.find(c => c.startsWith('atlas_session=')) ?? '').split(';')[0]
    expect(cookiePair.startsWith('atlas_session='), 'session cookie present').toBe(true)
    expect(cookiePair.length, 'cookie value nonempty').toBeGreaterThan('atlas_session='.length)
    const secret1 = readFileSync(personalPaths(run1.dataDir).secretPath).toString()
    await run1.close()
    // run-2 同 HOME：新 token（每 launch 就绪新铸）+ secret-file 恒等（O_EXCL）。
    const run2 = await launchInstalledBinPersonal(installed, { home })
    try {
      expect(run2.token, 'run-2 mints a fresh launch token').not.toBe(run1.token)
      expect(
        readFileSync(personalPaths(run2.dataDir).secretPath).toString(),
        'secret-file never rewritten across restarts (O_EXCL)',
      ).toBe(secret1)
      // 工单 v1.1 钉死判别形字面：带 run-1 cookie GET / = 200。
      const rootRes = await fetch(`${run2.baseUrl}/`, { headers: { cookie: cookiePair } })
      expect(rootRes.status, 'run-1 cookie on run-2: GET / = 200').toBe(200)
      // 判别面（裁定：GET / = auth 前静态壳恒 200，判别力在 auth 后路由）。
      const sessRes = await fetch(`${run2.baseUrl}/sessions`, { headers: { cookie: cookiePair } })
      expect(sessRes.status, 'run-1 cookie authenticates run-2 /sessions').toBe(200)
      const anonRes = await fetch(`${run2.baseUrl}/sessions`)
      expect(anonRes.status, 'negative control: cookie-less /sessions = 401').toBe(401)
    } finally {
      await run2.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
