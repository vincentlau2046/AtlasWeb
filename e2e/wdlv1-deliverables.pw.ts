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
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'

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
    await page.locator('[data-new-session-input]').fill('请记住数字 424242（后续我会问你）。')
    await page.locator('[data-new-session-submit]').click()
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
    const deriveCheck = page.locator('[data-new-session-derive-check]')
    await expect(deriveCheck).toBeVisible({ timeout: 20_000 })
    await deriveCheck.check()
    await expect(page.locator('[data-new-session-derive]')).toContainText('派生')
    // ③ 派生 B：问种子数字（真引擎，fork 上下文应含 424242）。
    await page.locator('[data-new-session-input]').fill('我以前让你记住的数字是多少？只回答数字。')
    await page.locator('[data-new-session-submit]').click()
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
