/**
 * W-0144 卡 4 验收腿：CE2 task_execution 宿主腿活体（真引擎 0.1.170 五旗标
 * launch 臂全链 × 查询面 × UI 关联区）。
 *
 * 被测本体：UI 执行钮 → POST task-execution-launch 意图 → 回合提交 → 宿主
 * launch 臂（execution_id/turn_id randomUUID + 五旗标 + trust 门前置）→ 真
 * 0.1.170 引擎绑定认领（claimTask CAS）→ task_execution 事件族 → 查询面
 * CLI 代调轮询 → TaskListPanel 执行关联区（三元组呈现）。
 *
 * 判据（AC 对表——F4 卡 4 令）：
 * - AC-1：launch 臂活体（意图→五旗标 spawn→引擎认领→执行记录 owner=execution_id
 *   ——关联区呈现 = 查询面回读链证；launch 臂缺席则零记录零区）。
 * - AC-3/AC-7：回合完成 → 关联区 status=completed + result final_status 观测
 *   显文（执行完成）+ 列计数器 revision_after。
 * - AC-2：查询面 = 宿主 CLI 代调（关联区数据源——非直读记录文件）。
 * - AC-4：三元组呈现（data-task-execution-id / data-task-execution-turn 属性
 *   ——宿主预派值 ↔ 引擎回带逐字核对后投影）。
 * - AC-5：CAS 烧（面板 stale revision）→ launch 失败显文「已被其他操作更新」
 *   在屏 + 引擎零模型请求；trust_required 显文形（revoke 后执行钮 →「尚未授信」
 *   在屏 + 引擎零 spawn——mock 计数 0 直证）。
 * - install 布局件（陷阱 0.5）：harness coInstall 补 npm install 依赖树——
 *   引擎 tasks storage 懒 require 全形。
 */
import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { requireCandidateTgz, installTgz, cleanupInstalled, type InstalledApp } from './fixtures/installedApp'
import { requireAtlascodeTgz, startW0138Env, type W0138Handle } from './fixtures/w0138Harness'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('w0144-taskexec')

const codeTgz = requireAtlascodeTgz()
const SKIP_REASON = 'ATLASCODE_TGZ not set — w0144 leg runs as placeholder pass; set ATLASCODE_TGZ to the atlascode 0.1.170 tgz to exercise for real'

let app: InstalledApp | undefined
let envFull: W0138Handle & { installRoot: string } | undefined
let envCas: W0138Handle & { installRoot: string } | undefined
let envTrust: W0138Handle & { installRoot: string } | undefined

test.beforeAll(async () => {
  if (!codeTgz) { process.stderr.write(`w0144-taskexec: ${SKIP_REASON}\n`); return }
  const webTgz = requireCandidateTgz()
  app = installTgz(webTgz)
  envFull = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0144-full'), trustSeed: true })
  envCas = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0144-cas'), trustSeed: true })
  envTrust = await startW0138Env({ webTgz, codeTgz: codeTgz!, markerPath: join(app.installDir, 'marker-w0144-trust'), trustSeed: true })
})

test.afterAll(async () => {
  await envFull?.close()
  await envCas?.close()
  await envTrust?.close()
  cleanupInstalled(app)
})

/** 引擎 CLI（宿主同 env 同源——w0141 先例形；install 布局件）。 */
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

function seedTask(env: W0138Handle & { installRoot: string }, subject: string): { taskId: string; revision: number } {
  const r = cli(env, ['tasks', 'create', '--json', '--version-contract', '1', '--cwd', env.workspaceDir, '--expected-revision', '0', `--subject=${subject}`])
  expect(r.code, `tasks create: ${r.stdout} ${r.stderr}`).toBe(0)
  const parsed = JSON.parse(r.stdout) as { task_id: string; revision: number }
  return { taskId: parsed.task_id, revision: parsed.revision }
}

function mockRequestCount(env: W0138Handle & { installRoot: string }): number {
  try {
    const raw = readFileSync(env.mockCountFile, 'utf8').trim()
    return raw === '' ? 0 : raw.split('\n').length
  } catch { return 0 }
}

async function openPanel(page: import('@playwright/test').Page, env: W0138Handle & { installRoot: string }): Promise<void> {
  await page.goto(env.redeemUrl)
  await page.getByRole('textbox', { name: '首条消息' }).fill('hello')
  await page.getByRole('button', { name: '发送' }).click()
  await expect.poll(() => {
    const m = page.url().match(/[?&]session=([^&]+)/)
    return m ? decodeURIComponent(m[1]!) : null
  }, { timeout: 30_000 }).toBeTruthy()
  // 项目节就绪（w0142 先例形）。
  await page.locator('.web-code-deliverables-title').click()
  await page.locator('[data-panel-tab="tasks"]').click()
  await expect(page.locator('[data-project-tasks]'), '项目节在场').toBeVisible({ timeout: 60_000 })
}

test('AC-1/3/7 全链：执行钮 → 真引擎认领 → 关联区三元组在屏 + final_status 观测显文', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envFull!
  const seeded = seedTask(env, 'CE2 活体任务')
  expect(seeded.revision).toBe(1)

  await openPanel(page, env)
  // 面板轮询呈现任务行（3s 壳）→ 执行钮（expectedRevision = 面板列计数器现值）。
  const start = page.locator(`[data-task-exec-start="${seeded.taskId}"]`)
  await expect(start, '任务行执行钮呈现（列计数器轮询刷新）').toBeVisible({ timeout: 30_000 })
  const countBefore = mockRequestCount(env)
  await start.click()

  // UI 链：意图 POST → 回合提交（execution.submit「执行任务 #id」）→ 宿主
  // launch 臂五旗标 spawn 真 0.1.170 → claimTask CAS 绑定 → mock 回合跑完。
  // 回合完成判据 = 发送后新回合终局（模型回复「done」在屏——mock 确定性文本）。
  await expect(page.getByText('执行任务 #' + seeded.taskId), '回合提交在屏（转录）').toBeVisible({ timeout: 30_000 })

  // 查询面轮询收敛（3s 壳）→ 关联区三元组呈现（AC-1 链证 + AC-4 呈现形）。
  const note = page.locator('[data-task-execution]')
  await expect(note, '执行关联区呈现（查询面 CLI 代调回读）').toBeVisible({ timeout: 90_000 })
  const execId = await page.locator('[data-task-execution-id]').getAttribute('data-task-execution-id')
  expect(execId, 'execution_id uuid 形（宿主生成活体）').toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  const turnId = await page.locator('[data-task-execution-turn]').getAttribute('data-task-execution-turn')
  expect(turnId, 'turn_id uuid 形（案 A 逐字回带投影）').toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  expect(execId).not.toBe(turnId)
  await expect(page.locator('[data-task-execution-id]'), 'status=completed（AC-3 回合终态）').toHaveAttribute('data-task-execution-status', 'completed')
  await expect(note, 'final_status 观测显文（AC-7 四字段投影——执行完成）').toContainText('执行完成')
  await expect(note, 'revision_after 观测值（列计数器）').toContainText('列计数器')

  // 引擎真 spawn 活体旁证：mock 模型请求数 ≥1（launch 臂真实走通模型面）。
  expect(mockRequestCount(env), '引擎 mock 请求数 ≥1（真 spawn）').toBeGreaterThanOrEqual(countBefore + 1)

  // CLI 查询面独立复核（AC-2 宿主同款代调形——执行记录 owner=execution_id）。
  const get = cli(env, ['tasks', 'executions', 'get', execId!, '--json', '--version-contract', '1', '--cwd', env.workspaceDir])
  expect(get.code).toBe(0)
  const rec = JSON.parse(get.stdout) as { execution?: { owner?: string; task_id?: string; turn_id?: string } }
  expect(rec.execution?.owner, 'owner ≡ execution_id（CAS 绑定——引擎执行记录）').toBe(execId)
  expect(rec.execution?.task_id).toBe(seeded.taskId)
  expect(rec.execution?.turn_id).toBe(turnId)
})

test('AC-5 CAS 烧：面板 stale revision → launch 失败显文「已被其他操作更新」+ 引擎零模型请求', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envCas!
  const seeded = seedTask(env, 'CE2 CAS 烧任务')
  await openPanel(page, env)
  const start = page.locator(`[data-task-exec-start="${seeded.taskId}"]`)
  await expect(start).toBeVisible({ timeout: 30_000 })

  // CLI update 推进列计数器（面板 stale 窗——3s 轮询刷新前点击）。
  const up = cli(env, ['tasks', 'update', '--json', '--version-contract', '1', '--cwd', env.workspaceDir,
    '--task-id', seeded.taskId, '--expected-revision', String(seeded.revision), '--status=in_progress'])
  expect(up.code, `update: ${up.stdout} ${up.stderr}`).toBe(0)
  const countBefore = mockRequestCount(env)
  await start.click() // 面板 revision 仍 = seeded.revision（stale）→ 意图 CAS 烧

  // launch 失败显文（卡 3 face 正典——409 同族语气）在屏。
  await expect(page.getByRole('alert'), 'launch 失败显文（taskExecutionLaunchFailed:revision_conflict → face）')
    .toContainText('已被其他操作更新', { timeout: 60_000 })
  // 引擎零模型请求（launch 失败早亡——绑定败于首 drain 前）。
  expect(mockRequestCount(env), '引擎零模型请求（launch 失败）').toBe(countBefore)
})

test('AC-5 trust_required 显文形：revoke 后执行钮 →「尚未授信」在屏 + 引擎零 spawn', async ({ page }) => {
  test.skip(!codeTgz, SKIP_REASON)
  test.setTimeout(300_000)
  const env = envTrust!
  const seeded = seedTask(env, 'CE2 trust 显文任务')
  await openPanel(page, env)
  // revoke（trust 门撤——执行记录面 scope_denied 形亦随之；引擎写面同门）。
  const wsId = JSON.parse(cli(env, ['permissions', 'trust', 'status', '--json', '--version-contract', '1', '--cwd', env.workspaceDir]).stdout) as { workspace_id: string; revision: number }
  const rev = cli(env, ['permissions', 'trust', 'revoke', '--json', '--version-contract', '1', '--cwd', env.workspaceDir,
    '--workspace-id', wsId.workspace_id, '--expected-revision', String(wsId.revision), '--operation-id', crypto.randomUUID()])
  expect(rev.code, `revoke: ${rev.stdout} ${rev.stderr}`).toBe(0)

  const start = page.locator(`[data-task-exec-start="${seeded.taskId}"]`)
  await expect(start).toBeVisible({ timeout: 30_000 })
  const countBefore = mockRequestCount(env)
  await start.click()

  // trust 门前置分立显文（卡 1 正典——trust_required）在屏。
  await expect(page.getByRole('alert'), 'trust_required 显文（裁定③ 显文形）').toContainText('尚未授信', { timeout: 60_000 })
  // 引擎零 spawn（preflight fail-closed 零外呼——mock 计数不变）。
  expect(mockRequestCount(env), '引擎零 spawn（trust 前置 fail-closed）').toBe(countBefore)
})
