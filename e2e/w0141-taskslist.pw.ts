/**
 * W-0141 卡 1 验收腿：项目列写后读可见性活体（CLI 写 → 宿主面板项目节可见）。
 *
 * 被测本体（工单 §8 核心判据 = C3-(a) 缺口闭合直证）：引擎 CLI
 * `atlas tasks create`（真件 0.1.168 写 face）写项目列 → 宿主 list 探针
 * （`atlas tasks list --json --version-contract 1 --cwd <workspaceDir>`）→
 * /execution/tasks-list 路由 → connection fetchProjectTasks → controller
 * pollProjectTasks（3s 轮询壳）→ TaskListPanel 项目列分节呈现。
 *
 * 判据：
 * - **写后读可见**：CLI create 回执（task_id/revision 计数器形）→ 面板
 *   项目节 `[data-project-tasks]` 呈现同 subject（载荷透传零改写）。
 * - **D1 双义分列**：项目节源标签「项目列（CLI/TUI 共列）」+ revision
 *   计数器显文；与既有会话节（「本会话」）同屏分列互斥。
 * - **只读零操作钮**：项目节零 button（写 face 另单——勘察 Q3）。
 *
 * 环境注记（真件声明依赖）：引擎写 face 懒加载 `proper-lockfile@^4.1.2`
 * （任务锁）；coInstall 零 npm 直置故缺——本腿自仓 node_modules vendoring
 * 真件同版依赖（4.1.2 恰合声明，零网络零 mock；读 face list 零锁不受涉）。
 */
import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
import { spawnSync } from 'node:child_process'
installReclaimBarrier('w0141-taskslist')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0141 leg runs as placeholder pass (wperm conditional-arm precedent); set ATLASCODE_TGZ to the atlascode 0.1.168 tgz to exercise for real'

let app: InstalledApp | undefined
let env: W0138Handle | undefined

/** 引擎写 face 依赖 vendoring（真件声明依赖同版，仓源直拷零网络）。 */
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

/** 引擎 CLI 写 face（宿主同 env 同源：HOME/ATLAS_CONFIG_DIR + cwd=workspaceDir
 *  realpath——CT0 标准规避：trust realpath vs 键推导别名分歧，传 realpath）。 */
function writeProjectTask(env: W0138Handle, args: string[]): { stdout: string; code: number } {
  const atlasBin = join(env.installRoot, 'install', 'node_modules', '.bin', 'atlas')
  const r = spawnSync(atlasBin, ['tasks', 'create', '--json', '--version-contract', '1', '--cwd', env.workspaceDir, ...args], {
    cwd: env.workspaceDir,
    env: { ...process.env, HOME: env.homeDir, ATLAS_CONFIG_DIR: env.configDir },
    encoding: 'utf8',
    timeout: 30_000,
  })
  return { stdout: (r.stdout ?? '').trim(), code: r.status ?? -1 }
}

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0141-taskslist: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  env = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0141'), trustSeed: true, autoCapable: true })
  vendorEngineWriteDep(env.installRoot)
})

test.afterAll(async () => {
  await env?.close()
  cleanupInstalled(app)
})

test('W-0141 活体：CLI 写项目列 → 宿主面板项目节可见（写后读可见性 = C3-(a) 直证）', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(180_000)

  // 写 face：CLI create ×2（virgin revision=0 起步——预注 3 单形；--expected-revision
  // 必需形〔usage 非方括号，缺省 rc2〕；回执 = 计数器形 1→2，P40-6 顶层单
  // revision 镜像）。
  const c1 = writeProjectTask(env!, ['--subject', 'pw 活体任务甲', '--expected-revision', '0'])
  expect(c1.code, `create#1 rc=${c1.code} stdout=${c1.stdout}`).toBe(0)
  expect(JSON.parse(c1.stdout)).toMatchObject({ v: 1, task_id: '1', revision: 1, status: 'pending' })
  const c2 = writeProjectTask(env!, ['--subject', 'pw 活体任务乙', '--expected-revision', '1'])
  expect(c2.code, `create#2 rc=${c2.code} stdout=${c2.stdout}`).toBe(0)
  expect(JSON.parse(c2.stdout)).toMatchObject({ v: 1, task_id: '2', revision: 2 })

  // 读面活体：面板项目节呈现（轮询壳 3s 同拍——session 打开 + exec ready
  // 后 task-snapshot/project 双源到位）。
  await page.goto(env!.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('hello')
  await page.getByRole('button', { name: '发送' }).click()

  // 会话 id（URL 深链）——panel 挂载前置（conversation.sessionId）。
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()

  // 项目节可见 + CLI 写入任务透传（写后读可见性闭合直证）。
  await page.locator('.web-code-deliverables-title').click()
  await page.locator('[data-panel-tab="tasks"]').click()
  const project = page.locator('[data-project-tasks]')
  await expect(project, '项目节在场（CLI 写 → 面板可见）').toBeVisible({ timeout: 60_000 })
  await expect(project).toContainText('项目列（CLI/TUI 共列）') // 源标签（C3-(a) 分列显文）
  await expect(project).toContainText('pw 活体任务甲')
  await expect(project).toContainText('pw 活体任务乙')
  await expect(project).toContainText('revision 计数器 2') // D1：list revision = 计数器显文

  // D1 双义分列：会话节同屏（snapshot revision = 快照标签对侧）。
  const sessionSection = page.locator('summary', { hasText: '本会话' })
  await expect(sessionSection).toBeVisible()
  await expect(sessionSection).toContainText('快照')

  // 只读不变式（工单变更冻结项——W42 双签票 v1.0 UI 面钉形：项目节操作钮 =
  // W42 写形按迁移闭集【0.1.42 起在役】；**本会话节恒只读零写入口** = C3-(a)
  // 沿袭不变式承继此处断言；原「项目节零 button」冻结项随写 face 入役迁形）。
  const sessionDetails = page.locator('details', { hasText: '本会话工作任务' })
  expect(await sessionDetails.locator('button').count()).toBe(0)
})
