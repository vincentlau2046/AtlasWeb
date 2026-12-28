/**
 * W-USE-2「能用」基线波 pw 腿（工单 docs/2026-12-03-wuse2-usable-baseline-ticket.md
 * §1 S1–S7 验收判据；S8 停止生成 = first-wave-execution.pw.ts 腿 3 既有覆盖
 * （running 取消 UI 点按 → 每 turnId 终态恰一 → 队列排空），本文件不重复）。
 *
 * T5 登记的延后腿在此收口（候选 tgz 时段 = 测的=发布的）：全部正断言走
 * 已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥 bun），禁源码
 * 宿主回退。执行腿（S1/S5/S6）需 ATLASWEB_E2E_MINIMAL_PROFILE=1（最小剖面，
 * F4 2026-12-02 委托单：mcpServers 剥除——真 mcpServers × 引擎 0.1.131 = 回合
 * 后悬挂形，环境剖面 × 引擎代差既判）。
 *
 * 腿 → 判据（工单 §1 字面）：
 * 1. S2 删除链：hover 菜单 → 确认框（role=dialog/aria-modal/Esc/焦点入框）
 *    → 列表/搜索即时消失；直接 replay 该 id 仍可达（数据未毁）。
 * 2. S3 重命名：行内编辑 → /sessions 返回新标题；重启 host 后仍在
 *    （titles override sidecar）；transcript JSONL 字节零变断言。
 * 3. S4 消息复制：hover 显钮（aria-label）→ clipboard ≡ 消息原文 + Copied 反馈。
 * 4. S7 高亮：含 ``` 围栏消息渲染 shiki span > 0（惰性装载后）+ CodeBlock Copy 钮可用。
 * 5. S5 Enter 提交：新建面板 Enter 建会话；IME composition 期间 Enter 不误发。
 * 6. S6 三修形：设置钮在侧栏 footer 带；输入区 boundingBox 全程在视口内且
 *    不与 status strip 相交；strip 独立全宽行。
 * 7. S1 流式上屏：首 delta 帧到达后 ≤500ms 首段文本可见（非整段等待）；
 *    completed 后文本恰一次、无重复、流式行清零。
 *    （判据锚定裁定：工单字面「发回合后 ≤500ms」在真引擎 TTFT 下不可判——
 *    受测量 = 流式显示管道延迟，锚 = SSE 旁路首个 turn.delta 帧到达时刻；
 *    显示语义不变，锚点差 = 引擎 TTFT 方差，非显示管道。）
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin,
  launchInstalledBinExecution, makeMessage, mkdtempSafe, type ExecutionHostHandle,
  type InstalledApp, type InstalledBinHandle,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wuse2-usable-baseline')

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** 只读腿共用：临时 fixture 目录 + 已安装 bin + 浏览器兑换打开。 */
async function openReadOnlyApp(page: Page): Promise<{ host: InstalledBinHandle; mainDir: string; baseDir: string }> {
  const baseDir = mkdtempSafe('atlasweb-wuse2-ro-')
  const { mainDir } = createSessionRoot(baseDir)
  const host = await launchInstalledBin(installed, mainDir)
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/`)
  await expect(page.getByRole('textbox', { name: '搜索会话' })).toBeVisible({ timeout: 20_000 })
  return { host, mainDir, baseDir }
}

/** hover 展开行菜单（CSS opacity 0→1；Playwright visible 判 opacity 无感，须算样式）。 */
async function revealRowMenu(page: Page, sessionId: string): Promise<void> {
  const row = page.locator(`[data-session-id="${sessionId}"]`)
  await row.hover()
  const menu = row.locator('[data-session-menu]')
  await expect.poll(() => menu.evaluate(el => getComputedStyle(el).opacity), { timeout: 5_000 }).toBe('1')
}

// ——— S2 会话删除 ———

test('delete chain: dialog shape, list and search drop, replay stays reachable', async ({ page }) => {
  const { host, mainDir } = await openReadOnlyApp(page)
  try {
    // hover 菜单在场（opacity reveal + 动作钮 aria）。
    await revealRowMenu(page, 'short-0001')
    const row = page.locator('[data-session-id="short-0001"]')
    await row.locator('[data-session-action="delete"]').click()

    // 确认框形：role=dialog + aria-modal + 焦点入框（取消钮）。对话框渲染在
    // 列容器级（NavigationColumnView 尾部，非行内）——定位取对话框层。
    const dialog = page.locator('[data-delete-dialog]')
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute('role', 'dialog')
    await expect(dialog).toHaveAttribute('aria-modal', 'true')
    await expect(dialog.locator('[data-cancel-delete]')).toBeFocused()

    // Esc 关闭 → 行保留（第一取消路径）。
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(row).toBeVisible()

    // Cancel 钮关闭 → 行保留（第二取消路径）。
    await revealRowMenu(page, 'short-0001')
    await row.locator('[data-session-action="delete"]').click()
    await dialog.locator('[data-cancel-delete]').click()
    await expect(dialog).toHaveCount(0)
    await expect(row).toBeVisible()

    // 确认删除 → 列表即时消失。
    await revealRowMenu(page, 'short-0001')
    await row.locator('[data-session-action="delete"]').click()
    await dialog.locator('[data-confirm-delete]').click()
    await expect(page.locator('[data-session-id="short-0001"]')).toHaveCount(0, { timeout: 10_000 })

    // wire 面：/sessions 与 /sessions/search 均不含（tombstone 过滤）。
    // wire 行 id 域 = sessionId（controller 映射 sessionId→UI id）。
    const list = await page.request.get(`${host.baseUrl}/sessions?scopeId=main`)
    expect(list.status()).toBe(200)
    const listIds = ((await list.json()) as { sessions: Array<{ sessionId: string }> }).sessions.map(s => s.sessionId)
    expect(listIds).not.toContain('short-0001')
    const search = await page.request.get(`${host.baseUrl}/sessions/search?scopeId=main&q=${encodeURIComponent('Short sample message')}`)
    expect(search.status()).toBe(200)
    const searchBody = JSON.stringify(await search.json())
    expect(searchBody).not.toContain('short-0001')

    // 数据未毁：直接 replay 该 id 仍 200（tombstone 零拦数据面）。
    const replay = await page.request.get(`${host.baseUrl}/sessions/short-0001/replay?scopeId=main`)
    expect(replay.status()).toBe(200)

    // sidecar 证据：deleted.json 落 scope 目录（.atlasweb/）。
    expect(readFileSync(join(mainDir, '.atlasweb', 'deleted.json'), 'utf8')).toContain('short-0001')
  } finally {
    host.close()
  }
})

// ——— S3 会话重命名 ———

test('rename: list updates, survives host restart, transcript byte-zero', async ({ page }) => {
  const { host, mainDir } = await openReadOnlyApp(page)
  const jsonlPath = join(mainDir, 'short-0001.jsonl')
  const before = readFileSync(jsonlPath)
  try {
    await revealRowMenu(page, 'short-0001')
    const row = page.locator('[data-session-id="short-0001"]')
    await row.locator('[data-session-action="rename"]').click()
    const input = row.locator('[data-rename-input]')
    await expect(input).toBeVisible()
    await expect(input).toHaveValue('Short sample session') // 预填现标题
    await input.fill('Renamed short sample')
    await row.locator('[data-rename-submit]').click()
    await expect(page.locator('[data-session-id="short-0001"]')).not.toContainText('Short sample session', { timeout: 10_000 })

    // wire 面：/sessions 返回新标题（titles override 投影；行 id 域 = sessionId）。
    const list = await page.request.get(`${host.baseUrl}/sessions?scopeId=main`)
    const rows = ((await list.json()) as { sessions: Array<{ sessionId: string; title: string | null }> }).sessions
    expect(rows.find(s => s.sessionId === 'short-0001')?.title).toBe('Renamed short sample')

    // transcript JSONL 字节零变（sidecar 形的核心红线断言）。
    expect(readFileSync(jsonlPath).equals(before), 'transcript JSONL must be byte-identical after rename').toBe(true)
    // sidecar 在场 + deleted.json 未产生（rename 不得落 tombstone——
    // deleted.json 仅删除路径写入；每测各得新装根，rename 后应缺席）。
    expect(readFileSync(join(mainDir, '.atlasweb', 'titles.json'), 'utf8')).toContain('Renamed short sample')
    expect(existsSync(join(mainDir, '.atlasweb', 'deleted.json')), 'rename must not produce a tombstone sidecar').toBe(false)

    // 重启 host：titles sidecar 持久 → 列表仍显新标题。
    host.close()
    const host2 = await launchInstalledBin(installed, mainDir)
    try {
      await page.goto(host2.redeemUrl)
      await page.goto(`${host2.baseUrl}/`)
      await expect(page.getByRole('textbox', { name: '搜索会话' })).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('[data-session-id="short-0001"]')).toContainText('Renamed short sample', { timeout: 20_000 })
    } finally {
      host2.close()
    }
  } finally {
    host.close()
  }
})

// ——— S4 消息复制 ———

test('message copy: clipboard equals message source with Copied feedback', async ({ page }) => {
  const { host } = await openReadOnlyApp(page)
  try {
    await page.click('[data-session-id="short-0001"]')
    const message = page.locator('[data-message-id="m002"]')
    await expect(message).toBeVisible({ timeout: 20_000 })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: host.baseUrl })

    // hover 显钮（opacity reveal）+ aria-label 可达名。
    await message.hover()
    const button = message.getByRole('button', { name: '复制消息' })
    await expect(button).toBeVisible()
    await expect.poll(() => button.evaluate(el => getComputedStyle(el).opacity), { timeout: 5_000 }).toBe('1')
    await button.click()

    // Copied 反馈（role=status）。
    const feedback = page.locator('[data-copy-feedback]')
    await expect(feedback).toBeVisible()
    await expect(feedback).toHaveAttribute('role', 'status')
    await expect(feedback).toContainText('已复制')

    // clipboard ≡ 消息原文（text 块 markdown 源）。
    const clipboard = await page.evaluate(() => navigator.clipboard.readText())
    expect(clipboard).toBe('Short sample message m002: fixed four-message opening.')
  } finally {
    host.close()
  }
})

// ——— S7 Markdown 高亮 ———

test('code fence renders highlighted spans after lazy grammar load; code copy works', async ({ page }) => {
  const baseDir = mkdtempSafe('atlasweb-wuse2-hl-')
  const { mainDir } = createSessionRoot(baseDir)
  // 自带围栏样本：短会话尾钉全可见，免滚动。m002 = assistant ```ts 围栏。
  const fenceText = 'Here is a fenced sample:\n\n```ts\nconst alpha = 42\nconst beta = "gamma"\n```'
  writeFileSync(join(mainDir, 'hl-0001.jsonl'), [
    JSON.stringify({ type: 'custom-title', sessionId: 'hl-0001', customTitle: 'Highlight sample' }) + '\n',
    makeMessage({ uuid: 'm001', role: 'user', text: 'Show me a fenced sample.' }, null, 'hl-0001', '2026-12-03T10:00:00.000Z'),
    makeMessage({ uuid: 'm002', role: 'assistant', text: fenceText }, 'm001', 'hl-0001', '2026-12-03T10:01:00.000Z'),
  ].join(''), 'utf8')
  const host = await launchInstalledBin(installed, mainDir)
  try {
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/`)
    await expect(page.getByRole('textbox', { name: '搜索会话' })).toBeVisible({ timeout: 20_000 })
    await page.click('[data-session-id="hl-0001"]')
    const message = page.locator('[data-message-id="m002"]')
    await expect(message).toBeVisible({ timeout: 20_000 })

    // 惰性语法装载（core + ts grammar 异步）→ plain 首绘后换高亮臂：轮询至 span 在场。
    await expect.poll(async () => message.locator('pre.shiki span[style*="--shiki-"]').count(), {
      timeout: 20_000, intervals: [100, 250, 500, 1_000],
    }).toBeGreaterThan(0)
    // shiki css-variables pre 臂 + 行结构在场。
    await expect(message.locator('pre.shiki.css-variables')).toHaveCount(1)

    // CodeBlock Copy 钮可用（围栏自带复制面；exact 名——'Copy' 是
    // '复制消息' 的子串，默认子串匹配会撞双钮 strict 违例）。
    const codeCopy = message.getByRole('button', { name: '复制', exact: true })
    await expect(codeCopy).toBeVisible()
    await expect(codeCopy).toBeEnabled()
  } finally {
    host.close()
  }
})

// ——— 执行腿（S5/S6/S1）———

/** 执行腿共用：已安装 bin + --execution + 浏览器兑换打开（?session 预开短样本）。 */
async function openExecutionApp(page: Page, host: ExecutionHostHandle): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
}

// ——— S5 Enter 提交 + IME composition ———

test('new session: Enter submits; IME composition Enter does not', async ({ page }) => {
  // W-MAINT-3 T2 共享上限（工单 M2）：腿含两真引擎回合（:271/:293 两 poll
  // 180s + visible 90s 各自为政），旧外层 120s = 截断红（判别实证：真引擎
  // 两回合腿在 turn 2 poll 内被外层击杀）。220s = 整腿共享上限（> 两回合
  // 真实时延峰 + UI 等待；poll/visible 内层预算只是吸收峰不挨个相加）。
  test.setTimeout(220_000)
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host)
    await page.locator('[data-new-task]').click()
    const panel = page.locator('[data-new-session-panel]')
    await expect(panel).toBeVisible({ timeout: 10_000 })
    const input = panel.locator('[data-new-session-input]')
    const rowCount = (): Promise<number> => page.locator('[data-session-list] [data-session-id]').count()
    const baseRows = await rowCount()
    // 新行选中判据：选中且非 URL 预开的 short-0001（?session=short-0001 预选中
    // 令裸 selected 断言空真）。
    const freshSelected = page.locator('[data-session-id][data-selected]:not([data-session-id="short-0001"])')

    // Enter 提交：建会话 → 列表 +1 且新行选中（refreshSessions + openSession）。
    // expect.poll 自动重试（裸 count 无重试，React 刷新竞态假红）。预算 =
    // 引擎真回合时延（LLM 往返 10-120s+ 实测方差；leg 26 家规 90s，此处
    // 180s 吸收负载峰——轮询只增等待不减正确路径时延）。
    // 提交前等 panel 就绪（T0-pw 处置 2026-12-21，trace 网络实证）：panel
    // cli-health/models 解析期 disabled=true → form onSubmit 静默 no-op
    // （Composer.tsx:293 disabled 门）——自动化 pacing 快于 health 解析时
    // Enter 落空零 POST（run2/trace252 实证）。提交钮 disabled 镜像同门 →
    // toBeEnabled = 就绪信号。
    const submitBtn = panel.locator('[data-new-session-submit]')
    await expect(submitBtn).toBeEnabled({ timeout: 30_000 })
    await input.fill('Fresh session from Enter')
    await input.press('Enter')
    await expect.poll(rowCount, { timeout: 180_000 }).toBe(baseRows + 1)
    await expect(freshSelected).toBeVisible({ timeout: 90_000 })

    // IME composition 期间 Enter 不误发（compositionstart→Enter→compositionend）。
    const cdp = await page.context().newCDPSession(page)
    await page.locator('[data-new-task]').click()
    await expect(submitBtn).toBeEnabled({ timeout: 30_000 })
    await input.click()
    await input.fill('')
    const rowsBeforeComposition = await rowCount()
    await cdp.send('Input.imeSetComposition', { text: '会话草稿', selectionStart: 4, selectionEnd: 4 })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
    expect(await rowCount(), 'Enter during IME composition must not create a session').toBe(rowsBeforeComposition)
    // composition 结束（CDP 清空合成串 → compositionend，observeComposition 的
    // 迟到闭合 keydown 边 armed）。真实 IME 提交序 = 确认 Enter（边吞一次）+
    // 其 keyup 释放 + 提交 Enter；CDP cancel 无按键对——补一次完整 Enter 演
    // 闭合边（设计行为：不建会话），随后正常输入 + Enter → 提交生效。
    await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 })
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
    expect(await rowCount(), 'closing-edge Enter after compositionend must not create a session').toBe(rowsBeforeComposition)
    await input.fill('Committed after composition')
    await expect(submitBtn).toBeEnabled()
    await input.press('Enter')
    await expect.poll(rowCount, { timeout: 180_000 }).toBe(rowsBeforeComposition + 1)
    await expect(freshSelected).toBeVisible({ timeout: 90_000 })
  } finally {
    host.close()
  }
})

// ——— S6 三修形（boundingBox 视觉断言）———

interface Rect { x: number; y: number; width: number; height: number }

const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test('layout bands: settings in footer, composer above strip and in viewport, strip full-width', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  const assertInvariants = async (label: string): Promise<void> => {
    const vp = page.viewportSize() ?? { width: 1280, height: 720 }
    const inputBox = await page.locator('[data-exec-input]').boundingBox()
    const stripBox = await page.locator('[data-status-strip]').boundingBox()
    const toggleBox = await page.locator('[data-settings-toggle]').boundingBox()
    const footerBox = await page.locator('[data-sidebar-footer]').boundingBox()
    const panelBox = await page.locator('[data-new-task]').boundingBox()
    expect(inputBox, `${label}: composer input has a box`).not.toBeNull()
    expect(stripBox, `${label}: status strip has a box`).not.toBeNull()
    // S6①/③：输入区全程在视口内 + 不与 strip 相交（输入区常驻 strip 之上）。
    expect(inputBox!.y >= 0, `${label}: input top in viewport`).toBe(true)
    expect(inputBox!.y + inputBox!.height <= vp.height, `${label}: input bottom in viewport`).toBe(true)
    expect(intersects(inputBox!, stripBox!), `${label}: input must not intersect the status strip`).toBe(false)
    expect(inputBox!.y + inputBox!.height <= stripBox!.y + 1, `${label}: input sits above the strip`).toBe(true)
    // S6③：strip 独立全宽行（跨满视口宽）。
    expect(Math.abs(stripBox!.x) <= 2, `${label}: strip starts at viewport left`).toBe(true)
    expect(Math.abs(stripBox!.width - vp.width) <= 2, `${label}: strip spans full viewport width`).toBe(true)
    // S6②：设置钮在侧栏 footer 带内（不遮内容）。
    expect(toggleBox!.y >= footerBox!.y - 1 && toggleBox!.y + toggleBox!.height <= footerBox!.y + footerBox!.height + 1,
      `${label}: settings toggle inside sidebar footer band`).toBe(true)
    // 顶部新建任务入口也在 strip 之上。
    expect(panelBox!.y + panelBox!.height <= stripBox!.y + 1, `${label}: new-session panel above the strip`).toBe(true)
  }
  try {
    await openExecutionApp(page, host)
    await assertInvariants('initial')

    // 全程性：转录滚动（中段阅读位）后布局不变式保持。
    const transcript = page.locator('[data-transcript]')
    await transcript.hover()
    await page.mouse.wheel(0, -20_000)
    await page.waitForTimeout(300)
    await assertInvariants('after scroll-up')
    await page.mouse.wheel(0, 20_000)
    await page.waitForTimeout(300)
    await assertInvariants('after scroll-down')
  } finally {
    host.close()
  }
})

// ——— S1 流式上屏 ———

const PONG_PROMPT = 'Reply with exactly the single word PONG and nothing else.'

interface SseReader {
  frames: Array<Record<string, unknown>>
  close(): void
}

/** runner 侧 SSE 旁路（事件到达时刻锚；帧解析形与 first-wave-execution 同源）。 */
function openExecutionSse(host: ExecutionHostHandle, cookie: string): SseReader {
  const frames: Array<Record<string, unknown>> = []
  const url = new URL(`${host.baseUrl}/execution/events`)
  url.searchParams.set('workspaceId', host.workspaceId)
  url.searchParams.set('sessionId', 'short-0001')
  const req = httpRequest(
    url,
    { headers: { cookie, accept: 'text/event-stream' } },
    res => {
      res.setEncoding('utf8')
      let buf = ''
      res.on('data', (chunk: string) => {
        buf += chunk
        let sep: number
        while ((sep = buf.indexOf('\n\n')) >= 0) {
          const raw = buf.slice(0, sep)
          buf = buf.slice(sep + 2)
          for (const line of raw.split('\n')) {
            if (!line.startsWith('data:')) continue
            const payload = line.slice(5).trim()
            if (payload.length === 0) continue
            try { frames.push(JSON.parse(payload) as Record<string, unknown>) } catch { /* keep-alive 等 */ }
          }
        }
      })
    },
  )
  req.end()
  return { frames, close: () => req.destroy() }
}

/** 控制帧展开（baseline/delta/expired 内嵌事件集 → 平面事件表）。 */
function flatEvents(frames: Array<Record<string, unknown>>): Array<{ type: string; turnId: string | null }> {
  const out: Array<{ type: string; turnId: string | null }> = []
  for (const frame of frames) {
    if (frame.kind === 'baseline' || frame.kind === 'delta' || frame.kind === 'expired') {
      out.push(...flatEvents(Array.isArray(frame.events) ? frame.events as Array<Record<string, unknown>> : []))
      continue
    }
    if (typeof frame.type !== 'string') continue
    const bind = frame.bind as { turnId?: unknown } | undefined
    out.push({ type: frame.type, turnId: typeof bind?.turnId === 'string' ? bind.turnId : null })
  }
  return out
}

test('stream first segment within 500ms of first delta; completed text exactly once', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.goto(host.redeemUrl)
    const cookies = await page.context().cookies(host.baseUrl)
    const session = cookies.find(c => c.name === 'atlas_session')
    expect(session).toBeDefined()
    const sse = openExecutionSse(host, `${session!.name}=${session!.value}`)
    try {
      await openExecutionApp(page, host)

      // 空闲形零幻影行（T6 回归守卫腿）：controller 空闲流形 = 对象恒在
      // `{turnId:null,text:''}`（初态 + 非 delta 帧复位）——组装若回退为
      // `exec?.stream ?? null` 透传，空闲即渲染幻影 in-flight 行 + 永久光标。
      // displayStream 缝（5568a98）的绑定面：透传形构建此断言恒红
      // （0.1.7 候选实证绿 = 缝在场；r1 红原归因 = 引擎回合时延竞态，非本面）。
      await expect(page.locator('[data-stream-row]'), 'idle phase must render no phantom in-flight row').toHaveCount(0)

      await page.locator('[data-exec-input]').fill(PONG_PROMPT)
      await page.locator('[data-exec-submit]').click()
      await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })

      // 锚 = SSE 旁路首个 turn.delta 帧到达（判据锚定裁定见文件头）。
      const t0 = await (async (): Promise<number> => {
        const deadline = Date.now() + 60_000
        while (Date.now() < deadline) {
          if (flatEvents(sse.frames).some(e => e.type === 'turn.delta')) return Date.now()
          await page.waitForTimeout(20)
        }
        throw new Error('no turn.delta reached the bypass stream within 60s')
      })()

      // ≤500ms：首段流文本上屏（[data-stream-row] 非空文本）。
      const firstVisible = await (async (): Promise<number> => {
        const deadline = t0 + 5_000 // 5s 观测窗；断言在窗内取到后判 ≤500
        let first = -1
        while (Date.now() < deadline) {
          const has = await page.evaluate(() => {
            const el = document.querySelector('[data-stream-row]')
            return el !== null && (el.textContent ?? '').trim().length > 0
          })
          if (has && first < 0) first = Date.now()
          if (first >= 0) return first
          await page.waitForTimeout(25)
        }
        throw new Error('stream row never showed text')
      })()
      expect(firstVisible - t0, `first segment on screen ${firstVisible - t0}ms after first delta`).toBeLessThanOrEqual(500)

      // 流式光标在场（运行中视觉）。
      await expect(page.locator('[data-stream-cursor]')).toBeVisible()

      // completed：权威替换恰一次——流式行清零、assistant 回复「PONG」精确
      // 文本恰一次（转录域）、队列排空。
      //
      // 构造分析（F4 2026-12-03 终判裁定修形 + 分割探针二次修形）：
      // ① 旧形 split('PONG') 全转录计数含 user 提示词自身——PONG_PROMPT 自含
      //   "PONG" 且 user 回合恒渲染转录面 → 计数按构造，腿只能在模型 casing
      //   未遵命时假绿（r1/r2 绿 / r3 红 = 模型方差，非制品非网关）。
      // ② F4 裁定形 page.getByText exact：探针实证两缺陷——(a) 零容差即时
      //   计数竞不过权威替换应用时延（排空后 ~0-0.5s 落地，healthy 2/2 实测
      //   52ms/416ms；红窗 4/4 = 计数恒先于替换）→ Received 0 形红；
      //   (b) page-wide 域混入 deliverables 推导卡（DeliverablesCard 逐字
      //   回显最后 assistant 文本）→ 收敛后健康态 = 2（markdown p + 卡面），
      //   `===1` 与任何真实态不符。载体/host/web-code 链经 wire 级探针全链
      //   无罪（replacement 帧达 + replay API 达 + reload 达 + thinking 在场
      //   渲染健康 + console 零错）。
      // ③ 本形 = 转录 assistant 行域 + exact + 收敛等待（toHaveCount 轮询
      //   15s 窗）：user 整句排除、卡面按构造排除、重复应用 → ≥2 红、
      //   掉段 → 0 红、替换时延 → 窗内收敛绿。
      await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 90_000 })
      await expect(page.locator('[data-stream-row]')).toHaveCount(0)
      await expect(
        page.locator('[data-transcript] [data-role="assistant"]').getByText('PONG', { exact: true }),
        'assistant PONG exactly once in transcript rows (convergence-wait; derived deliverables card excluded by scoping)',
      ).toHaveCount(1, { timeout: 15_000 })
    } finally {
      sse.close()
    }
  } finally {
    host.close()
  }
})
