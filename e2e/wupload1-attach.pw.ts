/**
 * W-UPLOAD-1 附件面 pw 腿（工单 docs/2026-12-07-wupload1-0.1.16-ticket.md §3
 * gate 预注册第 3 测试文件；候选 tgz 时段 = 测的=发布的，ATLASWEB_TGZ 必带）。
 *
 * 腿 → 判据（工单 §3 字面）：
 * 1. picker 流：setInputFiles → chip 出现（spinner 收敛 → ready 形）→ 提交 →
 *    **wire body payload.attachments 在场断言**（request interception 直证）；
 *    收敛后 chips 清空 + 输入清空（成功清空面）；盘面 uploads/ 文件保留（§5-6）。
 * 2. paste-image 腿：ClipboardEvent(image blob) → chip 注入走上传；文本粘贴
 *    零截获（§5-10——零新 chip）；移除清空。
 * 3. remove 腿：双附件移除其一 → wire attachments 仅存者；另一移除全清。
 *    （合并于腿 1/3：腿 3 = 移除后提交 wire 只剩 ready 存者。）
 * 4. 415 错误态腿：白名单外 ext → 错误 chip 内联文案（不支持的文件类型）+
 *    重传钮在场；重试仍 415（确定性）；空文本+零 ready rels 提交零 wire 出手
 *    （守卫面）；移除清空；盘面零落件。
 * 5. **最小剖面 1 真回合腿（request 侧判据〔audit 建 3〕）**：seeded gateway
 *    shim（--cli-path 绝对路径注入 = W-WEB-1 T3 放行形）录引擎 argv——捕获
 *    收到 prompt 断言 ∋ 附件内联 fenced 块（4 反引号 + 内容针）+ 图像指引行
 *    逐字 + --resume 绑定；输入侧 wire 断言确定性（腿 1 同族）；回合输出
 *    引用作辅面（queue 排空 = 终态收敛，shim 不落转录零依赖输出面）。
 *
 * shim 形（确定性，无 LLM）：`atlas` shell 脚本——录 `printf '%s\n' "$*"` 于
 * 日志 + 发 `{"type":"result",…}` + sleep 0.8（running 可观测窗）+ exit 0
 * （runner 结算权威 = close/exit code，0 → completed）。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution, mkdtempSafe,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wupload1-attach')

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

const FENCE4 = '`'.repeat(4)

/** 1×1 PNG（真图像字节——thumb objectURL 与 /api/upload ext 判定共同可达）。 */
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

interface Shim {
  cliPath: string
  logPath: string
  cleanup(): void
}

/** seeded gateway shim：录引擎 argv 于日志（audit 建 3 request 侧判据）。 */
function makeAtlasShim(): Shim {
  const dir = mkdtempSafe('atlasweb-wupload1-shim-')
  const logPath = join(dir, 'argv.log')
  const cliPath = join(dir, 'atlas')
  writeFileSync(cliPath, [
    '#!/bin/sh',
    `printf '%s\\n' "$*" >> '${logPath}'`,
    // T0-pw：0.1.31+ createSession 前置模型契约（checkCli --version +
    // models resolve）——shim 须应答契约面（旧一行 echo rig → 503
    // modelQueryFailed）。argv 录制语义不变。
    'if [ "$1" = "--version" ]; then echo "0.1.156 (AtlasCode)"; exit 0; fi',
    'if [ "$1" = "models" ]; then',
    '  printf \'{"schemaVersion":1,"effectiveDefault":{"status":"resolved","ref":"inferfabric/fabric-lite","source":"user"},"choices":[]}\'',
    '  exit 0',
    'fi',
    `printf '%s\\n' '{"type":"result","session_id":"gw-seed-0001"}'`,
    'sleep 0.8',
    'exit 0',
    '',
  ].join('\n'), { mode: 0o755 })
  return {
    cliPath,
    logPath,
    cleanup(): void {
      try { rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
    },
  }
}

/** 上传输入夹具：临时目录里落真实文件（setInputFiles 需盘上路径）。 */
function makeInputFiles(): { dir: string; txt: string; png: string; exe: string } {
  const dir = mkdtempSafe('atlasweb-wupload1-input-')
  const txt = join(dir, 'note.txt')
  const png = join(dir, 'pic.png')
  const exe = join(dir, 'evil.exe')
  writeFileSync(txt, 'WUPLOAD1-INLINE-NEEDLE attachment body text\n', 'utf8')
  writeFileSync(png, PNG_BYTES)
  writeFileSync(exe, 'MZ fake binary', 'utf8')
  return { dir, txt, png, exe }
}

/** 执行腿共用：浏览器兑换打开 + ?session 预开短样本。 */
async function openExecutionApp(page: Page, host: ExecutionHostHandle): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
}

/** 附件面上场（upload 注入 = execution 宿主恒有；只读宿主零渲染另测于单测）。 */
async function expectAttachFace(page: Page): Promise<void> {
  await expect(page.locator('[data-exec-attach]')).toBeVisible()
  await expect(page.locator('[data-exec-file-input]')).toHaveCount(1)
}

/** chips 收敛：恰这组名、spinner 清零（全 ready）。 */
async function expectChipsReady(page: Page, names: string[]): Promise<void> {
  await expect(page.locator('[data-exec-chips]')).toBeVisible()
  for (const name of names) {
    await expect(page.locator(`[data-exec-chip="${name}"]`)).toBeVisible()
  }
  await expect(page.locator('[data-exec-chips] [data-exec-chip]')).toHaveCount(names.length)
  await expect(page.locator('.webcode-exec-chip-spinner')).toHaveCount(0, { timeout: 15_000 })
}

/** 提交收敛：turn.submit 200 → running 可观测（shim sleep 窗）→ 队列排空。 */
async function submitAndConverge(page: Page): Promise<void> {
  const responsePromise = page.waitForResponse(
    r => r.url().includes('/execution/turn.submit'),
    { timeout: 20_000 },
  )
  await page.locator('[data-exec-submit]').click()
  const response = await responsePromise
  expect(response.status(), 'turn.submit must be accepted').toBe(200)
  await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
}

// ——— 腿 1：picker 流 + wire body attachments 在场 ———

test('WUPLOAD1 ①: picker flow wires payload.attachments; success clears chips, files stay on disk', async ({ page }) => {
  test.setTimeout(120_000)
  const shim = makeAtlasShim()
  const inputs = makeInputFiles()
  const host = await launchInstalledBinExecution(installed, { cliPath: shim.cliPath })
  try {
    await openExecutionApp(page, host)
    await expectAttachFace(page)

    await page.locator('[data-exec-file-input]').setInputFiles([inputs.txt, inputs.png])
    await expectChipsReady(page, ['note.txt', 'pic.png'])
    // 形面：txt = ext 徽标；png = 缩略图（objectURL img）。
    await expect(page.locator('[data-exec-chip="note.txt"] .webcode-exec-chip-ext')).toHaveText('TXT')
    await expect(page.locator('[data-exec-chip="pic.png"] img.webcode-exec-chip-thumb')).toBeVisible()

    // wire 断言：提交体 payload.attachments 恰 ready rels（次序 = chip 序）。
    const bodies: Array<Record<string, unknown>> = []
    await page.route('**/execution/turn.submit', async route => {
      bodies.push(JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>)
      await route.continue()
    })
    await page.locator('[data-exec-input]').fill('WUPLOAD1 turn with attachments')
    await submitAndConverge(page)

    expect(bodies.length, 'exactly one turn.submit was wired').toBe(1)
    expect(bodies[0].type).toBe('turn.submit')
    const payload = bodies[0].payload as { submitId: unknown; text: unknown; attachments: unknown }
    expect(typeof payload.submitId).toBe('string')
    expect(payload.attachments, 'wire payload.attachments must carry the ready rels').toEqual([
      'uploads/note.txt', 'uploads/pic.png',
    ])

    // 成功清空面：chips 清空 + 输入清空（§5-6 失败才保留）。
    await expect(page.locator('[data-exec-chips]')).toHaveCount(0)
    await expect(page.locator('[data-exec-input]')).toHaveValue('')

    // 盘面文件保留（§5-6）+ 内容即原件。
    const noteOnDisk = join(host.workspaceDir, 'uploads', 'note.txt')
    expect(existsSync(noteOnDisk), 'uploaded file must stay on disk after submit').toBe(true)
    expect(readFileSync(noteOnDisk, 'utf8')).toContain('WUPLOAD1-INLINE-NEEDLE')
    expect(existsSync(join(host.workspaceDir, 'uploads', 'pic.png'))).toBe(true)
  } finally {
    host.close()
    shim.cleanup()
    rmSync(inputs.dir, { recursive: true, force: true })
  }
})

// ——— 腿 2：paste-image 注入 + 文本粘贴零截获 + 移除 ———

test('WUPLOAD1 ②: image paste uploads a chip; text paste untouched; remove clears', async ({ page }) => {
  test.setTimeout(60_000)
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host)
    await expectAttachFace(page)

    // image 粘贴（ClipboardEvent + DataTransfer 合成；React onPaste 根委托可达）。
    await page.locator('[data-exec-input]').evaluate(el => {
      const dt = new DataTransfer()
      const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
      dt.items.add(new File([bytes], 'shot.png', { type: 'image/png' }))
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    })
    await expectChipsReady(page, ['shot.png'])
    await expect(page.locator('[data-exec-chip="shot.png"] img.webcode-exec-chip-thumb')).toBeVisible()

    // 文本粘贴零截获（§5-10）：零新 chip（不 preventDefault，不走上传）。
    await page.locator('[data-exec-input]').evaluate(el => {
      const dt = new DataTransfer()
      dt.items.add('plain pasted text', 'text/plain')
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    })
    await page.waitForTimeout(300)
    await expect(page.locator('[data-exec-chips] [data-exec-chip]')).toHaveCount(1)

    // 移除：chip 消失 + 容器清空。
    await page.getByRole('button', { name: '移除 shot.png' }).click()
    await expect(page.locator('[data-exec-chips]')).toHaveCount(0)
  } finally {
    host.close()
  }
})

// ——— 腿 3：remove 腿——移除其一后 wire 只剩存者 ———

test('WUPLOAD1 ③: removing a chip drops it from the wired payload.attachments', async ({ page }) => {
  test.setTimeout(120_000)
  const shim = makeAtlasShim()
  const host = await launchInstalledBinExecution(installed, { cliPath: shim.cliPath })
  const inputs = makeInputFiles()
  try {
    await openExecutionApp(page, host)
    await page.locator('[data-exec-file-input]').setInputFiles([inputs.txt, inputs.png])
    await expectChipsReady(page, ['note.txt', 'pic.png'])

    // 移除其一（aria 可达名 = 移除 <name>）→ 恰存者留列。
    await page.getByRole('button', { name: '移除 note.txt' }).click()
    await expect(page.locator('[data-exec-chip="note.txt"]')).toHaveCount(0)
    await expect(page.locator('[data-exec-chip="pic.png"]')).toBeVisible()

    const bodies: Array<Record<string, unknown>> = []
    await page.route('**/execution/turn.submit', async route => {
      bodies.push(JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>)
      await route.continue()
    })
    await page.locator('[data-exec-input]').fill('WUPLOAD1 remove leg turn')
    await submitAndConverge(page)

    const payload = bodies[0].payload as { attachments: unknown }
    expect(payload.attachments, 'wire must carry only the surviving ready rel').toEqual(['uploads/pic.png'])
    await expect(page.locator('[data-exec-chips]')).toHaveCount(0)
  } finally {
    host.close()
    shim.cleanup()
    rmSync(inputs.dir, { recursive: true, force: true })
  }
})

// ——— 腿 4：415 错误态——内联文案 + 重传 + 零出手守卫 + 移除 ———

test('WUPLOAD1 ④: rejected ext shows inline error chip with retry; guarded submit stays silent; disk untouched', async ({ page }) => {
  test.setTimeout(60_000)
  const host = await launchInstalledBinExecution(installed)
  const inputs = makeInputFiles()
  try {
    await openExecutionApp(page, host)
    await page.locator('[data-exec-file-input]').setInputFiles(inputs.exe)

    // 错误 chip：内联文案（宿主 415 → 前端映射）+ 重传钮在场。
    const chip = page.locator('[data-exec-chip="evil.exe"]')
    await expect(chip).toBeVisible()
    await expect(chip.locator('[data-exec-chip-error]')).toContainText('不支持的文件类型', { timeout: 15_000 })
    await expect(chip.locator('[data-exec-chip-retry]')).toBeVisible()

    // 重试仍 415（确定性）：错误态复现（uploading 瞬态后 error 文案回场）。
    await chip.locator('[data-exec-chip-retry]').click()
    await expect(chip.locator('[data-exec-chip-error]')).toContainText('不支持的文件类型', { timeout: 15_000 })

    // 空文本 + 零 ready rels 提交 = 守卫零出手（无 turn.submit wire 请求）。
    // T0-pw 断言迁移（UI 守卫升级形）：error chip 在场时提交钮直接
    // disabled（比旧「可点但 guard 拒」更严——守卫语义等价增强），断言
    // 钮禁用 + 零 wire。
    const bodies: Array<Record<string, unknown>> = []
    await page.route('**/execution/turn.submit', async route => {
      bodies.push(JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>)
      await route.continue()
    })
    await expect(page.locator('[data-exec-submit]')).toBeDisabled()
    await page.waitForTimeout(500)
    expect(bodies.length, 'guarded submit must not wire turn.submit').toBe(0)

    // 移除清空 + 盘面零落件（白名单外件未过上传链写盘）。
    await page.getByRole('button', { name: '移除 evil.exe' }).click()
    await expect(page.locator('[data-exec-chips]')).toHaveCount(0)
    expect(existsSync(join(host.workspaceDir, 'uploads', 'evil.exe')), 'rejected ext must not land on disk').toBe(false)
  } finally {
    host.close()
    rmSync(inputs.dir, { recursive: true, force: true })
  }
})

// ——— 腿 5：最小剖面 1 真回合腿——seeded gateway request 侧判据（audit 建 3）———

test('WUPLOAD1 ⑤: seeded gateway receives the composed prompt with inline fenced block and image guidance', async ({ page }) => {
  test.setTimeout(120_000)
  const shim = makeAtlasShim()
  const dir = mkdtempSafe('atlasweb-wupload1-gate-')
  const txt = join(dir, 'gate.txt')
  const png = join(dir, 'shot.png')
  writeFileSync(txt, 'WUPLOAD1-GATE-NEEDLE inline body for the composed prompt\n', 'utf8')
  writeFileSync(png, PNG_BYTES)
  const host = await launchInstalledBinExecution(installed, { cliPath: shim.cliPath })
  try {
    await openExecutionApp(page, host)
    await page.locator('[data-exec-file-input]').setInputFiles([txt, png])
    await expectChipsReady(page, ['gate.txt', 'shot.png'])

    // 输入侧 wire 断言确定性（腿 1 同族）：attachments 恰二 rel。
    const bodies: Array<Record<string, unknown>> = []
    await page.route('**/execution/turn.submit', async route => {
      bodies.push(JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>)
      await route.continue()
    })
    await page.locator('[data-exec-input]').fill('WUPLOAD1 gateway probe turn')
    await submitAndConverge(page)
    const payload = bodies[0].payload as { attachments: unknown; text: unknown }
    expect(payload.attachments).toEqual(['uploads/gate.txt', 'uploads/shot.png'])

    // request 侧判据（audit 建 3）：shim 录得的引擎 argv ∋
    // ① --resume 绑定短样本会话；② 文本件内联 fenced 块（4 反引号 + 内容针）；
    // ③ 图像指引行逐字；④ 提交文本本体。
    const argvLog = readFileSync(shim.logPath, 'utf8')
    expect(argvLog).toContain('--resume short-0001')
    expect(argvLog).toContain('WUPLOAD1 gateway probe turn')
    expect(argvLog).toContain('用户附加了文件 `uploads/gate.txt`（位于工作区目录），内容如下：')
    expect(argvLog).toContain(`${FENCE4}txt`)
    expect(argvLog).toContain('WUPLOAD1-GATE-NEEDLE inline body for the composed prompt')
    expect(argvLog, 'image guidance line verbatim (T2 contract)').toContain(
      '用户附加了文件 `uploads/shot.png`（位于工作区目录）。请先用 Read 工具查看该文件后再回应。',
    )
    // 内联栅闭合（段尾 4 反引号）——内容含针后栅收回。
    expect(argvLog.split(FENCE4).length, 'inline fenced block opens and closes').toBeGreaterThanOrEqual(3)
  } finally {
    host.close()
    shim.cleanup()
    rmSync(dir, { recursive: true, force: true })
  }
})
