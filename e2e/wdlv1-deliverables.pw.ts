/**
 * W-DLV-1 pw 腿（工单 docs/2026-12-06-wdlv1-derive-marks-ticket.md v1.1 §3，
 * 0.1.11 波）。L1/L2/L8 = T1 派生面；L3/L4 = T2 文件面；L5 = T3 收尸面；
 * L6/L7 = T4 nits 面（随任务追加）。
 *
 * 全部正断言走已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥 bun），
 * 禁源码宿主回退。exec 宿主腿需 ATLASWEB_E2E_MINIMAL_PROFILE=1（引擎 spawn
 * 仅 submit 触发，可见性安全）+ 真引擎 R3/R4 前置（~/.atlas settings+credentials
 * 沙箱拷贝——fixture 内建）。真引擎腿网关停滞窗 = 腿红非制品（工单 §6 既裁，
 * 判定单按晨间窗口账形分记）。
 *
 * 转录真位（fixture 实勘）：exec host 各持临时 cfg 沙箱，scopeDir =
 * <cfgDir>/projects/<cwd 工程目录键>/，转录平铺 <sessionId>.jsonl——引擎与
 * host 共键（sanitizePathLikeEngine 镜像）。launch token 单次兑换 → per-test
 * host（first-wave 正形），禁跨 test 复兑。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution, makeMessage,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wdlv1-deliverables')

/** 1×1 红点 PNG（70B；workspaceFile.test.ts 同源 fixture）。 */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** exec 宿主开法（桌面）：redeem → workspace+session → composer 可见。 */
async function openExecApp(page: Page, host: ExecutionHostHandle, sessionId?: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?workspace=${host.workspaceId}${sessionId === undefined ? '' : `&session=${sessionId}`}`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
}

/** 回合在途 → 收敛（running/queued 双清零——first-wave 同族等待形）。 */
async function awaitTurnSettled(page: Page): Promise<void> {
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 120_000 })
  await expect(page.locator('[data-exec-running]')).toHaveCount(0, { timeout: 120_000 })
  await expect(page.locator('[data-exec-queued]')).toHaveCount(0, { timeout: 30_000 })
}

/** URL 中的 session id（?session= 参数；缺 → null）。 */
function sessionIdOf(url: string): string | null {
  const match = /[?&]session=([^&]*)/.exec(url)
  return match === null ? null : decodeURIComponent(match[1]!)
}

test('L1: derive creates fresh session with inherited context (parent transcript sha unchanged)', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    // ① 建 A：创建回合携种子（真引擎）。
    await openExecApp(page, host, 'short-0001')
    await page.locator('[data-new-task]').click()
    // panel 就绪等待（cli-health 解析期 disabled=true → 提交静默 no-op——
    // wuse2 252 trace 实证 2026-12-21；提交钮 disabled 镜像同门）。
    await expect(page.locator('[data-new-session-submit]')).toBeEnabled({ timeout: 30_000 })
    await page.locator('[data-new-session-input]').fill('请记住数字 424242（后续我会问你）。')
    await page.locator('[data-new-session-submit]').click()
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 90_000 })
    await expect.poll(() => sessionIdOf(page.url()), { timeout: 30_000 })
      .not.toBe('short-0001')
    const aId = sessionIdOf(page.url())
    expect(aId).not.toBeNull()
    // 创建回合收敛（running/queued 清零）。
    await awaitTurnSettled(page)
    // 转录真位 = 引擎 cwd 工程目录键 scopeDir（平铺 <id>.jsonl，fixture 实勘）。
    const aTranscript = join(host.scopeDir, `${aId}.jsonl`)
    expect(() => statSync(aTranscript)).not.toThrow()
    const shaBefore = readFileSync(aTranscript)
    // ② A attached → 派生复选在场（标题 = A 列表行 title）。
    await page.locator('[data-new-task]').click()
    const deriveCheck = page.locator('[data-new-session-derive-check]')
    await expect(deriveCheck).toBeVisible({ timeout: 20_000 })
    await deriveCheck.check()
    await expect(page.locator('[data-new-session-derive]')).toContainText('派生')
    // ③ 派生 B：问种子数字（真引擎，fork 上下文应含 424242）。
    await page.locator('[data-new-session-input]').fill('我以前让你记住的数字是多少？只回答数字。')
    await page.locator('[data-new-session-submit]').click()
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 90_000 })
    await expect.poll(() => sessionIdOf(page.url()), { timeout: 30_000 })
      .not.toBe(aId)
    const bId = sessionIdOf(page.url())!
    expect(bId).not.toBe(aId)
    await awaitTurnSettled(page)
    // ④ B 上下文继承：转录含种子（引擎 fork 语义 restore.ts:131-170——
    //    B 回复可引 424242；断言 B 转录文件含种子串 = 上下文在 wire 侧实证）。
    await expect.poll(() => {
      try {
        return readFileSync(join(host.scopeDir, `${bId}.jsonl`), 'utf8')
      } catch {
        return ''
      }
    }, { timeout: 30_000 }).toContain('424242')
    // ⑤ 父转录零改写（sha 恒等腿）。
    expect(readFileSync(aTranscript)).toEqual(shaBefore)
  } finally {
    host.close()
  }
})

test('L8: foreign forkFrom id fails closed at the wire face (store-miss → 400, zero engine touch)', async ({ page }) => {
  // 工单 L8（v1.1 建议 5）：forkFrom = 他 ws 的 session id。单 ws 沙箱形定
  // 谳两件：(a) UI 复选只携 attach 会话 id——foreign id 在 UI 面结构性不可
  // 达，这正是门本身；(b) 引擎 `-p --resume <miss> --fork-session` 实勘容
  // 忍 miss（降级全新会话，200 假派生——工单前提「引擎天然设界」为假）。
  // 故 fence 收 host 侧（T1 L8 裁定）：route store-membership 预验 → 400
  // invalidRequest，零引擎 spawn、零降级会话污染。判定面：route 错误 +
  // 零新会话绑定（零新转录落盘）+ 宿主零崩（composer 仍可用）。
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecApp(page, host, 'short-0001')
    const before = readdirSync(host.scopeDir).filter(n => n.endsWith('.jsonl')).sort()
    const res = await page.request.post(`${host.baseUrl}/execution/sessions`, {
      data: { workspaceId: host.workspaceId, text: '这个回合不应该发生。', forkFromSessionId: 'foreign-ws-session-01' },
    })
    expect(res.status(), 'store-miss forkFrom maps to 400 invalidRequest (host-side fence)').toBe(400)
    const body = (await res.json()) as { code?: string }
    expect(body.code).toBe('invalidRequest')
    // 零新会话绑定：scopeDir 转录集合不变（引擎 miss → 零新转录落盘）。
    const after = readdirSync(host.scopeDir).filter(n => n.endsWith('.jsonl')).sort()
    expect(after, 'failed fork binds zero new session').toEqual(before)
    // 宿主零崩：同上下文 composer 仍可用（UI 未受 wire 失败牵连）。
    await expect(page.locator('[data-exec-composer]')).toBeVisible()
  } finally {
    host.close()
  }
})

test('L2: derive affordance gates on attached session', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    // 已 attach（?session=short-0001）→ 复选在场。
    await openExecApp(page, host, 'short-0001')
    await page.locator('[data-new-task]').click()
    await expect(page.locator('[data-new-session-derive-check]')).toBeVisible({ timeout: 20_000 })
    // 未 attach（裸 ws，零 session 参数）→ attach disabled 死端相（composer
    // 缺席 = first-wave E7 同族实证）→ derive null → 零复选；面板仍在场。
    await page.goto(`${host.baseUrl}/?workspace=${host.workspaceId}`)
    await expect(page.locator('[data-exec-composer]')).toHaveCount(0)
    await expect(page.locator('[data-new-session-panel]')).toBeVisible()
    await expect(page.locator('[data-new-session-derive-check]')).toHaveCount(0)
  } finally {
    host.close()
  }
})

test('L3: workspace image renders via /api/file and opens the lightbox (chart standalone open v0)', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    // 种子：workspace 内 report/chart.png + 转录 chart-0001（assistant 文本
    // 携 workspace 相对路径 markdown 图片——parseFileLink 接受裸相对路径，
    // fileImages.resolve 命中 → /api/file src + lightbox 钮）。
    mkdirSync(join(host.workspaceDir, 'report'), { recursive: true })
    writeFileSync(join(host.workspaceDir, 'report', 'chart.png'), PNG_1X1)
    const lines = [
      `${JSON.stringify({ type: 'custom-title', sessionId: 'chart-0001', customTitle: 'Chart leg session' })}\n`,
      makeMessage({ uuid: 'c001', role: 'user', text: '给我看图表。' }, null, 'chart-0001', '2026-11-20T10:00:00.000Z'),
      makeMessage({ uuid: 'c002', role: 'assistant', text: '![chart](report/chart.png)' }, 'c001', 'chart-0001', '2026-11-20T10:00:01.000Z'),
    ]
    writeFileSync(join(host.scopeDir, 'chart-0001.jsonl'), lines.join(''), 'utf8')
    await openExecApp(page, host, 'chart-0001')
    // resolve 面：img src 走 /api/file（LoadedMarkdownImage 追加 per-mount
    // load 参数——src 含 workspaceId 与 path 双编码查询）。
    const img = page.locator('img[src*="/api/file"]').first()
    await expect(img).toBeVisible({ timeout: 20_000 })
    const resolvedSrc = await img.getAttribute('src')
    expect(resolvedSrc, 'resolve maps workspace-relative path onto /api/file')
      .toContain('workspaceId=')
    expect(resolvedSrc).toContain('path=report%2Fchart.png')
    // lightbox 面：点击图钮 → [role=dialog] 开（图独立打开 v0 主断言）。
    await img.click()
    const dialog = page.locator('[role=dialog]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    await expect(dialog.locator('img')).toHaveAttribute('src', /.*/)
    // 会话内原始 img 不因 lightbox 开启而消失（非跳转/非替换面）。
    await expect(page.locator('img[src*="/api/file"]')).not.toHaveCount(0)
  } finally {
    host.close()
  }
})

test('L4: /api/file wire fence — 401 no-cookie / 403 traversal / 415 outside image∪text whitelist', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    // 种子：图 + 非图 + 根外逃逸靶（realpath 围栏 403 需真实存在的逃逸目标——
    // 不存在目标在 realpathSync 即 ENOENT → 404，非 403 判定面）。负例扩展
    // 0.1.14 W-FILE-1 修形：.txt 已入 EXT_TEXT 文本白名单（200 text/plain，
    // 特性本体）——415 判定面移到图/文双白名单外的 .bin。
    mkdirSync(join(host.workspaceDir, 'report'), { recursive: true })
    writeFileSync(join(host.workspaceDir, 'report', 'chart.png'), PNG_1X1)
    writeFileSync(join(host.workspaceDir, 'notes.bin'), 'not an image or whitelisted text\n')
    writeFileSync(join(host.workspaceDir, '..', 'wsfile-outside.png'), PNG_1X1)
    // cookie 面：redeem 入 app（浏览器 context 持会话 cookie；page.request
    // 与 context 同 jar）。
    await openExecApp(page, host, 'short-0001')
    const fileUrl = (path: string): string =>
      `${host.baseUrl}/api/file?workspaceId=${encodeURIComponent(host.workspaceId)}&path=${encodeURIComponent(path)}`
    // ① 鉴权围栏：裸 fetch（无 cookie，undici 直连不走代理）→ 401。
    const noCookie = await fetch(fileUrl('report/chart.png'))
    expect(noCookie.status, 'no-cookie /api/file → 401 (host auth fence)').toBe(401)
    // ② 路径逃逸：../ 越根（真实存在的外部文件）→ 403（realpath 围栏）。
    const escape = await page.request.get(fileUrl('../wsfile-outside.png'))
    expect(escape.status(), 'realpath escape → 403').toBe(403)
    // ③ 双白名单外扩展：415（image ∪ EXT_TEXT 皆外）。
    const notImage = await page.request.get(fileUrl('notes.bin'))
    expect(notImage.status(), 'ext outside image∪text whitelist → 415').toBe(415)
  } finally {
    host.close()
  }
})

test('L5: host SIGTERM reaps the engine process group (reap rider A-form)', async ({ page }) => {
  test.setTimeout(120_000)
  // 收尸 rider 端到端（T3；C 先验实勘引擎零自收口契约——孤儿跑完整回合）。
  // 真引擎长回合 fire-and-forget（auth 面 = openExecApp + page.request——
  // L8 同路，手工 fetch cookie 面未证不用）→ 回合中 host.close()（SIGTERM
  // → shutdown 首步 reapAll）→ 引擎独立组内灭（自然终 ≈ 40s+，10s 内死 =
  // 组杀实证）。
  const host = await launchInstalledBinExecution(installed)
  // 引擎定位（L5 探针归属修复，F4 派单 2026-12-22）：旧首行法 = 归属歧义
  // ——宿主直子含短命 CLI 探针（--version / permissions capabilities /
  // tasks snapshot：回合中 ~2s 轮询，tee argv 实锚），pgrep -P 首行可落
  // 探针（其 pgid = 宿主组）→ detached 断言假红（Mac 107/108 唯红 +
  // Linux 冻结红同因）。修形 = 全量直子扫描 + 引擎双形标记：turn 进程
  // 早期 argv 携 --output-format stream-json，预热后引擎自改写进程标题
  // 为 'atlascode'（cmdline 同步改写，进程表实勘）——探针族两形皆无。
  // ps -ww 全宽（管道默认宽截断长 -p 文本，首勘踩坑）；断言本体不动
  // （该直子 pgid === pid = detached 独立组证据，挂直子层）。
  const findEngine = (): { pid: number; pgid: number } | null => {
    let out: string
    try { out = execFileSync('pgrep', ['-P', String(host.pid)], { encoding: 'utf8' }).trim() } catch { return null }
    for (const line of out ? out.split('\n') : []) {
      const pid = Number(line)
      if (!Number.isInteger(pid) || pid <= 0) continue
      try {
        const cmdline = execFileSync('ps', ['-ww', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).trim()
        if (cmdline !== 'atlascode' && !/--output-format[ =]stream-json/.test(cmdline)) continue
        const pgid = Number(execFileSync('ps', ['-ww', '-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' }).trim())
        return { pid, pgid }
      } catch { continue }
    }
    return null
  }
  const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true } catch { return false } }
  try {
    await openExecApp(page, host, 'short-0001')
    // POST 在 redeem 后（先 fire 401 面——diag 实勘）；fire-and-forget，
    // createSession 同步跑完整回合，host 死致连接错 = 预期。
    const turnPost = page.request.post(`${host.baseUrl}/execution/sessions`, {
      data: { workspaceId: host.workspaceId, text: '从 1 数到 1000，每行一个数字，不要停，不要省略，不要总结。' },
      timeout: 120_000,
    }).then(r => r.status()).catch(err => `ERR:${String(err).slice(0, 80)}`)
    void turnPost
    // 引擎子进程在场（回合中窗口；20s 上限）。
    let engine: { pid: number; pgid: number } | null = null
    const deadline = Date.now() + 20_000
    while (engine === null && Date.now() < deadline) {
      engine = findEngine()
      if (engine === null) await new Promise(r => setTimeout(r, 500))
    }
    if (engine === null) {
      // 诊断面：POST 终态 + 进程表（fixture 面误判防线）。
      console.log(`[L5 diag] post status: ${await turnPost}`)
      try { console.log(`[L5 diag] host children: ${execFileSync('pgrep', ['-a', '-P', String(host.pid)], { encoding: 'utf8' })}`) } catch { console.log('[L5 diag] pgrep -P empty/throw') }
    }
    expect(engine, 'engine child observed mid-turn').not.toBeNull()
    // detached 独立组证据：pgid = 自身 pid（非宿主组继承——C 先验基线形
    // pgid = 宿主组）。
    expect(engine!.pgid, 'detached:true → engine leads its own process group')
      .toBe(engine!.pid)
    await new Promise(r => setTimeout(r, 5_000))
    expect(alive(engine!.pid), 'engine still mid-turn at host-kill time (防自然终假阳)').toBe(true)
    // 宿主优雅退出（SIGTERM → shutdown 首步 reapAll）。
    const tClose = Date.now()
    host.close()
    let died = false
    while (Date.now() - tClose < 10_000) {
      if (!alive(engine!.pid)) { died = true; break }
      await new Promise(r => setTimeout(r, 250))
    }
    expect(died, `engine group reaped within 10s of host SIGTERM (took ${Date.now() - tClose}ms; natural turn end would be 40s+)`).toBe(true)
  } finally {
    host.close()
  }
})

// ——— L6/L7 = T4 nits 面（工单 §1 ①②；暗切换走真 store——wui1 同形）———

/** 暗属性在场断言（wui1 expectDark 同形）。 */
async function expectDark(page: Page, on: boolean): Promise<void> {
  await expect(page.locator(on ? 'body[data-ds-dark-theme]' : 'body:not([data-ds-dark-theme])')).toHaveCount(1)
}

/** computed 抽样面（L7 token 消费判定）。 */
interface Face { radius: string; bg: string; border: string; color: string }

test('L6: search placeholder contrast ≥4.5 in both palettes (label-dimmed inversion trap)', async ({ page }) => {
  // nit ①：Input primitive 的 ::placeholder 用 --dsw-alias-label-dimmed——dsh
  // 词汇里该 alias 是「主色反白填充上的暗标签」（light 主题 = 浅灰 bluish-200
  // rgb(225,229,238)），作 surface 上 placeholder = 双主题双低对比（light
  // 1.26 / dark 1.64 实算）。判定面：双主题 computed placeholder 对输入框
  // surface ≥4.5 + 暗色真翻面（非冻结亮值——wui1 contrast 假绿同形堵面）。
  const host = await launchInstalledBinExecution(installed)
  try {
    const measure = async (): Promise<{ color: string; ratio: number }> => page.evaluate(() => {
      // 色格式解析（T0-pw 2026-12-21，wui1 contrast 同根）：token 引入
      // color-mix → computed 为 color(srgb …) 宽域形，旧 rgba?() 正则不认
      // （lum -1 → 负比值假红）。canvas fillStyle 对 color(srgb) 原样回显
      // 不归一（实探），故直接分支解析 hex/rgb(a)/color(srgb)。
      const lum = (c: string): number => {
        const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*[\d.]+)?\)/.exec(c)
        let r: number, g: number, b: number
        if (srgb !== null) {
          r = Number(srgb[1])
          g = Number(srgb[2])
          b = Number(srgb[3])
        } else {
          const hex = /^#([0-9a-f]{6})$/i.exec(c)
          if (hex !== null) {
            const n = parseInt(hex[1]!, 16)
            r = ((n >> 16) & 255) / 255
            g = ((n >> 8) & 255) / 255
            b = (n & 255) / 255
          } else {
            const m = /rgba?\(([^)]+)\)/.exec(c)
            if (m === null) return -1
            const parts = m[1]!.split(',').map(s => Number(s.trim()))
            r = parts[0]! / 255
            g = parts[1]! / 255
            b = parts[2]! / 255
          }
        }
        const lin = (v: number): number => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
      }
      const input = document.querySelector('[data-nav-column] form input')
      if (input === null) return { color: '', ratio: -1 }
      const color = getComputedStyle(input, '::placeholder').color
      // 表面解析现代化（T0-pw 2026-12-21）：直推波把输入面底色移到 wrap
      // span（input 自身 bg 透明）——量透明即量黑（假红 3.62）。祖先链行
      // 走取有效绘制面（196 同形）；实探 light placeholder vs wrap 白底 =
      // 5.80 ✓ / dark = 10.4 ✓（产品零回归，F4 ① 裁定前提随之消解）。
      let node: Element | null = input
      let bg = 'rgba(0, 0, 0, 0)'
      while (node !== null) {
        const c = getComputedStyle(node).backgroundColor
        if (c !== 'rgba(0, 0, 0, 0)') {
          bg = c
          break
        }
        node = node.parentElement
      }
      const l1 = lum(color)
      const l2 = lum(bg)
      return { color, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) }
    })
    await openExecApp(page, host, 'short-0001')
    const light = await measure()
    expect(light.color, 'light placeholder color resolved').not.toBe('')
    expect(light.ratio, `light placeholder contrast ≥4.5 (pre-fix 1.26; got ${light.ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5)
    // 暗切换走真 store（settings dark option——wui1 L1 同路）。
    await page.locator('[data-settings-toggle]').click()
    await page.locator('[data-settings-option="dark"]').click()
    await expectDark(page, true)
    await page.locator('[data-settings-toggle]').click()
    await expect(page.locator('[data-settings-panel]')).toHaveCount(0)
    const dark = await measure()
    expect(dark.color, 'dark placeholder color resolved').not.toBe('')
    expect(dark.ratio, `dark placeholder contrast ≥4.5 (pre-fix 1.64; got ${dark.ratio.toFixed(2)})`).toBeGreaterThanOrEqual(4.5)
    expect(dark.color, 'dark placeholder adapts (非冻结亮值)').not.toBe(light.color)
  } finally {
    host.close()
  }
})

test('L7: settings panel inner controls align to design tokens (素形收敛)', async ({ page }) => {
  // nit ②：面板壳已 token 化（wui1 L6 在押），inner controls（主题 option 钮
  // + 数字 input + 行标签）全裸（浏览器默认 outset 钮 + UA 数字框——golden 04
  // 素形）。判定面：token 消费 computed（radius --radius-sm / 底非 buttonface
  // / 选中面可分辨）+ 暗底真翻面（非冻结亮值）。
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecApp(page, host, 'short-0001')
    await page.locator('[data-settings-toggle]').click()
    await expect(page.locator('[data-settings-panel]')).toBeVisible()
    const measure = async (): Promise<{ option: Face; selected: Face | null; input: Face | null }> => page.evaluate(() => {
      const pick = (sel: string): Face | null => {
        const el = document.querySelector(sel)
        if (el === null) return null
        const cs = getComputedStyle(el)
        return { radius: cs.borderRadius, bg: cs.backgroundColor, border: cs.borderTopColor, color: cs.color }
      }
      return {
        option: pick('[data-settings-option="light"]')!,
        selected: pick('[data-settings-option][data-settings-selected]'),
        input: pick('[data-settings-field="fontSize"] input'),
      }
    })
    const light = await measure()
    expect(light.option.radius, 'option radius = --radius-sm (pre-fix UA 0px)').toBe('8px')
    expect(light.option.bg, 'option bg tokenized (pre-fix buttonface rgb(239,239,239))').not.toBe('rgb(239, 239, 239)')
    expect(light.selected, 'selected option present (system initial)').not.toBeNull()
    expect(
      light.selected!.bg !== light.option.bg || light.selected!.border !== light.option.border,
      'selected face distinguishable from unselected',
    ).toBe(true)
    expect(light.input, 'number input present').not.toBeNull()
    expect(light.input!.radius, 'number input radius = --radius-sm').toBe('8px')
    // 暗切换后同role复测（light option 两次均未选中——token 暗臂翻面断言）。
    await page.locator('[data-settings-option="dark"]').click()
    await expectDark(page, true)
    const dark = await measure()
    expect(dark.option.radius).toBe('8px')
    expect(dark.option.bg, 'dark option bg flips (非冻结亮值)').not.toBe(light.option.bg)
  } finally {
    host.close()
  }
})
