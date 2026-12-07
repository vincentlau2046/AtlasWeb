/**
 * W-FILE-1 pw 腿（工单 docs/2026-12-07-wfile1-0.1.14-ticket.md §3，0.1.14 波）
 * ——T1 文本查看面真候选件端到端。openFile 装配 = execution ∧ workspace 可解析
 * （只读宿主缺省 fail-closed）→ 腿走 exec 宿主（wdlv1 L3 种子形：workspace
 * 文件 + 转录平铺 scopeDir + per-test 独立 redeem，禁跨 test 复兑）。
 *
 * F1 settled 文本链接（:N 行缀）→ FileTextDialog：aria-label 面 + 行文本
 *    在屏 + 行锚微高亮行（target 行独携类，邻行无类——CSS module 局名持久）。
 * F2 图片族 anchor 点击 no-op：openFile memo IMAGE_EXTENSIONS 旁路（图面归
 *    W-DLV-1 L3 lightbox）——同 session 文本链接对照组击穿「点击失效」假阳。
 * F3 Esc/close 关闭 + 焦点还原触发钮（ImageLightbox 家族镜像；close 钮初焦）。
 *
 * 全部正断言走已安装包 `.bin/atlasweb`（ATLASWEB_TGZ，Node 运行、PATH 剥 bun），
 * 禁源码宿主回退。报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution, makeMessage,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'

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

/** exec 宿主开法（桌面；wdlv1 openExecApp 同形）。 */
async function openExecApp(page: Page, host: ExecutionHostHandle, sessionId?: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?workspace=${host.workspaceId}${sessionId === undefined ? '' : `&session=${sessionId}`}`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
}

/**
 * 种子：workspace 内 report/notes.md（120 行垫高——行锚 scrollIntoView 有
 * 实事可做，非恒视口顶）+ 转录 transcriptId（assistant 文本携链接消息）。
 * 行缀 :117 → parseFileLink {path, line}（裸相对路径 file link，L3 同族）。
 */
function seedNotesAndTranscript(host: ExecutionHostHandle, transcriptId: string, messageText: string): void {
  mkdirSync(join(host.workspaceDir, 'report'), { recursive: true })
  const notes: string[] = []
  for (let i = 1; i <= 120; i++) notes.push(`notes line ${i} of the seeded report`)
  notes[116] = 'QUAHOG-TEXT-NEEDLE-117: anchored target line'
  writeFileSync(join(host.workspaceDir, 'report', 'notes.md'), `${notes.join('\n')}\n`)
  const lines = [
    `${JSON.stringify({ type: 'custom-title', sessionId: transcriptId, customTitle: 'Text view leg session' })}\n`,
    makeMessage({ uuid: 't001', role: 'user', text: '给我看报告。' }, null, transcriptId, '2026-12-07T10:00:00.000Z'),
    makeMessage({ uuid: 't002', role: 'assistant', text: messageText }, 't001', transcriptId, '2026-12-07T10:00:01.000Z'),
  ]
  writeFileSync(join(host.scopeDir, `${transcriptId}.jsonl`), lines.join(''), 'utf8')
}

test('F1: settled 文本链接 → FileTextDialog（内容 + 行锚微高亮行）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0001', '详见 [报告](report/notes.md:117)。')
    await openExecApp(page, host, 'text-0001')
    const opener = page.getByRole('button', { name: '报告' })
    await expect(opener).toBeVisible({ timeout: 20_000 })
    await opener.click()
    const dialog = page.locator('[role="dialog"]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    await expect(dialog).toHaveAttribute('aria-label', 'File text: report/notes.md')
    // 内容面：目标行文本在屏（fetch → text → 行渲染）。
    await expect(dialog.getByText('QUAHOG-TEXT-NEEDLE-117: anchored target line')).toBeVisible()
    // 行锚：117 行独携微高亮类（css.lineTarget——CSS module 生成名含局名），
    // 邻行 className 缺省（React undefined 不落属性）。
    await expect(dialog.locator('[data-line="117"]')).toHaveAttribute('class', /.+/)
    await expect(dialog.locator('[data-line="116"]')).not.toHaveAttribute('class')
  } finally {
    host.close()
  }
})

test('F2: 图片族 anchor 点击 no-op——零对话框挂起（同 session 文本链接对照组）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0002', '图见 [图片锚](report/pic.png)；文见 [笔记](report/notes.md)。')
    writeFileSync(join(host.workspaceDir, 'report', 'pic.png'), PNG_1X1)
    await openExecApp(page, host, 'text-0002')
    // 图族 anchor（classifyLinkPath image 分支——HoverCard 预览包裹，锚本体
    // 仍是 fileMention 钮）。openFile memo IMAGE_EXTENSIONS → no-op。
    const imgAnchor = page.getByRole('button', { name: '图片锚' })
    await expect(imgAnchor).toBeVisible({ timeout: 20_000 })
    // W-MAINT-1 T2 后图锚 aria-disabled=true——Playwright actionability 把
    // aria-disabled 视作 not enabled，普通 click 会挂到超时。T2 语义钉 =
    // aria-disabled 仅声明语义、不移除点击（no-op 本形，真浏览器可点），
    // 故 force 绕 enabled 闸、仍走真实指针事件路径验证 no-op 面。
    await imgAnchor.click({ force: true })
    await expect(page.locator('[role="dialog"]')).toHaveCount(0)
    // 对照组：同 session 文本链接照常开框——no-op 判定非「点击失效」假阳。
    await page.getByRole('button', { name: '笔记' }).click()
    const dialog = page.locator('[role="dialog"]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    await expect(dialog).toHaveAttribute('aria-label', 'File text: report/notes.md')
  } finally {
    host.close()
  }
})

test('F3: FileTextDialog Esc/close 关闭 + 焦点还原触发钮（close 钮初焦）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0003', '笔记在 [笔记](report/notes.md)。')
    await openExecApp(page, host, 'text-0003')
    const opener = page.getByRole('button', { name: '笔记' })
    await expect(opener).toBeVisible({ timeout: 20_000 })
    await opener.click()
    const dialog = page.locator('[role="dialog"]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    // close 钮初焦（家族镜像：ImageLightbox 同形）。
    const closeButton = dialog.getByRole('button', { name: 'Close' })
    await expect(closeButton).toBeFocused()
    // Esc 关 + 焦点还原。
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
    // 第二开法：close 钮点击关 + 焦点还原（同族两路关闭面）。
    await opener.click()
    await expect(dialog).toBeVisible()
    await closeButton.click()
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
  } finally {
    host.close()
  }
})

test('F4: 图像族锚 aria-disabled 诚实播报——文本锚无标记（W-MAINT-1 T2 attribute 面）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0004', '图见 [图片锚](report/pic.png)；文见 [笔记](report/notes.md)。')
    writeFileSync(join(host.workspaceDir, 'report', 'pic.png'), PNG_1X1)
    await openExecApp(page, host, 'text-0004')
    const imgAnchor = page.getByRole('button', { name: '图片锚' })
    await expect(imgAnchor).toBeVisible({ timeout: 20_000 })
    // T2（工单 v1.2 §2）：图像族 no-op 锚 aria-disabled=true 诚实播报；
    // 语义钉 = 不移除焦点/点击（非 disabled 属性，超范围禁用）。
    await expect(imgAnchor).toHaveAttribute('aria-disabled', 'true')
    // 文本锚（openFile 可执行面）零标记（谓词 = classifyLinkPath image 分支）。
    const textAnchor = page.getByRole('button', { name: '笔记' })
    await expect(textAnchor).toBeVisible()
    await expect(textAnchor).not.toHaveAttribute('aria-disabled', 'true')
    // 焦点行为不变钉：图锚仍可聚焦（aria-disabled ≠ disabled）。
    await imgAnchor.focus()
    await expect(imgAnchor).toBeFocused()
  } finally {
    host.close()
  }
})
