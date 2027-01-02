/**
 * W1 wtrust1 个人模式信任腿族（PW；04 工单 v1.3 + 预注册 2026-12-21 修正案
 * ——9 腿 → 7 腿修正 + 本波 real-form 重录再修正，见文件尾「腿账与裁定」）。
 *
 * 面：真实 0.1.157 trust 命令面（A 卡 fcb45dcf 判定单 real-form，live 实证）
 * ——样本 shim 已退役测试专用（F4 派单：生产零假数据），本文件零 shim 依赖：
 * trust 状态断言一律读**真实配置根**——personal 模式 host 子进程
 * ATLAS_CONFIG_DIR = <data>/roots/<key(boot-ws)>/cfg（每 workdir 独立配置根，
 * run2 实勘），即 `personalPaths(dataDir, bootWs).cfgDir + '/.atlas.json'`。
 *
 * 环境：launchInstalledBinPersonal（隔离 HOME + mock 模型种子 + PATH 前插仓内
 * node_modules/.bin——引擎与 trust CLI 同源 = carrier pin 0.1.157 实际启动面）
 * + 预置 ~/.atlasweb/workspaces.json 最近列表（decoy 首项 = boot 工作区，
 * candidate 次项 = 切换候选；两步入口：菜单最近行 → 三选对话框，原生 picker
 * e2e 不可驱 = 手动双端验收，预注册修正案在案）。
 *
 * 首跑勘误在案（2026-12-21）：①行点击收敛 dialog.project-menu[open] 域内 +
 * decoy 首项；②personalMode argv 面严格 → 旧引擎经 PATH 前插（envPath）；
 * ③trust 配置根 = boot 实例 data cfg（非 ~/.atlas）→ 预置信任态走
 * ~/.atlas/.atlas.json + copyPersonalConfig 随拷（本波产品修，RED→GREEN 在案）。
 *
 * 判别力：信任面 UI/宿主全链对 0.1.37 锚件（无 trust 对话框）RED；对本波
 * 候选件 GREEN；trust 文件断言对任何伪造写（缺真实 CLI 落盘）RED。
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import {
  cleanupInstalled,
  installTgz,
  launchInstalledBinPersonal,
  makeMessage,
  mkdtempSafe,
  requireCandidateTgz,
  type InstalledApp,
  type PersonalBinHandle,
} from './fixtures/installedApp'
// 监督器同一派生函数（wstart1 桥同例：e2e → 产品 src 单向引用，零反向）。
import { personalPaths } from '../packages/web-host/src/personalMode'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wtrust1')

const PONG_PROMPT = 'Reply with exactly the single word PONG and nothing else.'

let installed: InstalledApp
test.beforeAll(() => { installed = installTgz(requireCandidateTgz()) })
test.afterAll(() => { if (installed) cleanupInstalled(installed) })

test('项目聚合：分组读取真实转录，跨项目打开指定会话', async ({ page }) => {
  const env = await personalTrustEnv()
  try {
    const dataDir = join(env.home, '.atlasweb')
    const seed = (workspace: string, id: string, title: string) => {
      const { scopeDir } = personalPaths(dataDir, workspace)
      mkdirSync(scopeDir, { recursive: true })
      writeFileSync(join(scopeDir, id + '.jsonl'), [
        JSON.stringify({ type: 'custom-title', sessionId: id, customTitle: title }) + '\n',
        makeMessage({ uuid: id + '-message', role: 'user', text: title }, null, id, '2027-01-01T01:00:00.000Z'),
      ].join(''))
    }
    seed(env.decoy, 'project-first', '项目甲审核')
    seed(env.canonical, 'project-second', '项目乙回归')
    await page.setViewportSize({ width: 1440, height: 860 })
    await page.goto(env.handle.redeemUrl)
    const bootOrigin = new URL(page.url()).origin
    const current = page.locator('[data-project-group="current"]')
    const recent = page.locator('[data-project-group="recent"]').filter({ hasText: basename(env.canonical) })
    await expect(current.locator('[data-session-id="project-first"]')).toBeVisible()
    await expect(current.getByText('项目乙回归')).toHaveCount(0)
    await recent.locator('summary').click()
    const target = recent.locator('[data-project-session="project-second"]')
    await expect(target).toBeVisible()
    await expect(recent.getByText('项目甲审核')).toHaveCount(0)
    // The host accepts only a registered project, even when the browser knows another path.
    const denied = await page.evaluate(async path => fetch('/api/projects', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sessions', path }),
    }).then(response => response.status), env.home)
    expect(denied).toBe(400)
    await target.press('Enter')
    await expect(page.locator('[data-trust-dialog]')).toBeVisible()
    await expect(page.locator('[data-trust-open-only]')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(target).toBeFocused()
    expect(new URL(page.url()).origin).toBe(bootOrigin)
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-trust-open-only]')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => new URL(page.url()).origin, { timeout: 30000 }).not.toBe(bootOrigin)
    await expect(page.locator('[data-transcript]')).toContainText('项目乙回归', { timeout: 30000 })
    await expect(page.locator('[data-transcript]')).not.toContainText('项目甲审核')
    expect(new URL(page.url()).searchParams.get('session')).toBe('project-second')
    await page.screenshot({ path: test.info().outputPath('project-conversations.png'), animations: 'disabled' })
  } finally {
    await env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('长会话定位、跨项目往返与刷新保留原阅读位置', async ({ page }) => {
  test.setTimeout(120_000)
  const env = await personalTrustEnv()
  try {
    const dataDir = join(env.home, '.atlasweb')
    const stamp = '2027-01-01T01:00:00.000Z'
    const long = 'phase12-long-history'
    const other = 'phase12-other-project'
    const seed = (workspace: string, id: string, title: string, messages: string[]) => {
      const { scopeDir } = personalPaths(dataDir, workspace)
      mkdirSync(scopeDir, { recursive: true })
      writeFileSync(join(scopeDir, id + '.jsonl'), [
        JSON.stringify({ type: 'custom-title', sessionId: id, customTitle: title }) + '\n',
        ...messages.map((text, index) => makeMessage({ uuid: id + '-' + index, role: index % 2 ? 'assistant' : 'user', text },
          index ? id + '-' + (index - 1) : null, id, stamp)),
      ].join(''))
    }
    seed(env.decoy, long, '长会话中栏验收', Array.from({ length: 180 }, (_, index) =>
      index === 90 ? 'PHASE12-READING-NEEDLE' : '历史消息 ' + (index + 1)))
    seed(env.canonical, other, '乙项目独立历史', ['PHASE12-OTHER-PROJECT'])
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(env.handle.redeemUrl)
    const transcript = page.locator('[data-transcript]')
    const anchor = transcript.locator(`[data-message-id="${long}-90"]`)
    await page.locator(`[data-session-id="${long}"] .web-code-nav-main`).click()
    await page.keyboard.press('Control+k')
    const search = page.getByRole('textbox', { name: '搜索会话' })
    await search.fill('PHASE12-READING-NEEDLE')
    await search.press('Enter')
    await page.locator('[data-search-hit]').filter({ hasText: 'PHASE12-READING-NEEDLE' }).first().click()
    await expect(anchor).toBeInViewport()
    await transcript.evaluate(node => { node.scrollTop += 12 })
    await expect.poll(() => page.evaluate(id => sessionStorage.getItem('atlasweb:anchor:v1:main:' + id), long))
      .toContain(long + '-90')
    const input = page.locator('[data-exec-input]')
    await input.fill('甲项目未发出的补充说明')
    const openProjectSession = async (id: string, name: string, firstOpen = false) => {
      const project = page.locator('[data-project-group="recent"]').filter({ hasText: name })
      if (await project.getAttribute('open') === null) await project.locator('summary').click()
      await project.locator(`[data-project-session="${id}"]`).click()
      if (firstOpen) await page.locator('[data-trust-open-only]').click()
      await expect.poll(() => new URL(page.url()).searchParams.get('session')).toBe(id)
      await expect(page.locator('[data-trust-dialog]')).toHaveCount(0)
    }
    await openProjectSession(other, basename(env.canonical), true)
    await expect(transcript).toContainText('PHASE12-OTHER-PROJECT')
    await expect(transcript).not.toContainText('PHASE12-READING-NEEDLE')
    await expect(input).toHaveValue('')
    await input.fill('乙项目单独保存的内容')
    await openProjectSession(long, basename(env.decoy))
    await expect(anchor).toBeInViewport()
    await expect(input).toHaveValue('甲项目未发出的补充说明')
    const otherGroup = page.locator('[data-project-group="recent"]').filter({ hasText: basename(env.canonical) })
    await expect(otherGroup).toHaveAttribute('open', '')
    await openProjectSession(other, basename(env.canonical))
    await expect(input).toHaveValue('乙项目单独保存的内容')
    await openProjectSession(long, basename(env.decoy))
    await page.reload()
    await expect(anchor).toBeInViewport()
    await expect(input).toHaveValue('甲项目未发出的补充说明')
    await expect(transcript).not.toContainText('PHASE12-OTHER-PROJECT')
    await page.screenshot({ path: test.info().outputPath('cross-project-reading.png'), animations: 'disabled' })
    const priorUrl = page.url()
    const target = otherGroup.locator(`[data-project-session="${other}"]`)
    await expect(target).toBeVisible()
    renameSync(env.canonical, join(env.home, 'previous-project'))
    mkdirSync(env.canonical)
    await target.press('Enter')
    await expect(page.getByRole('status').filter({ hasText: '操作失败，请检查目录是否存在或重新打开项目。' })).toBeVisible()
    await expect(page).toHaveURL(priorUrl)
    await expect(input).toHaveValue('甲项目未发出的补充说明')

  } finally {
    await env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('项目待办：两个项目的待回答与待审批聚合并直达原会话', async ({ page }) => {
  const env = await personalTrustEnv()
  const newSession = async (text: string) => {
    await page.locator('[data-new-session-input]').fill(text)
    await page.locator('[data-new-session-submit]').click()
    await expect.poll(() => new URL(page.url()).searchParams.get('session')).not.toBeNull()
    return new URL(page.url()).searchParams.get('session')!
  }
  try {
    await page.setViewportSize({ width: 1440, height: 860 })
    await page.goto(env.handle.redeemUrl)
    const first = await newSession('请用 Bash 工具创建标记文件 marker-inbox-first')
    await expect(page.locator('[data-exec-approval]')).toBeVisible({ timeout: 45_000 })
    const pending = page.locator('[data-project-activity]')
    await expect(pending).toBeVisible()

    const recent = page.locator('[data-project-group="recent"]').filter({ hasText: basename(env.canonical) })
    await recent.locator('summary').click()
    await recent.getByRole('button', { name: '在此项目新建会话' }).click()
    await page.locator('[data-trust-open-only]').click()
    const second = await newSession('ask-proof 请问我先处理哪项任务')
    await expect(pending).toBeVisible()
    await pending.locator('summary').click()
    await expect(pending.locator(`[data-activity-session="${first}"]`)).toContainText('待审批 1', { timeout: 30_000 })
    await expect(pending.locator(`[data-activity-session="${second}"]`)).toContainText('待回答 1', { timeout: 45_000 })
    await page.locator('[data-ask-option="甲方案"] input').check()
    await page.locator('[data-ask-submit]').click()
    await expect(page.locator('[data-ask-card]')).toHaveCount(0)
    await expect(page.locator('[data-exec-input]')).toBeEditable()
    await page.locator('[data-exec-input]').fill('请用 Bash 工具创建标记文件 marker-inbox-second')
    await page.locator('[data-exec-submit]').click()
    await expect(pending.locator(`[data-activity-session="${second}"]`)).toContainText('待审批 1', { timeout: 45_000 })
    await expect(pending.locator(`[data-activity-session="${first}"]`)).toContainText('待审批 1')
    await pending.locator(`[data-activity-session="${first}"]`).press('Enter')
    await expect.poll(() => new URL(page.url()).searchParams.get('session')).toBe(first)
    await expect(page.locator('[data-exec-approval]')).toBeVisible()
    await page.locator('[data-exec-deny]').click()
    await expect(page.locator('[data-exec-approval]')).toHaveCount(0)
    await expect(pending.locator('summary')).toBeVisible()
    await pending.locator('summary').click()
    await expect(pending.locator(`[data-activity-session="${first}"]`)).toHaveCount(0, { timeout: 45_000 })
    await expect(pending.locator(`[data-activity-session="${second}"]`)).toContainText('待审批 1')
  } finally {
    await env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

interface TrustEnv {
  home: string
  candidate: string
  canonical: string
  decoy: string
  handle: PersonalBinHandle
  /** boot 实例 trust 配置根（trust CLI 实读面——ATLAS_CONFIG_DIR 随 host 子进程）。 */
  trustFile: string
  nestedTrustFile: string
}

function readTrust(file: string): { projects?: Record<string, { hasTrustDialogAccepted?: boolean }>; trustRevision?: number } | undefined {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return undefined }
}

async function personalTrustEnv(opts: { envPath?: string; parentTrusted?: boolean; childDirectTrusted?: boolean } = {}): Promise<TrustEnv> {
  const home = mkdtempSafe('wtrust1-')
  const parent = join(home, 'parent')
  const candidate = opts.parentTrusted ? join(parent, 'child') : join(home, 'candidate')
  const decoy = join(home, 'decoy')
  mkdirSync(candidate, { recursive: true })
  mkdirSync(decoy, { recursive: true })
  // 别名对齐（F4 修复批 2026-12-22，Mac /var↔/private/var 首跑暴露）：
  // 预置/注册表路径全走 canonical 形——decoy（boot 首项）原形 = /var 形，
  // 与 realpath 后的 parent/canonical 键混形 = fixture 自不一致（继承串
  // 不匹配根因）。Linux 无 /var 别名 → 历跑幸存。判据零松。
  const decoyCanonical = realpathSync(decoy)
  const canonical = realpathSync(candidate)
  mkdirSync(join(home, '.atlasweb'), { recursive: true })
  // decoy 首项 = boot 工作区（personal 启动取注册表首项）；candidate 次项 = 切换候选。
  writeFileSync(join(home, '.atlasweb', 'workspaces.json'), JSON.stringify([{ path: decoyCanonical }, { path: canonical }]))
  if (opts.parentTrusted || opts.childDirectTrusted) {
    // 预置信任态走 ~/.atlas/.atlas.json（copyPersonalConfig 随拷入 boot/nested
    // cfg——本波产品修；CLI 实读面 = 实例 cfg，非 ~/.atlas 本身）。
    mkdirSync(join(home, '.atlas'), { recursive: true })
    const projects: Record<string, { hasTrustDialogAccepted: boolean }> = {}
    if (opts.parentTrusted) projects[realpathSync(parent)] = { hasTrustDialogAccepted: true }
    if (opts.childDirectTrusted) projects[canonical] = { hasTrustDialogAccepted: true }
    writeFileSync(join(home, '.atlas', '.atlas.json'), JSON.stringify({ projects, trustRevision: 3 }))
  }
  const handle = await launchInstalledBinPersonal(installed, {
    home,
    ...(opts.envPath !== undefined ? { envPath: opts.envPath } : {}),
    // rig fail-closed（F4 2026-12-22）：契约腿（非 envPath 降级腿）引擎地板
    // 0.1.157——ATLASCODE_TGZ co-extract 前插 + 预检（缺 tgz/陈旧 = setup 即
    // 败显文，禁静默落仓内 .bin）；DEG-a 降级腿 envPath 有意旧引擎 = 豁免。
    ...(opts.envPath !== undefined ? {} : { engineFloor: '0.1.157' as const }),
  })
  const dataDir = join(home, '.atlasweb')
  return {
    home, candidate, canonical, decoy: decoyCanonical, handle,
    trustFile: join(personalPaths(dataDir, decoyCanonical).cfgDir, '.atlas.json'),
    nestedTrustFile: join(personalPaths(dataDir, canonical).cfgDir, '.atlas.json'),
  }
}

/** 统一入口：redeem → 工作台 → 菜单 → 最近行（域内点击）→ 三选对话框。
 *  返回 boot origin（打开导航 = 跨端口到切换实例——expectOpened 需此判离）。 */
async function openTrustDialog(page: Page, env: TrustEnv): Promise<string> {
  await page.goto(env.handle.redeemUrl)
  const trigger = page.locator('[data-workspace-option="main"]')
  await expect(trigger).toBeVisible({ timeout: 30_000 })
  const bootOrigin = new URL(page.url()).origin
  await trigger.click()
  const menu = page.locator('dialog.project-menu[open]')
  await expect(menu).toBeVisible()
  // 当前行保留徽标（F4 UX 裁 2026-12-21）：当前工作区行标「当前」+ 信任管理
  // 入口可达（最近列表 = re-open/撤销同面）。
  await expect(menu.locator('.project-row').filter({ hasText: 'decoy' }).locator('.project-current-badge')).toHaveText('当前 ', { timeout: 15_000 })
  await menu.locator('.project-row button').filter({ hasText: basename(env.canonical) }).first().click()
  await expect(page.locator('[data-trust-dialog]')).toBeVisible()
  return bootOrigin
}

/** 再入对话框（boot 页保持时）：菜单 → 最近行 → 对话框。 */
async function reopenTrustDialog(page: Page, env: TrustEnv): Promise<void> {
  await page.locator('[data-workspace-option="main"]').click()
  const menu = page.locator('dialog.project-menu[open]')
  await expect(menu).toBeVisible()
  await menu.locator('.project-row button').filter({ hasText: basename(env.canonical) }).first().click()
  await expect(page.locator('[data-trust-dialog]')).toBeVisible()
}

/** 打开断言：导航**离开 boot origin**（跨端口切换实例）→ 新实例工作台就绪。
 *  两页新建表单同选择器——origin 判离在前，防 boot 页假阳性（run3 实勘：
 *  assign → 8942 兑换 → 新工作台数秒窗，boot 页同名表单先可见）。 */
async function expectOpened(page: Page, bootOrigin: string): Promise<void> {
  await expect.poll(() => new URL(page.url()).origin, { timeout: 30_000 }).not.toBe(bootOrigin)
  await expect(page.locator('[data-new-session-input]')).toBeVisible({ timeout: 30_000 })
}

/** 首条消息 = PONG 探针：新建会话（同步全回合）→ 会话页回执显文。 */
async function sendPong(page: Page): Promise<void> {
  const input = page.locator('[data-new-session-input]')
  await input.fill(PONG_PROMPT)
  const submit = page.locator('[data-new-session-submit]')
  await expect(submit).toBeEnabled({ timeout: 30_000 })
  await submit.click()
  await expect(page.getByText('PONG', { exact: true }).first()).toBeVisible({ timeout: 60_000 })
}

test('T01-a 切换→取消：零跳转零记最近零写信任', async ({ page }) => {
  test.setTimeout(120_000)
  const env = await personalTrustEnv()
  try {
    const bootOrigin = await openTrustDialog(page, env)
    void bootOrigin
    await expect(page.locator('[data-trust-grant]')).toBeVisible({ timeout: 15_000 })
    await page.locator('[data-trust-cancel]').click()
    await expect(page.locator('[data-trust-dialog]')).toBeHidden()
    expect(new URL(page.url()).pathname).toBe('/')
    expect(existsSync(env.trustFile), '取消 = 零信任写入（boot cfg .atlas.json 不存在）').toBe(false)
    const rows = JSON.parse(readFileSync(join(env.home, '.atlasweb', 'workspaces.json'), 'utf8')) as unknown[]
    expect(rows).toEqual([{ path: env.decoy }, { path: env.canonical }])
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('T01-b 仅打开：切换实例会话可用（mock PONG）+ 信任零写入', async ({ page }) => {
  test.setTimeout(180_000)
  const env = await personalTrustEnv()
  try {
    const bootOrigin = await openTrustDialog(page, env)
    await page.locator('[data-trust-open-only]').click()
    await expectOpened(page, bootOrigin)
    await sendPong(page)
    expect(existsSync(env.trustFile), '仅打开 = 零信任写入').toBe(false)
    expect(existsSync(env.nestedTrustFile), '切换实例 = 零信任写入').toBe(false)
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('T02-a 信任并打开：真实落盘 granted + revision bump + 切换实例会话可用', async ({ page }) => {
  test.setTimeout(180_000)
  const env = await personalTrustEnv()
  try {
    const bootOrigin = await openTrustDialog(page, env)
    await page.locator('[data-trust-grant]').click()
    // 导航竞速：notice 与 assign 同帧（run3 实勘）——落盘证据在文件断言，导航
    // 本体 = expectOpened；notice 显文断言归 T02-b（拦导航后页面保持）。
    await expectOpened(page, bootOrigin)
    const trust = readTrust(env.trustFile)
    expect(trust, '信任配置根落盘（boot 实例 cfg）').toBeTruthy()
    expect(trust!.projects?.[env.canonical]?.hasTrustDialogAccepted, '直接授权 = true（键 = 绝对路径归并键）').toBe(true)
    expect(trust!.trustRevision, 'trustRevision bump ≥1').toBeGreaterThanOrEqual(1)
    await sendPong(page)
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('T02-b 撤销：仅直接授权移除（父级继承 effective 保持）+ revision 再 bump + 最近不变', async ({ page }) => {
  test.setTimeout(180_000)
  // child 直接授权 + 父级继承**预置**（真实 CLI 同款配置面种子 + 随拷传播）：
  // 对话框 = direct+inherited 并存形；撤销仅移除直接授权，父级继承 effective
  // 保持（预注册 T02 族语义）。信任状态机全程锚 boot 实例（revoke 非消费零
  // 导航）。run5 实勘：registry.list 剔除当前工作区自身 → candidate 行在其
  // 自己实例的菜单不存在（同实例 UI 无 re-open 行）→ grant-then-revoke 同腿
  // 链不可驱，改预置授权面。
  const env = await personalTrustEnv({ parentTrusted: true, childDirectTrusted: true })
  try {
    const parentKey = realpathSync(join(env.home, 'parent'))
    await openTrustDialog(page, env)
    await expect(page.locator('[data-trust-source]')).toHaveText('直接授权 + 父级继承并存', { timeout: 15_000 })
    await expect(page.locator('[data-trust-revoke]')).toBeVisible()
    await page.locator('[data-trust-revoke]').click()
    // revoke 非消费零导航——notice 与继承面均可断言。
    await expect(page.locator('[data-trust-notice]')).toHaveText('已撤销此目录的直接授权。', { timeout: 30_000 })
    await expect(page.locator('[data-trust-source]')).toHaveText(`继承自 ${parentKey} 的信任`, { timeout: 15_000 })
    const trust = readTrust(env.trustFile)
    expect(trust!.projects?.[env.canonical]?.hasTrustDialogAccepted, '撤销 = 置 false 非删键（A-T14）').toBe(false)
    expect(trust!.projects?.[parentKey]?.hasTrustDialogAccepted, '父级授权零串（仅目标直接记录变更）').toBe(true)
    expect(trust!.trustRevision, '撤销 revision 再 bump（种子 3 → ≥4）').toBeGreaterThanOrEqual(4)
    const rows = JSON.parse(readFileSync(join(env.home, '.atlasweb', 'workspaces.json'), 'utf8')) as unknown[]
    expect(rows.some(row => (row as { path: string }).path === env.canonical), '撤销不动最近记录').toBe(true)
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('T02-c 写失败（storage_error）：trust_error 显文 + 仅打开可用 + 零伪造', async ({ page }) => {
  test.setTimeout(180_000)
  // F4 裁定（2026-12-21）T02-c 替代腿：配置根只读 → 真实 CLI 写失败
  // storage_error rc0 → 宿主 trust_error 显文 + 仅打开可用 + 零伪造。
  // conflict 升浮 e2e 不设腿（竞态窗不可确定 = 禁 flaky；语义 = 宿主 bun
  // 确定性测试 + A 卡 A-T09 CLI 侧双层覆盖）。
  const env = await personalTrustEnv()
  try {
    const bootOrigin = await openTrustDialog(page, env)
    await expect(page.locator('[data-trust-grant]')).toBeVisible({ timeout: 15_000 })
    chmodSync(dirname(env.trustFile), 0o555)
    try {
      await page.locator('[data-trust-grant]').click()
      await expect(page.locator('[data-trust-notice]')).toHaveText('信任写入失败，可改选仅打开。', { timeout: 30_000 })
      expect(existsSync(env.trustFile), '写失败零伪造（.atlas.json 不存在）').toBe(false)
      await expect(page.locator('[data-trust-dialog]')).toBeVisible()
    } finally {
      chmodSync(dirname(env.trustFile), 0o755)
    }
    // 仅打开可用：写失败 ref 不消费（run() consumed:false），同一引用改选打开。
    await page.locator('[data-trust-open-only]').click()
    await expectOpened(page, bootOrigin)
    await sendPong(page)
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('T03-a 父级继承：inherited_from 显文 + 打开零新增写入', async ({ page }) => {
  test.setTimeout(180_000)
  const env = await personalTrustEnv({ parentTrusted: true })
  try {
    const bootOrigin = await openTrustDialog(page, env)
    await expect(page.locator('[data-trust-source]')).toContainText(`继承自 ${realpathSync(join(env.home, 'parent'))}`, { timeout: 15_000 })
    await expect(page.locator('[data-trust-grant]')).toBeVisible()
    await page.locator('[data-trust-open-only]').click()
    await expectOpened(page, bootOrigin)
    await sendPong(page)
    const trust = readTrust(env.trustFile)
    expect(trust!.trustRevision, '仅打开（继承有效）零 revision 变更').toBe(3)
    expect(Object.keys(trust!.projects ?? {}), '子目录零新增信任键').toEqual([realpathSync(join(env.home, 'parent'))])
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
  }
})

test('DEG-a 旧引擎（0.1.156）：降级显文 + 仅打开可用 + 零伪造写入', async ({ page }) => {
  test.setTimeout(180_000)
  const oldTgz = process.env.ATLASCODE_156_TGZ
  test.skip(!oldTgz || !oldTgz.startsWith('/') || !existsSync(oldTgz), 'ATLASCODE_156_TGZ 缺席（旧引擎锚件不在场——腿侧按需条件 skip，w0138 引擎钉同例）')
  // 旧引擎解包 + 隔离 bin（PATH 前插——personalMode argv 面严格，--cli-path 不
  // 可走 argv；envPath 首段位 = 生产缺省 'atlas' 解析面同构）。stage 存活全腿。
  const stage = mkdtempSafe('wtrust1-deg-')
  const scope = join(stage, 'code156')
  mkdirSync(scope, { recursive: true })
  const tar = spawnSync('tar', ['-xzf', oldTgz!, '-C', scope, '--strip-components=1'], { stdio: 'ignore' })
  expect(tar.status, '旧引擎 tgz 解包成功').toBe(0)
  const binDir = join(stage, 'bin')
  mkdirSync(binDir, { recursive: true })
  writeFileSync(join(binDir, 'atlas'), `#!/bin/sh\nexec node ${JSON.stringify(join(scope, 'dist', 'cli.js'))} "$@"\n`, { mode: 0o755 })
  const env = await personalTrustEnv({ envPath: binDir })
  try {
    await page.goto(env.handle.redeemUrl)
    const trigger = page.locator('[data-workspace-option="main"]')
    await expect(trigger).toBeVisible({ timeout: 30_000 })
    const bootOrigin = new URL(page.url()).origin
    await trigger.click()
    const menu = page.locator('dialog.project-menu[open]')
    await expect(menu).toBeVisible()
    await menu.locator('.project-row button').filter({ hasText: 'candidate' }).first().click()
    await expect(page.locator('[data-trust-unavailable]')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('[data-trust-unavailable]')).toContainText('0.1.156')
    await expect(page.locator('[data-trust-grant]')).toHaveCount(0)
    await page.locator('[data-trust-open-only]').click()
    await expectOpened(page, bootOrigin)
    await sendPong(page)
    expect(existsSync(env.trustFile), '旧引擎 = 零伪造信任写入（boot cfg）').toBe(false)
    expect(existsSync(env.nestedTrustFile), '旧引擎 = 零伪造信任写入（切换实例 cfg）').toBe(false)
  } finally {
    env.handle.close()
    rmSync(env.home, { recursive: true, force: true })
    rmSync(stage, { recursive: true, force: true })
  }
})

/**
 * 腿账与裁定（本波 real-form 重录）：
 *
 * - 预注册修正案 7 腿终形（F4 裁定 2026-12-21 收口）：T01-a/b、T02-a/b、
 *   T02-c（替代腿）、T03-a、DEG-a = **7 腿 canon 123@17**。原 T02-c（conflict
 *   升浮）不设 e2e 腿——竞态窗不可确定 = 禁 flaky（F4 裁）；冲突/升浮语义 =
 *   宿主 bun 确定性测试 + A 卡 A-T09 CLI 侧双层覆盖。替代腿 = 配置根只读
 *  （chmod 555）→ 真实 CLI `{"v":1,"error":"storage_error"}` rc0 → 宿主
 *   trust_error 显文「信任写入失败，可改选仅打开。」+ 仅打开可用 + 零伪造。
 *   当前行保留（F4 UX 裁）：registry.list 含当前行 isCurrent + UI「当前」徽标
 *  （openTrustDialog 域内断言）。
 * - trust 配置根 live 实证（run2）：`<ATLAS_CONFIG_DIR>/.atlas.json`，键 = 项目
 *   绝对路径字符串，grant receipt = {v:1,workspace_id,revision,result:'granted',
 *   operation_id}，继承 = inherited:true + inherited_from（父绝对路径）；personal
 *   模式 ATLAS_CONFIG_DIR = <data>/roots/<key(ws)>/cfg（per-workdir 配置根）→
 *   预置/既有信任态传播 = copyPersonalConfig 随拷 .atlas.json（本波产品修）。
 * - run2 产品修两件（RED→GREEN 在案）：①confirmTrustOpen 归一 IPC 裸 URL 字符串
 *   → {url}（对话框导航契约——裸串穿传 = 零导航静默，T02-a「信任已写入。」
 *   实证落盘但页面不跳）；②createTrustCli.status 不可用面挂版本探针（DEG 显文
 *   = 实际版本非「未知版本」）。
 * - 首跑勘误：①行点击裸 .first() 命中模态遮罩后的触发按钮（boot 工作区 = 注册
 *   表首项同名）→ dialog.project-menu[open] 域内 + decoy 首项；②personalMode
 *   argv 面严格（任一额外 flag 落回 launchCli parseArgs → --no-open unknown）→
 *   旧引擎改 PATH 前插（envPath 首段位），engine/trust/checkCli 三面同源。
 * - T02-b 信任状态机锚 **candidate 自己的实例**（per-workdir 配置根设计现状：
 *   该工作区信任态住 nested cfg——boot cfg 与 nested cfg 分叉 = 集成缝，呈 F4
 *   记档；run4 的 redeem 拦截方案因 aborted assign 页面态失守废弃）。
 */
