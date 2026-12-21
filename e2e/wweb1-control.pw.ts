/**
 * W-WEB-1 AW-T1 pw 腿（工单 docs/2026-12-06-wwb1-webui-ticket.md v1.1 §3，
 * 0.1.12 波）——host 控制面（control.json + mint 端点 + 深 link）真候选件形。
 *
 * L1 = control.json 0600 在位 + 形状逐字（port≡ready port / pid≡bin pid）；
 * L2 = 无 cookie 直连 POST mint（正确 controlToken）= 200 非 401（带位钉
 * 直证）→ redeem → cookie 面 /sessions 200；L3 = deep link ?token&session
 * 端到端开至该会话（URL token 剥除 + 单 workspace discovery 选择续聊面）；
 * L4 = /sessions 列表不含 control.json（建议 8 兜底一行）。
 *
 * 全部正断言走已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥
 * bun），禁源码宿主回退。本文件腿零回合提交（引擎零 spawn——只读 fixture
 * short-0001 面即判据），cfg 沙箱前置由 fixture 内建（缺席即腿红）。
 *
 * 报告卫生：controlToken/launch token 只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test } from '@playwright/test'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wweb1-control')

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** §2 契约钉 control.json 形（跨仓逐字）。 */
interface Stored {
  v: number
  port: number
  host: string
  controlToken: string
  pid: number
  startedAt: string
}

const readControl = (host: ExecutionHostHandle): Stored =>
  JSON.parse(readFileSync(join(host.scopeDir, '.atlasweb', 'control.json'), 'utf8')) as Stored

const mintWith = async (host: ExecutionHostHandle, controlToken: string): Promise<Response> =>
  fetch(`${host.baseUrl}/auth/launch-token`, {
    method: 'POST',
    headers: { 'x-atlasweb-control': controlToken },
  })

test('L1: control.json 0600 在位 + 形状逐字（§2 契约钉；port≡ready / pid≡bin）', async () => {
  const host = await launchInstalledBinExecution(installed)
  try {
    const mode = statSync(join(host.scopeDir, '.atlasweb', 'control.json')).mode & 0o777
    expect(mode, '0600（controlToken 落盘即凭据，世界可读 = 面失守）').toBe(0o600)
    const stored = readControl(host)
    expect(stored.v).toBe(0)
    expect(stored.port, 'port ≡ ready 线 port（消费方直连判据）')
      .toBe(Number(new URL(host.baseUrl).port))
    expect(stored.host).toBe('127.0.0.1')
    expect(stored.pid, 'pid ≡ bin 进程（探活/自证判据）').toBe(host.pid)
    expect(stored.controlToken, '32B base64url 形（43 字符）').toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Number.isNaN(Date.parse(stored.startedAt)), 'startedAt ISO 可解析').toBe(false)
  } finally {
    host.close()
  }
})

test('L2: 无 cookie 直连 POST mint（正确 controlToken）= 200（带位直证）→ redeem → cookie /sessions 200', async () => {
  const host = await launchInstalledBinExecution(installed)
  try {
    const stored = readControl(host)
    const mint = await mintWith(host, stored.controlToken)
    expect(mint.status, 'fence 后 auth 前——无 cookie 200（落 auth 后恒 401 = 复用链整链死）').toBe(200)
    const body = (await mint.json()) as { token?: unknown }
    expect(typeof body.token, '200 形 = {token}').toBe('string')
    const redeem = await fetch(`${host.baseUrl}/auth/redeem?token=${encodeURIComponent(body.token as string)}`)
    expect(redeem.status, 'mint 出的 token 走单次兑换面').toBe(200)
    const cookie = /atlas_session=[^;]+/.exec(redeem.headers.get('set-cookie') ?? '')?.[0]
    expect(cookie, 'cookie 种下面').toBeTruthy()
    const sessions = await fetch(`${host.baseUrl}/sessions`, { headers: { cookie: cookie! } })
    expect(sessions.status).toBe(200)
    const list = (await sessions.json()) as { sessions?: Array<{ sessionId: string }> }
    expect(list.sessions?.some(s => s.sessionId === 'short-0001'), 'fixture 会话在列').toBe(true)
  } finally {
    host.close()
  }
})

test('L3: deep link ?token&session 端到端开至该会话 + 单 workspace discovery 续聊面', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    const stored = readControl(host)
    const mint = await mintWith(host, stored.controlToken)
    expect(mint.status).toBe(200)
    const { token } = (await mint.json()) as { token: string }
    // AC /webui 深 link 契约形（§2 逐字）：?token=<t>&session=<sid>——client
    // takeLaunchToken 自动 redeem 后剥参（apps/atlasweb main.tsx 既有面）。
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(`${host.baseUrl}/?token=${encodeURIComponent(token)}&session=short-0001`)
    await expect(page.getByText('Execution leg message m001'), '深 link 开至该会话（转录在屏）')
      .toBeVisible({ timeout: 20_000 })
    expect(page.url(), 'URL token 剥除（takeLaunchToken replaceState 面）').not.toContain('token=')
    // 单 workspace discovery 选择 → 续聊面（AC 落地 UX 形：无 ?workspace=
    // hint 时列表选择 = 增量①既设面；选中 → exec attach → composer）。
    await page.locator('[data-workspace-option]').click()
    await expect(page.locator('[data-exec-composer]'), '选中单 workspace → 续聊面可达').toBeVisible({ timeout: 20_000 })
  } finally {
    host.close()
  }
})

test('L4: /sessions 列表不含 control.json（建议 8 兜底一行）', async () => {
  const host = await launchInstalledBinExecution(installed)
  try {
    const redeem = await fetch(host.redeemUrl)
    expect(redeem.status).toBe(200)
    const cookie = /atlas_session=[^;]+/.exec(redeem.headers.get('set-cookie') ?? '')?.[0]
    const sessions = await fetch(`${host.baseUrl}/sessions`, { headers: { cookie: cookie! } })
    expect(sessions.status).toBe(200)
    const list = (await sessions.json()) as { sessions?: Array<{ sessionId: string }> }
    expect(list.sessions?.every(s => !s.sessionId.includes('control')), '枚举面零 control.json 入列').toBe(true)
    expect(list.sessions?.some(s => s.sessionId === 'short-0001'), '对照：真会话仍在列').toBe(true)
  } finally {
    host.close()
  }
})
