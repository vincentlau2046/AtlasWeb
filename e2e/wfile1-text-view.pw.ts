/**
 * W-FILE-1 pw 腿（工单 docs/2026-12-07-wfile1-0.1.14-ticket.md §3，0.1.14 波）
 * ——T1 文本查看面真候选件端到端。openFile 装配 = execution ∧ workspace 可解析
 * （只读宿主缺省 fail-closed）→ 腿走 exec 宿主（wdlv1 L3 种子形：workspace
 * 文件 + 转录平铺 scopeDir + per-test 独立 redeem，禁跨 test 复兑）。
 *
 * 面适配披露（T0-pw 2026-12-21）：直推波把 FileTextDialog 换成原生 <dialog>
 * WorkspacePreview（aria-label=文件预览；dialog role 隐式无属性——旧
 * [role="dialog"] 属性选择器零命中 = F1-F3 双轮 10.3s 稳定红根因）；行锚
 * 语义 = CodeMirror scrollIntoView（无 data-line/微高亮类）；IMAGE_EXTENSIONS
 * no-op 白名单退场（图锚直开预览，renderer aria-disabled 谓词随约定耦合
 * 同步撤除）。判据本体逐腿保留（见各腿注）。
 * F1 settled 文本链接（:N 行缀）→ 文件预览面：内容在屏 + 行锚滚动定位
 *    （CM6 视口虚拟化——目标行元素在屏 = scrollIntoView 真定位）。
 * F2 图片族 anchor 直开预览（图像面 img 真渲染）——同 session 文本链接
 *    对照组（双锚同面一致性；旧 no-op 判据前提随白名单退场过时）。
 * F3 Esc/close 关闭 + 焦点还原触发钮（ImageLightbox 家族镜像；close 钮
 *    autoFocus 初焦；焦点还原 = 原生 showModal/close 语义——产品侧 dismiss
 *    先 element.close() 后卸载，防焦点落 body）。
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
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wfile1-text-view')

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

test('F1: settled 文本链接 → 文件预览面（内容 + 行锚滚动定位）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0001', '详见 [报告](report/notes.md:117)。')
    await openExecApp(page, host, 'text-0001')
    const opener = page.getByRole('button', { name: '报告' })
    await expect(opener).toBeVisible({ timeout: 20_000 })
    await opener.click()
    // 面适配披露（T0-pw 2026-12-21）：直推波把 FileTextDialog 换成原生
    // <dialog> WorkspacePreview（aria-label=文件预览；dialog role 为隐式
    // ARIA、无 role 属性——旧 [role="dialog"] 属性选择器零命中 = F1-F3
    // 双轮 10.3s 稳定红根因；行锚语义 = CodeMirror scrollIntoView 定位，
    // 无 data-line/微高亮类）。判据本体保留：内容面真渲染 + 行锚真定位
    // （CM6 视口虚拟化——目标行元素在屏 = 滚动定位真发生）+ 关闭/焦点族。
    const dialog = page.locator('dialog[aria-label="文件预览"][open]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    await expect(dialog.locator('header')).toContainText('report/notes.md')
    // 内容面：目标行文本在屏（fetch → text → CodeMirror 行渲染）。117/120
    // 行远超视口——CM6 虚拟视口下该行元素存在且可见 = scrollIntoView 真
    // 定位（行锚判据新面等价形）。
    await expect(dialog.getByText('QUAHOG-TEXT-NEEDLE-117: anchored target line')).toBeVisible({ timeout: 10_000 })
  } finally {
    host.close()
  }
})

test('F2: 图片族 anchor 直开预览（图像面）——同 session 文本链接对照组', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0002', '图见 [图片锚](report/pic.png)；文见 [笔记](report/notes.md)。')
    writeFileSync(join(host.workspaceDir, 'report', 'pic.png'), PNG_1X1)
    await openExecApp(page, host, 'text-0002')
    // 面适配披露（T0-pw 2026-12-21）：IMAGE_EXTENSIONS no-op 白名单随直推
    // 波退场（WorkspacePreview 原生图像支持——缩放面）——图锚与文本锚同面
    // 直开预览；renderer aria-disabled 谓词随约定耦合同步撤除（F4 同批
    // refit），旧「图锚 no-op」判据前提随之过时。
    const imgAnchor = page.getByRole('button', { name: '图片锚' })
    await expect(imgAnchor).toBeVisible({ timeout: 20_000 })
    await imgAnchor.click()
    const dialog = page.locator('dialog[aria-label="文件预览"][open]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    await expect(dialog.locator('header')).toContainText('report/pic.png')
    // 图像面：img 真渲染（alt = path；1×1 PNG 解码零 error 面）。
    await expect(dialog.locator('img[alt="report/pic.png"]')).toBeAttached({ timeout: 10_000 })
    await expect(dialog.locator('[class*="previewError"], [role="alert"]')).toHaveCount(0)
    // 对照组：文本链接同面直开（双锚一致性）。modal top-layer 遮罩拦页内
    // 指针——先 Esc 关图像预览再点（F3 已证 Esc 关闭 + 焦点还原）。
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.getByRole('button', { name: '笔记' }).click()
    const textDialog = page.locator('dialog[aria-label="文件预览"][open]')
    await expect(textDialog).toBeVisible({ timeout: 10_000 })
    await expect(textDialog.locator('header')).toContainText('report/notes.md')
  } finally {
    host.close()
  }
})

test('F3: 文件预览 Esc/close 关闭 + 焦点还原触发钮（close 钮初焦）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0003', '笔记在 [笔记](report/notes.md)。')
    await openExecApp(page, host, 'text-0003')
    const opener = page.getByRole('button', { name: '笔记' })
    await expect(opener).toBeVisible({ timeout: 20_000 })
    await opener.click()
    const dialog = page.locator('dialog[aria-label="文件预览"][open]')
    await expect(dialog).toBeVisible({ timeout: 10_000 })
    // close 钮初焦（autoFocus 在源；家族镜像：ImageLightbox 同形）。
    const closeButton = dialog.getByRole('button', { name: '关闭' })
    await expect(closeButton).toBeFocused()
    // Esc 关（原生 dialog cancel → preventDefault + close()）+ 焦点还原
    // （原生 showModal/close 焦点语义）。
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

test('F4: 图像/文本锚同面零误报——aria-disabled 图像谓词退场（焦点行为不变钉）', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    seedNotesAndTranscript(host, 'text-0004', '图见 [图片锚](report/pic.png)；文见 [笔记](report/notes.md)。')
    writeFileSync(join(host.workspaceDir, 'report', 'pic.png'), PNG_1X1)
    await openExecApp(page, host, 'text-0004')
    const imgAnchor = page.getByRole('button', { name: '图片锚' })
    await expect(imgAnchor).toBeVisible({ timeout: 20_000 })
    // 面适配披露（T0-pw 2026-12-21）：IMAGE_EXTENSIONS no-op 白名单退场
    // （WorkspacePreview 原生图像支持）→ renderer 图像 aria-disabled 谓词
    // 随约定耦合同步撤除——诚实播报新形 = 零误报（锚可点直开预览，禁用
    // 播报反成 a11y 谎报）。
    await expect(imgAnchor).not.toHaveAttribute('aria-disabled')
    // 文本锚同面零标记（双锚一致性）。
    const textAnchor = page.getByRole('button', { name: '笔记' })
    await expect(textAnchor).toBeVisible()
    await expect(textAnchor).not.toHaveAttribute('aria-disabled')
    // 焦点行为不变钉（T2 语义存续）：锚可聚焦可达。
    await imgAnchor.focus()
    await expect(imgAnchor).toBeFocused()
  } finally {
    host.close()
  }
})
