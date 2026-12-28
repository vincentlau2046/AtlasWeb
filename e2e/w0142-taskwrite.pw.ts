/**
 * W-0142 卡 1 验收腿：任务写 face 活体（UI 写 → CLI list 可见——写后读反向
 * 闭合 = W41 读直证的成环直证）。
 *
 * 被测本体（工单 pw 活体核心判据）：面板「新建任务」表单 → 宿主
 * POST /execution/tasks-create → taskWriteProbe argv 数组 → 引擎 CLI
 * `atlas tasks create`（真件 0.1.168 写 face）→ 项目列持久 → **CLI
 * `atlas tasks list` 独立回读可见**（不经宿主面的第二读路径——写后读双向
 * 环）+ 迁移活体（开始 → CLI in_progress）。
 *
 * 判据（SDD 放行用例 T1/T5 子集——全量 T1-T5 由宿主域 bun 腿承载）：
 * - UI 创建 → CLI list 独立可见（写后读反向闭合）。
 * - 迁移闭集宿主承载（CT-08）：面板开始（pending→in_progress）→ CLI in_progress。
 * - argv 安全面活体：中文 subject 全链零损（T5 子集）。
 *
 * 环境注记：引擎写 face 懒加载 proper-lockfile（声明依赖 ^4.1.2）——coInstall
 * 零 npm 直置故缺，本腿仓源 vendoring 同版（w0141 腿同形；读 face 零锁无涉）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0142-taskwrite')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0142 leg runs as placeholder pass (wperm conditional-arm precedent); set ATLASCODE_TGZ to the atlascode 0.1.168 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

/** 引擎写 face 依赖 vendoring（真件声明依赖同版，仓源直拷零网络——w0141 腿同形）。 */
function vendorEngineWriteDep(installRoot: string): void {
  const nm = join(installRoot, 'install', 'node_modules')
  for (const pkg of ['proper-lockfile', 'graceful-fs', 'retry', 'signal-exit']) {
    const src = join(process.cwd(), 'node_modules', pkg)
    const dest = join(nm, pkg)
    if (!existsSync(src)) throw new Error(`vendoring source missing: ${pkg}`)
    if (!existsSync(dest)) {
      mkdirSync(dest, { recursive: true })
      cpSync(src, dest, { recursive: true })
    }
  }
}

/** 独立 CLI 回读（不经宿主面的第二读路径——写后读反向闭合判据）。 */
function cliList(env: W0138Handle): { stdout: string; code: number } {
  const atlasBin = join(env.installRoot, 'install', 'node_modules', '.bin', 'atlas')
  const r = spawnSync(atlasBin, ['tasks', 'list', '--json', '--version-contract', '1', '--cwd', env.workspaceDir], {
    cwd: env.workspaceDir,
    env: { ...process.env, HOME: env.homeDir, ATLAS_CONFIG_DIR: env.configDir },
    encoding: 'utf8',
    timeout: 30_000,
  })
  return { stdout: (r.stdout ?? '').trim(), code: r.status ?? -1 }
}

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0142-taskwrite: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0142'), trustSeed: true, autoCapable: true })
  vendorEngineWriteDep(env.installRoot)
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

test('W-0142 活体：UI 写 → CLI list 可见（写后读反向闭合）+ 迁移宿主承载（CT-08）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(240_000)
  await page.goto(env!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('hello')
  await page.getByRole('button', { name: '发送' }).click()

  // 会话 id（URL 深链——面板挂载前置）。
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()

  // 项目节就绪（virgin 写形——空列表「新建任务」入口）。
  await page.locator('.web-code-deliverables-title').click()
  await page.locator('[data-panel-tab="tasks"]').click()
  const project = page.locator('[data-project-tasks]')
  await expect(project, '项目节在场（virgin 写形）').toBeVisible({ timeout: 60_000 })
  const newBtn = page.locator('[data-project-new]')
  await expect(newBtn, '空列表「新建任务」入口（SDD 有权空列直建）').toBeVisible({ timeout: 30_000 })

  // UI 写：新建表单（中文 subject——argv 安全面活体 T5 子集）→ 提交。
  await newBtn.click()
  const subjectInput = page.locator('[data-form-field="subject"]')
  await expect(subjectInput).toBeVisible()
  await subjectInput.fill('pw 写活体任务')
  await page.locator('[data-form-submit]').click()

  // 面板回读收敛：busy → 列表呈现新任务（controller 回读纪律——凡已发起写入都回读）。
  const created = page.locator('[data-project-tasks]').getByText('pw 写活体任务')
  await expect(created, '面板回读呈现新任务').toBeVisible({ timeout: 30_000 })

  // **写后读反向闭合**：独立 CLI list（不经宿主面）可见 = 引擎持久实证。
  await expect.poll(() => {
    const list = cliList(env!)
    return list.code === 0 && list.stdout.includes('pw 写活体任务')
  }, { timeout: 30_000, message: 'CLI list 独立回读可见（写后读反向闭合直证）' }).toBe(true)

  // 迁移宿主承载（CT-08）：面板开始（pending→in_progress，开始直行零确认）→ CLI in_progress。
  await page.locator('[data-task-action="start"][data-task-id]').first().click()
  await expect.poll(() => {
    const list = cliList(env!)
    if (list.code !== 0) return false
    try {
      const parsed = JSON.parse(list.stdout) as { tasks?: Array<{ status?: string; subject?: string }> }
      return parsed.tasks?.some(t => t.subject === 'pw 写活体任务' && t.status === 'in_progress') === true
    } catch { return false }
  }, { timeout: 30_000, message: 'CLI list in_progress（迁移闭集宿主承载——CT-08）' }).toBe(true)
})
