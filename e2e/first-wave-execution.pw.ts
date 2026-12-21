/**
 * 第一波执行腿（B 附表 §2 B1 + §3 B2 e2e pw；B2 归档披露① e2e lane 欠账收口）。
 *
 * 与单测的边界：单测 = fake transport / fake runTurn（executionController.test、
 * executionQueueApprovals.test、executionRoutes.test）；本文件全部腿 = 真 server
 * 立判——已安装候选包 bin（ATLASWEB_TGZ）+ --execution 真装配 + 真 CLI 引擎回合
 * （@atlaswork/atlascode pin，R3）+ 隔离临时工作区（R4 统一目录：host scope 目录
 * ≡ 引擎落盘 project 目录，磁盘证据 = 会话 JSONL 行）。
 *
 * 腿（plan §2/§3 RED 名，可达面）：
 * 1. `submit streams and persists a real turn` — UI 发送 → 引擎同回合真实增量
 *    （running→转录 PONG→队列排空）→ JSONL 落盘 → 刷新回读（E6）；
 *    同 submitId 双 POST 只执行一次（E3，引擎侧恰一条 user 行）。
 * 2. `unauthorized workspace never executes` — 未授权 workspace 提交 403
 *    （wire + UI 双路径）且引擎零痕迹（JSONL 行数不变，E1 全腿内核证据口径）。
 * 3. `queue cancel reaches the kernel with exactly one terminal` — FIFO 入队、
 *    等待取消不启动（SSE 无 started + JSONL 零该回合 user 行）、运行取消
 *    恰一个终态（SSE 每 turnId 终态恰一，竞态容忍 cancelled|completed）。
 * 4. `decide with unknown approval is rejected without side effects` — 未知
 *    approvalId decide 被拒（403/404）且零副作用。
 * 5. `execution stream reconnects exactly once` — 断连期完成的回合，cursor
 *    续传重连后各恰好一次（B∪C = 全事件集、交 = ∅、id 全局唯一）。
 * 6. `discovery list selection submits with wire form identical to hint form`
 *    — 收尾波工单增量①：无 hint 入口 → 发现列表选择 → 提交 wire 形
 *    bind.workspaceId = 选中项（≡ hint 形）+ 引擎真跑 + JSONL 落盘证据；
 *    选择 ≠ 授权（服务端逐命令 E1）。
 * 7. `approve grants the pending tool and records kernel evidence` — 审批
 *    正腿（W1 切片解阻，0.1.129 呈批书 §2 形 A）：UI 提交 Bash 写文件回合
 *    （原 Write 形改 Bash——引擎 0.1.156 落钉 c：Write 审批 digest
 *    unavailable/sensitive 结构性不可批，见 APPROVAL_PROOF_PROMPT 注）→
 *    审批卡（approval.requested 投影）→ 批准 → 隔离文件实际创建（fs 证据）
 *    + JSONL 落盘 + approval.settled decision=approved（SSE 旁路内核证据）。
 * 8. `deny leaves the workspace untouched` — 拒绝腿：同形拒绝 → 文件零
 *    出现 + approval.settled decision=denied + 回合以 completed 收口
 *    （引擎以拒答文本继续）。
 * 9. `create flow: explicit new task opens the new session with default
 *    approval state` — createAndOpen 修复卡回归腿①（预注册 2026-12-21，
 *    F4 判据「显式新建必开」）：预开会话下显式提交 → data-selected 落新
 *    行 + composer + 权限默认审批态（canon 113@16 增量腿）。
 * 10. `derive flow: panel stays inert until submit and focus moves exactly
 *     once to the derived session` — 修复卡回归腿②（F4 判据「派生不抢焦
 *     点」）：compose 相零会话绑定（startNewSession 设计形：composer 计 0
 *     + 全列表零选中行，不打开不加载任何会话）→ 提交焦点恰一次移派生 B
 *     + 父转录 untouched（L1 ⑤ 轻量同语义）。
 *
 * **受阻登记处置（R2 → W1 解阻，非静默缺席）**：审批正腿曾因
 * spawnCliTurnRunner 不消费 requestApproval 结构性不可达（B1 形保留）；
 * W1（0.1.129 呈批书 §2，批复 @af5684e9）接线后正腿 7/8 可达。过期/跨域
 * 零改变、双客户端竞态 E4、重连腿的审批半边仍候后续切片（kernel/host
 * 审批面由单测覆盖：executionQueueApprovals.test / executionRoutes.test）。
 *
 * **carrier 版本耦合**：腿 7/8（及全部 execution 腿）需引擎 carrier
 * ≥0.1.129（--approval-channel flag 支持）；pin 0.1.128 下引擎报 unknown
 * option → 全腿红为预期中间态（§4 修形序：pw 全腿 gate 在 pin bump + 格 I
 * 合一 commit 之后执行）。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径。
 */
import { existsSync, readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { cleanupInstalled, createSessionRoot, installTgz, launchInstalledBin, launchInstalledBinExecution, mkdtempSafe, type ExecutionHostHandle, type InstalledApp } from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('first-wave-execution')

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

const PONG_PROMPT = 'Reply with exactly the single word PONG and nothing else.'

/** 打开链接兑换 + 执行面入口（?workspace hint + ?session 提示）。 */
async function openExecutionApp(page: Page, host: ExecutionHostHandle, workspaceId: string): Promise<void> {
  await page.goto(host.redeemUrl)
  await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(workspaceId)}&session=short-0001`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
}

/** 已认证 cookie 头（runner 侧 SSE 用；浏览器上下文兑换后取）。 */
async function cookieHeader(page: Page, host: ExecutionHostHandle): Promise<string> {
  const cookies = await page.context().cookies(host.baseUrl)
  const session = cookies.find(c => c.name === 'atlas_session')
  expect(session, 'session cookie must be present after redemption').toBeDefined()
  return `${session!.name}=${session!.value}`
}

interface SseReader {
  frames: unknown[]
  /** 首字节到达（连接建立证据）。 */
  opened: Promise<void>
  close(): void
}

/** node:http 裸 SSE 读（事件流帧收集；断连 = destroy）。 */
function openExecutionSse(host: ExecutionHostHandle, cookie: string, params: { workspaceId?: string; cursor?: string }): SseReader {
  const frames: unknown[] = []
  let resolveOpened: () => void
  const opened = new Promise<void>(r => { resolveOpened = r })
  const url = new URL(`${host.baseUrl}/execution/events`)
  url.searchParams.set('workspaceId', params.workspaceId ?? host.workspaceId)
  url.searchParams.set('sessionId', 'short-0001')
  if (params.cursor !== undefined) url.searchParams.set('cursor', params.cursor)
  const req = httpRequest(
    url,
    { headers: { cookie, accept: 'text/event-stream' } },
    res => {
      resolveOpened()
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
            try { frames.push(JSON.parse(payload)) } catch { /* keep-alive 注释帧等 */ }
          }
        }
      })
    },
  )
  req.end()
  return { frames, opened, close: () => req.destroy() }
}

/** wire 提交（浏览器上下文请求 = 真凭据随发）。 */
async function submitWire(page: Page, host: ExecutionHostHandle, opts: { submitId: string; text: string; workspaceId?: string }): Promise<ReturnType<typeof page.request.post>> {
  return page.request.post(`${host.baseUrl}/execution/turn.submit`, {
    data: {
      v: 0, id: crypto.randomUUID(), ts: Date.now(),
      type: 'turn.submit',
      bind: { workspaceId: opts.workspaceId ?? host.workspaceId, sessionId: 'short-0001' },
      payload: { submitId: opts.submitId, text: opts.text },
    },
  })
}

/** 磁盘证据：会话 JSONL 的 user 行数（引擎回合起点落盘形，R4 探针定谳）。 */
function userLineCount(host: ExecutionHostHandle): number {
  const lines = readFileSync(join(host.scopeDir, 'short-0001.jsonl'), 'utf8').split('\n').filter(l => l.trim().length > 0)
  return lines.filter(l => { try { return (JSON.parse(l) as { type?: unknown }).type === 'user' } catch { return false } }).length
}

/** 事件帧归一（控制帧展开；id/type/bind.turnId/cursor/payload 抽取——payload 供 approval.settled decision 断言）。 */
function eventFrames(frames: unknown[]): Array<{ id: string; type: string; turnId: string | null; cursor: string | null; payload: Record<string, unknown> }> {
  const out: Array<{ id: string; type: string; turnId: string | null; cursor: string | null; payload: Record<string, unknown> }> = []
  for (const frame of frames) {
    const rec = frame as Record<string, unknown>
    if (rec.kind === 'baseline' || rec.kind === 'delta' || rec.kind === 'expired') {
      out.push(...eventFrames(Array.isArray(rec.events) ? rec.events : []))
      continue
    }
    if (typeof rec.type !== 'string') continue
    const bind = rec.bind as { turnId?: unknown } | undefined
    out.push({
      id: typeof rec.id === 'string' ? rec.id : '',
      type: rec.type,
      turnId: typeof bind?.turnId === 'string' ? bind.turnId : null,
      cursor: typeof rec.cursor === 'string' ? rec.cursor : null,
      payload: rec.payload !== null && typeof rec.payload === 'object' ? rec.payload as Record<string, unknown> : {},
    })
  }
  return out
}

const TERMINALS = new Set(['turn.completed', 'turn.failed', 'turn.cancelled'])

async function waitFor(cond: () => boolean, ms: number, label: string): Promise<void> {
  const deadline = Date.now() + ms
  while (!cond()) {
    if (Date.now() > deadline) throw new Error(`timeout: ${label}`)
    await new Promise(r => setTimeout(r, 250))
  }
}

test('submit streams and persists a real turn', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host, host.workspaceId)
    const baseline = userLineCount(host)

    // UI 发送 → 引擎同回合：running 在场（turn.started 投影）。
    await page.locator('[data-exec-input]').fill(PONG_PROMPT)
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })

    // 真实增量落转录：引擎追加 JSONL → follow 投影送达（E6 腿前半）。
    await expect(page.locator('[data-transcript]')).toContainText('PONG', { timeout: 60_000 })

    // 终态恰一：队列排空（running 行消失）。
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })

    // 磁盘证据：user 行 +1（引擎真跑，非 UI 假象）。
    expect(userLineCount(host)).toBe(baseline + 1)

    // 刷新回读（E6 后半）：同回合持久化可见。
    await page.reload()
    await expect(page.locator('[data-transcript]')).toContainText('PONG', { timeout: 30_000 })

    // E3 幂等：同 submitId 双 POST → 引擎侧恰一条 user 行（第二发零引擎执行）。
    const submitId = crypto.randomUUID()
    const first = await submitWire(page, host, { submitId, text: PONG_PROMPT })
    expect(first.status(), 'first submit accepted').toBe(200)
    const replay = await submitWire(page, host, { submitId, text: PONG_PROMPT })
    expect(replay.status(), 'idempotent replay also accepted').toBe(200)
    await waitFor(() => userLineCount(host) > baseline + 1, 60_000, 'idempotent turn to start')
    const afterStart = userLineCount(host)
    await waitFor(() => {
      const done = userLineCount(host)
      return done === afterStart && done === baseline + 2
    }, 60_000, 'idempotent turn to settle with exactly one user line')
    expect(userLineCount(host), 'same submitId must not produce a second turn (E3)').toBe(baseline + 2)
  } finally {
    host.close()
  }
})

test('unauthorized workspace never executes', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host, 'ws-unauthorized')
    const baseline = userLineCount(host)

    // wire 路径：未授权 workspace 提交被拒（E1 预校验，upstream 零触达）。
    const res = await submitWire(page, host, { submitId: crypto.randomUUID(), text: PONG_PROMPT, workspaceId: 'ws-unauthorized' })
    expect(res.status(), 'unauthorized submit must be rejected').toBe(403)

    // UI 路径（216 裁定改形 2026-12-21，F4：fail-closed 为准 + 硬条件）：未
    // 授权工作区流断 → disconnected → 提交钮禁用（授权先行 > 事后 403 明
    // 示）；禁用须带可读原因 + 恢复入口（W3「禁用时旁边必须有可读原因和下
    // 一步」硬判据）——data-exec-workspace-unauthorized 告警行（未授权工作
    // 区 + 重试连接钮）。提交不再可达 → 零 wire、输入面无关。
    await expect(page.locator('[data-exec-submit]')).toBeDisabled({ timeout: 10_000 })
    const unauthorizedAlert = page.locator('[data-exec-workspace-unauthorized]')
    await expect(unauthorizedAlert).toBeVisible({ timeout: 10_000 })
    await expect(unauthorizedAlert).toContainText('未授权工作区')
    await expect(unauthorizedAlert.locator('button')).toContainText('重试连接')

    // 内核证据口径：引擎零痕迹（JSONL 零新增 user 行、零 running 投影）。
    expect(userLineCount(host), 'engine must have zero trace of unauthorized submits').toBe(baseline)
    await expect(page.locator('[data-exec-running]')).toHaveCount(0)
    await expect(page.locator('[data-exec-queued]')).toHaveCount(0)
  } finally {
    host.close()
  }
})

test('discovery list selection submits with wire form identical to hint form', async ({ page }) => {
  // 收尾波工单增量① pw 腿：无 hint 入口（仅 ?session）→ 发现列表选择 →
  // 提交回合 wire 形 ≡ hint 形（bind.workspaceId = 选中项；服务端执行成功 +
  // JSONL 落盘 = 内核证据）。选择 ≠ 授权：服务端逐命令对表（E1）不变。
  const host = await launchInstalledBinExecution(installed)
  try {
    // wire 形捕获：UI 提交 POST 的 bind.workspaceId（等价性直接断言面）。
    let submitBindWorkspaceId: string | null = null
    page.on('request', req => {
      if (req.url().endsWith('/execution/turn.submit') && req.method() === 'POST') {
        try {
          submitBindWorkspaceId = (JSON.parse(req.postData() ?? '{}') as { bind?: { workspaceId?: string } }).bind?.workspaceId ?? null
        } catch { /* 形外 body 不判 */ }
      }
    })

    // 无 hint 入口：discovery 预取（列表非空）→ 执行通道挂载，binding 为空
    //（零 hint 零选择）→ 列表在场、composer 零渲染（fail-closed 红线形）。
    await page.goto(host.redeemUrl)
    await page.goto(`${host.baseUrl}/?session=short-0001`)
    const list = page.locator('[data-workspace-list]')
    await expect(list).toBeVisible({ timeout: 20_000 })
    const option = list.locator(`[data-workspace-option="${host.workspaceId}"]`)
    await expect(option).toBeVisible()
    await expect(option).not.toHaveAttribute('data-workspace-selected')
    await expect(page.locator('[data-exec-composer]')).toHaveCount(0)

    // 列表选择 → 选中标记 + attach 换绑 → composer 在场（probe 过 = 授权对
    // 表通过——服务端仍逐命令裁决，列表只披露可见性）。
    await option.click()
    await expect(option).toHaveAttribute('data-workspace-selected', host.workspaceId)
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })

    const baseline = userLineCount(host)
    await page.locator('[data-exec-input]').fill(PONG_PROMPT)
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('[data-transcript]')).toContainText('PONG', { timeout: 60_000 })
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 60_000 })
    expect(userLineCount(host), 'engine must execute the selected-workspace turn').toBe(baseline + 1)
    expect(submitBindWorkspaceId, 'list-selection wire form must bind the selected workspaceId (≡ hint form)').toBe(host.workspaceId)
  } finally {
    host.close()
  }
})

test('queue cancel reaches the kernel with exactly one terminal', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  // 全程 SSE 旁路采集（runner 侧真流）：每 turnId 终态恰一是内核证据断言面。
  const cookie = await (async () => {
    await page.goto(host.redeemUrl)
    return cookieHeader(page, host)
  })()
  const sse = openExecutionSse(host, cookie, {})
  try {
    await sse.opened
    await openExecutionApp(page, host, host.workspaceId)

    // T1 运行中，T2 入队（并发 1 → FIFO）。
    await page.locator('[data-exec-input]').fill('Turn one: reply with the single word ONE.')
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })
    await page.locator('[data-exec-input]').fill('Turn two: reply with the single word TWO.')
    await page.locator('[data-exec-submit]').click()
    const queuedRow = page.locator('[data-exec-queued]').first()
    await expect(queuedRow).toBeVisible({ timeout: 30_000 })
    const t2 = await queuedRow.getAttribute('data-exec-queued')
    expect(t2).toBeTruthy()

    // 等待取消不启动：queued 移除 → cancelled 终态（不静默移除）。
    await page.locator(`[data-exec-remove="${t2}"]`).click()
    await expect(page.locator(`[data-exec-queued="${t2}"]`)).toHaveCount(0, { timeout: 30_000 })

    // T1 自然完成 → 队列排空。
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 90_000 })

    // 运行取消：T3 running → cancel → 恰一个终态（cancelled|completed 竞态容忍）。
    await page.locator('[data-exec-input]').fill('Turn three: reply with the single word THREE.')
    await page.locator('[data-exec-submit]').click()
    const runningRow = page.locator('[data-exec-running]').first()
    await expect(runningRow).toBeVisible({ timeout: 30_000 })
    const t3 = await runningRow.getAttribute('data-exec-running')
    await page.locator(`[data-exec-cancel="${t3}"]`).click()
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 90_000 })

    // 内核证据（SSE 旁路）：T2 无 started（等待取消不启动）；每 turnId 终态恰一。
    await waitFor(() => {
      const events = eventFrames(sse.frames)
      const terminals = events.filter(e => TERMINALS.has(e.type))
      return terminals.filter(e => e.turnId === t3).length >= 1
    }, 30_000, 'T3 terminal to reach the bypass stream')
    const events = eventFrames(sse.frames)
    const t2Events = events.filter(e => e.turnId === t2)
    expect(t2Events.some(e => e.type === 'turn.accepted'), 'T2 was accepted into the queue').toBe(true)
    expect(t2Events.some(e => e.type === 'turn.started'), 'cancelled-while-queued must never start').toBe(false)
    expect(t2Events.some(e => e.type === 'turn.cancelled'), 'T2 settles cancelled').toBe(true)
    const byTurn = new Map<string, string[]>()
    for (const e of events) {
      if (e.turnId === null || !TERMINALS.has(e.type)) continue
      byTurn.set(e.turnId, [...(byTurn.get(e.turnId) ?? []), e.type])
    }
    for (const [turnId, terminals] of byTurn) {
      expect(terminals.length, `turn ${turnId} settles with exactly one terminal`).toBe(1)
    }

    // 磁盘证据：T2 引擎零痕迹（从未启动 → 零 user 行）。
    const jsonl = readFileSync(join(host.scopeDir, 'short-0001.jsonl'), 'utf8')
    expect(jsonl).not.toContain('Turn two: reply with the single word TWO.')
  } finally {
    sse.close()
    host.close()
  }
})

test('decide with unknown approval is rejected without side effects', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host, host.workspaceId)
    const before = readFileSync(join(host.scopeDir, 'short-0001.jsonl'), 'utf8')

    // 未知 approvalId decide（bind 含 turnId）：kernel 拒（notFound 族）零副作用。
    const res = await page.request.post(`${host.baseUrl}/execution/approval.decide`, {
      data: {
        v: 0, id: crypto.randomUUID(), ts: Date.now(),
        type: 'approval.decide',
        bind: { workspaceId: host.workspaceId, sessionId: 'short-0001', turnId: 'turn-e2e-fake' },
        payload: { approvalId: 'ap-e2e-nonexistent', decision: 'approved' },
      },
    })
    expect([403, 404], 'unknown approvalId must be rejected').toContain(res.status())
    expect(readFileSync(join(host.scopeDir, 'short-0001.jsonl'), 'utf8'), 'zero side effects on the engine store').toBe(before)
  } finally {
    host.close()
  }
})

test('execution stream reconnects exactly once', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.goto(host.redeemUrl)
    const cookie = await cookieHeader(page, host)

    // 连接 A：收首帧（replay baseline control）→ 记 cursor → 提交回合 →
    // 收到 accepted 证据 → 真 destroy（断连发生在回合中途）。
    const a = openExecutionSse(host, cookie, {})
    await a.opened
    await waitFor(() => a.frames.length >= 1, 10_000, 'control first frame')
    const control = a.frames[0] as { kind?: string; headCursor?: string }
    expect(control.kind, 'first frame is the replay control frame').toBe('baseline')

    const submitId = crypto.randomUUID()
    const res = await submitWire(page, host, { submitId, text: PONG_PROMPT })
    expect(res.status()).toBe(200)
    await waitFor(() => eventFrames(a.frames).some(e => e.type === 'turn.accepted'), 30_000, 'accepted to reach connection A')
    const aEvents = eventFrames(a.frames)
    const turnId = aEvents.find(e => e.type === 'turn.accepted')!.turnId
    expect(turnId).toBeTruthy()
    const lastCursor = aEvents.filter(e => e.cursor !== null).at(-1)!.cursor!
    a.close() // 真断连（回合仍在跑）

    // 断连期：回合自然完成（引擎侧磁盘证据）。
    const baseline = userLineCount(host)
    await waitFor(() => userLineCount(host) > baseline, 60_000, 'turn to persist while disconnected')

    // 连接 B：cursor 续传 → 断连期事件各恰好一次（A∪B = 全集、A∩B = ∅）。
    const b = openExecutionSse(host, cookie, { cursor: lastCursor })
    await b.opened
    await waitFor(() => {
      const events = eventFrames(b.frames)
      return events.some(e => e.turnId === turnId && TERMINALS.has(e.type))
    }, 30_000, 'terminal to reach resumed connection')
    b.close()

    const bEvents = eventFrames(b.frames).filter(e => e.turnId === turnId)
    const aTurn = aEvents.filter(e => e.turnId === turnId)
    const allIds = [...aTurn, ...bEvents].map(e => e.id)
    expect(new Set(allIds).size, 'every event delivered exactly once across the reconnect (no dupes)').toBe(allIds.length)
    const types = [...aTurn, ...bEvents].map(e => e.type)
    expect(types.filter(t => t === 'turn.accepted').length).toBe(1)
    expect(types.filter(t => t === 'turn.started').length).toBe(1)
    expect(types.filter(t => TERMINALS.has(t)).length, 'exactly one terminal').toBe(1)
    expect(types.some(t => t === 'turn.delta'), 'real deltas streamed').toBe(true)
    // B 不重放 A 已交付事件：accepted 只在 A 侧（cursor 严格续传）。
    expect(aTurn.some(e => e.type === 'turn.accepted'), 'accepted delivered pre-disconnect').toBe(true)
    expect(bEvents.some(e => e.type === 'turn.accepted'), 'resumed stream must not replay accepted').toBe(false)
  } finally {
    host.close()
  }
})

// —— W1 审批正腿（0.1.129 呈批书 §2 形 A，批复 @af5684e9）——
// 全链：UI 提交 Write 回合 → 引擎 approval_request（wire）→ upstream 翻译
// requestApproval → kernel approval.requested 事件 → ApprovalCard → 批准/
// 拒绝 → kernel decide → approval.settled → upstream 决策行回写 → 引擎
// 放行/拒绝。内核证据 = SSE 旁路 + 隔离工作区 fs（形 A 纪律：host 零直通）。

// 审批正/拒腿 prompt（T0-pw 处置披露 2026-12-21）：原「Use the Write tool」
// 形改 Bash——引擎 0.1.156 落钉 c（AtlasCode approvalChannel.ts）：Write/Edit
// digest = unavailable/sensitive（变更内容事实不可批，可批化须 wire 内容扩
// 展先报审、禁实现层旁路）→ Write 审批在 preview 门（readApprovalPreview 仅
// command/network 两臂）下结构性不可批（run2 腿⑦ approve 钮 disabled 120s
// 实证；deny 不需 canApprove 故腿⑧同形仍绿）。审批判据本体（UI 批准 → fs
// 证据 → 内核 settled approved + 恰一终态）在 command 臂全保留。
const APPROVAL_PROOF_PROMPT = 'Create a file named approval-proof.txt in the current directory containing exactly APPROVED-PROOF. Use the Bash tool.'

/** 打开执行面 + 先行 SSE 旁路（审批事件在提交前挂采集，不丢帧）。 */
async function openApprovalLeg(page: Page, host: ExecutionHostHandle): Promise<{ sse: SseReader }> {
  await page.goto(host.redeemUrl)
  const cookie = await cookieHeader(page, host)
  const sse = openExecutionSse(host, cookie, {})
  await sse.opened
  await openExecutionApp(page, host, host.workspaceId)
  return { sse }
}

/** 等审批卡在场并取 approvalId（引擎先答 LLM 再发 approval_request，长超时）。 */
async function awaitApprovalCard(page: Page): Promise<string> {
  const card = page.locator('[data-exec-approval]').first()
  await expect(card).toBeVisible({ timeout: 120_000 })
  const approvalId = await card.getAttribute('data-exec-approval')
  expect(approvalId, 'approval card carries the kernel approvalId').toBeTruthy()
  return approvalId!
}

test('approve grants the pending tool and records kernel evidence', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  const { sse } = await openApprovalLeg(page, host)
  try {
    const proofPath = join(host.workspaceDir, 'approval-proof.txt')
    expect(existsSync(proofPath), 'precondition: workspace starts without the proof file').toBe(false)

    const baseline = userLineCount(host)
    await page.locator('[data-exec-input]').fill(APPROVAL_PROOF_PROMPT)
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })

    // 审批卡（approval.requested 投影）→ 批准（真 UI 按钮，非 wire POST 旁路）。
    const approvalId = await awaitApprovalCard(page)
    await page.locator(`[data-exec-approve="${approvalId}"]`).click()

    // 回合收口：队列排空（批准后引擎继续完成 Write 与答复）。
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 120_000 })

    // fs 证据：隔离工作区内文件实际创建（批准真实放行，非 UI 假象）。
    const proof = readFileSync(proofPath, 'utf8')
    expect(proof).toContain('APPROVED-PROOF')

    // 磁盘证据：回合落盘（user 行数增长）。注：jsonl 形里 tool_result 也以
    // type:'user' 落盘——审批腿走 Write 工具，故 +1 prompt + ≥1 tool_result
    // （实测 +2）；+1 精确形只对纯文本回合（PONG 腿）成立，此处断增长。
    expect(userLineCount(host), 'approved turn persists its prompt line').toBeGreaterThan(baseline)

    // 内核证据（SSE 旁路）：approval.requested → approval.settled approved，
    // 回合恰一个终态。
    await waitFor(() => eventFrames(sse.frames).some(e => e.type === 'approval.settled'), 30_000, 'approval.settled to reach the bypass stream')
    const events = eventFrames(sse.frames)
    const requested = events.find(e => e.type === 'approval.requested' && e.payload.approvalId === approvalId)
    expect(requested, 'approval.requested bypass evidence for the card id').toBeTruthy()
    const settled = events.filter(e => e.type === 'approval.settled' && e.payload.approvalId === approvalId)
    expect(settled.length, 'exactly one settled event for the approval').toBe(1)
    expect(settled[0]!.payload.decision, 'approval settles approved').toBe('approved')
    const terminalTurn = settled[0]!.turnId
    const terminals = events.filter(e => TERMINALS.has(e.type) && e.turnId === terminalTurn)
    expect(terminals.length, 'approval turn settles with exactly one terminal').toBe(1)
  } finally {
    sse.close()
    host.close()
  }
})

test('deny leaves the workspace untouched', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  const { sse } = await openApprovalLeg(page, host)
  try {
    const proofPath = join(host.workspaceDir, 'approval-proof.txt')

    const baseline = userLineCount(host)
    await page.locator('[data-exec-input]').fill(APPROVAL_PROOF_PROMPT)
    await page.locator('[data-exec-submit]').click()
    await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })

    // 审批卡 → 拒绝。
    const approvalId = await awaitApprovalCard(page)
    await page.locator(`[data-exec-deny="${approvalId}"]`).click()

    // 回合收口（拒绝后引擎以拒答文本继续，completed 预注册）。
    await expect(page.locator('[data-exec-queue]')).toHaveCount(0, { timeout: 120_000 })

    // fs 证据：文件零出现（拒绝真实拦截）——待 settled + 终态都到齐后判。
    await waitFor(() => {
      const settledDenied = eventFrames(sse.frames).find(e => e.type === 'approval.settled' && e.payload.approvalId === approvalId && e.payload.decision === 'denied')
      if (!settledDenied) return false
      return eventFrames(sse.frames).some(e => TERMINALS.has(e.type) && e.turnId === settledDenied.turnId)
    }, 30_000, 'denied approval and its turn terminal to reach the bypass stream')
    expect(existsSync(proofPath), 'denied tool must never touch the workspace').toBe(false)

    // 磁盘证据：回合确实跑了（user 行数增长，含拒绝 tool_result 行——jsonl
    // 形里 tool_result 亦 type:'user'；同形注记见批准腿）。
    expect(userLineCount(host), 'denied turn still persists its user line').toBeGreaterThan(baseline)

    // 内核证据（SSE 旁路）：settled denied + 回合 completed（预注册形）。
    const events = eventFrames(sse.frames)
    const settled = events.filter(e => e.type === 'approval.settled' && e.payload.approvalId === approvalId)
    expect(settled.length, 'exactly one settled event for the denied approval').toBe(1)
    expect(settled[0]!.payload.decision, 'approval settles denied').toBe('denied')
    const terminals = events.filter(e => TERMINALS.has(e.type) && e.turnId === settled[0]!.turnId)
    expect(terminals.length, 'denied turn settles with exactly one terminal').toBe(1)
    expect(terminals[0]!.type, 'denied turn completes (engine continues with the refusal)').toBe('turn.completed')
  } finally {
    sse.close()
    host.close()
  }
})

// —— W-USE-1 格 5（④ 新建会话，工单 §1-V3/§2）——
// 9.  `new-session entry renders on mount (config-face gate)` — gate 面：
//     exec 挂点装配（配置面，**无 probe 相前置**——终审 Critical 1 修形：
//     空实例 sessionId 缺 → attach disabled 相，phase gate 即死端）→ 入口
//     在场；单 workspace auto-bind → hint 零渲染。
// 10. `execution off: new-session entry zero-render and create route 404` —
//     off = 零渲染（非 disabled 占位）+ POST /execution/sessions 404（404
//     族，工单字面）。正.mount 标记先行（终审 Minor 7：先证壳在场，零渲染
//     判据才有意义——否则白屏也假绿）。
// 11. `create flow: new session lands in list with engine transcript` —
//     判据腿（引擎真跑）：建（无 --resume 首发 turn）→ 列表刷新可见 → 自动
//     开新会话（选中）→ transcript 落引擎编码目录且文件名 ≡ 回读 session_id
//     （host 零 transcript 写红线：文件由引擎落盘）→ **续聊段**（终审
//     Minor 6）：Composer 续聊回合追加进同一 transcript（resume 语义，
//     新文件零增长 → 判据红）。**需引擎回合收口**——引擎 0.1.131 × 真
//     settings mcpServers 剖面悬挂形下本腿环境红（F4 2026-12-01 终判：
//     环境剖面×引擎代差，非制品缺陷；最小剖面/新引擎收口环境绿），定性归
//     e2e lane 剖面面。**剖面面已落地（2026-12-02）**：ATLASWEB_E2E_MINIMAL_
//     PROFILE=1 → fixture settings.json 去 mcpServers（e2e/fixtures/
//     engineProfile.ts 判别实证：0.1.131 真 profile 回合完成后 exit=124 悬挂
//     ∥ 最小剖面 exit=0 绿；同锚件 pw 4/11 → 11/11）——gate 判定跑最小剖面形。
test('new-session entry renders on mount (config-face gate)', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await page.goto(host.redeemUrl)
    // 空实例面（终审 Critical 1 判据腿）：不带 session= 参数——sessionId
    // 缺 → attach disabled 相。旧 phase-gate 形此处零渲染（空实例死端，
    // 恰是格 5 要修的面）；config-face gate 形入口在场。composer 计数 0
    // 在腿内自证确处无绑定相（composer phase gate 未过 = sessionId 未绑）。
    await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}`)
    await expect(page.locator('[data-nav-column]')).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('[data-exec-composer]')).toHaveCount(0)
    const panel = page.locator('[data-new-session-panel]')
    await expect(panel).toBeVisible({ timeout: 20_000 })
    // 单 workspace auto-bind：hint 零渲染（多 workspace 无选择 hint 面
    // 由 SSR 单测钉；本腿 = auto 形正腿）。
    await expect(page.locator('[data-new-session-hint]')).toHaveCount(0)
    await expect(page.locator('[data-new-session-input]')).toBeVisible()
    const submit = page.locator('[data-new-session-submit]')
    await expect(submit).toBeVisible()
    await expect(submit).toBeEnabled()
  } finally {
    host.close()
  }
})

test('execution off: new-session entry zero-render and create route 404', async ({ page }) => {
  const root = createSessionRoot(mkdtempSafe('atlasweb-exec-off-'))
  const host = await launchInstalledBin(installed, root.mainDir)
  try {
    await page.goto(host.redeemUrl)
    await page.goto(host.baseUrl)
    // 正.mount 标记（终审 Minor 7）：先证应用壳在场，零渲染判据才有意义。
    await expect(page.locator('[data-nav-column]')).toBeVisible({ timeout: 20_000 })
    // off = 零渲染（Composer 同族 gate；执行面不存在，非禁用占位）。
    await expect(page.locator('[data-exec-composer]')).toHaveCount(0)
    await expect(page.locator('[data-new-session-panel]')).toHaveCount(0)
    // 404 族：POST /execution/sessions（带 cookie）→ 404（零 upstream 构造）。
    const res = await page.request.post(`${host.baseUrl}/execution/sessions`, {
      data: { workspaceId: 'ws1', text: 'hi' },
    })
    expect(res.status()).toBe(404)
  } finally {
    host.close()
  }
})

test('create flow: new session lands in list with engine transcript', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host, host.workspaceId)
    const firstTurn = 'Reply with exactly the single word READY and nothing else.'
    await page.locator('[data-new-task]').click()
    // panel 就绪等待（cli-health 解析期 disabled=true → 提交静默 no-op，
    // wuse2 252 trace 实证；提交钮 disabled 镜像同门）。
    await expect(page.locator('[data-new-session-submit]')).toBeEnabled({ timeout: 30_000 })
    await page.locator('[data-new-session-input]').fill(firstTurn)
    await page.locator('[data-new-session-submit]').click()
    // 建后列表刷新可见：非 short-0001 的新会话行（session_id = 引擎 result
    // JSON 回读形——列表 id 与落盘文件名一致性即判据本体）。
    const newRow = page
      .locator('[data-session-list] [data-session-id]:not([data-session-id="short-0001"])')
      .first()
    await expect(newRow, 'created session must appear in the refreshed list').toBeVisible({ timeout: 90_000 })
    const createdId = await newRow.getAttribute('data-session-id')
    expect(createdId, 'created session id must be a real engine session id').toBeTruthy()
    expect(createdId).not.toBe('short-0001')
    // 自动开新会话（选中）。
    await expect(newRow).toHaveAttribute('data-selected', { timeout: 20_000 })
    // transcript 落引擎编码目录（host 零写红线：文件由引擎写）——文件名 ≡
    // 回读 session_id，user 行含首发文本。
    const transcriptPath = join(host.scopeDir, `${createdId}.jsonl`)
    await waitFor(() => existsSync(transcriptPath), 30_000, `engine transcript ${createdId}.jsonl to land`)
    const lines = readFileSync(transcriptPath, 'utf8').split('\n').filter(l => l.trim().length > 0)
    const userLines = lines.filter(l => {
      try { return (JSON.parse(l) as { type?: unknown }).type === 'user' } catch { return false }
    })
    expect(userLines.length, 'first turn user line persisted by the engine').toBeGreaterThanOrEqual(1)
    expect(lines.join('\n')).toContain(firstTurn)
    // 续聊段（终审 Minor 6）：自动开会话后 Composer 在场可续聊——续聊回合
    // 追加进**同一** transcript（resume 语义；若引擎开新文件则本文件零增长
    // → 判据红）。
    const followUp = 'Reply with exactly the single word AGAIN and nothing else.'
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
    await page.locator('[data-exec-input]').fill(followUp)
    await page.locator('[data-exec-submit]').click()
    await waitFor(
      () => existsSync(transcriptPath) && readFileSync(transcriptPath, 'utf8').includes(followUp),
      90_000,
      `follow-up turn to append to ${createdId}.jsonl`,
    )
  } finally {
    host.close()
  }
})

// —— createAndOpen 修复卡新回归双腿（预注册 2026-12-21，F4 判据「显式新建
// 必开 / 派生不抢焦点」；canon 账 111@16 → 113@16）。判别面：旧守卫
// （sessionId 非 null 即 return，origin 7e43cee）下两腿首断言稳定红
// （617 族 RED 实证在案）；守卫收窄后双绿。 ——

test('create flow: explicit new task opens the new session with default approval state', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host, host.workspaceId)
    await page.locator('[data-new-task]').click()
    await expect(page.locator('[data-new-session-submit]')).toBeEnabled({ timeout: 30_000 })
    await page.locator('[data-new-session-input]').fill(PONG_PROMPT)
    await page.locator('[data-new-session-submit]').click()
    // 新回归腿①（F4 判据面）：预开 short-0001 下显式提交 → 新会话必自动
    // 开——data-selected 落新行 + composer 呈现 + 权限默认审批态（W3 会话
    // 级权限初值 default：select 值 'default' + Bypass 激活条零在场）。旧
    // 守卫早退 = 三面全缺（composer 停留旧会话、选中不落）。
    const newRow = page
      .locator('[data-session-list] [data-session-id]:not([data-session-id="short-0001"])')
      .first()
    await expect(newRow, 'explicit create must select the new session').toHaveAttribute('data-selected', { timeout: 90_000 })
    const createdId = await newRow.getAttribute('data-session-id')
    expect(createdId, 'created session id must be a real engine session id').toBeTruthy()
    expect(createdId).not.toBe('short-0001')
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
    const perm = page.locator('select[aria-label="本轮权限"]')
    await expect(perm).toHaveValue('default')
    await expect(page.locator('[data-exec-bypass-active]')).toHaveCount(0)
    // 焦点移动恰一次：旧会话行退选。
    await expect(page.locator('[data-session-list] [data-session-id="short-0001"]')).not.toHaveAttribute('data-selected')
  } finally {
    host.close()
  }
})

test('derive flow: panel stays inert until submit and focus moves exactly once to the derived session', async ({ page }) => {
  const host = await launchInstalledBinExecution(installed)
  try {
    await openExecutionApp(page, host, host.workspaceId)
    // 父会话 A：显式新建（腿① 同形前置）。
    await page.locator('[data-new-task]').click()
    await expect(page.locator('[data-new-session-submit]')).toBeEnabled({ timeout: 30_000 })
    await page.locator('[data-new-session-input]').fill(PONG_PROMPT)
    await page.locator('[data-new-session-submit]').click()
    const rowA = page
      .locator('[data-session-list] [data-session-id]:not([data-session-id="short-0001"])')
      .first()
    await expect(rowA).toHaveAttribute('data-selected', { timeout: 90_000 })
    const aId = await rowA.getAttribute('data-session-id')
    expect(aId).toBeTruthy()
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
    // 父转录基线（回合收敛后取 sha——连续两轮 250ms 轮询内容恒等 = 收敛
    // 启发式，result 行尾随 PONG 落盘后基线才取）。
    const transcriptA = join(host.scopeDir, `${aId}.jsonl`)
    let prev = ''
    await waitFor(() => {
      const cur = existsSync(transcriptA) ? readFileSync(transcriptA, 'utf8') : ''
      const stable = cur.includes('PONG') && cur === prev
      prev = cur
      return stable
    }, 60_000, `parent turn to settle in ${aId}.jsonl`)
    const shaBefore = readFileSync(transcriptA)
    // 「派生不抢焦点」前半（compose 相按设计形）：开面板 = 离开当前转录
    // （startNewSession 设计语义：绑定清零 + composer 计 0 + 全列表零选中
    // 行）——面板惰性 = 不打开不加载任何会话。提交才是唯一焦点移动点。
    await page.locator('[data-new-task]').click()
    const deriveCheck = page.locator('[data-new-session-derive-check]')
    await expect(deriveCheck).toBeVisible({ timeout: 20_000 })
    await deriveCheck.check()
    await expect(page.locator('[data-new-session-derive]')).toContainText('派生')
    await expect(page.locator('[data-exec-composer]')).toHaveCount(0)
    await expect(page.locator('[data-session-list] [data-session-id][data-selected]')).toHaveCount(0)
    // 「派生不抢焦点」后半（提交焦点恰一次）：派生提交（live=false 形，
    // openSession 分支同守卫）→ 焦点移 B——旧守卫 sessionId 非 null 早退
    // = B 建成不开（URL 停 aId），RED 根因同族。
    await page.locator('[data-new-session-input]').fill('Reply with exactly the single word DERIVED and nothing else.')
    await page.locator('[data-new-session-submit]').click()
    const rowB = page
      .locator(`[data-session-list] [data-session-id]:not([data-session-id="short-0001"]):not([data-session-id="${aId}"])`)
      .first()
    await expect(rowB, 'derive submit must open the derived session').toHaveAttribute('data-selected', { timeout: 90_000 })
    const bId = await rowB.getAttribute('data-session-id')
    expect(bId).toBeTruthy()
    expect(bId).not.toBe(aId)
    await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
    // 父退选断言钉 id（rowA 的 .first() 定位器在 B 落列后重解析会指向 B
    // ——列表新会话在前；钉 aId 才是真「父退选」判据）。
    await expect(page.locator(`[data-session-list] [data-session-id="${aId}"]`)).not.toHaveAttribute('data-selected')
    // 父转录零改写（焦点移动恰一次 = 父 untouched；L1 ⑤ 同语义轻量形）。
    expect(readFileSync(transcriptA)).toEqual(shaBefore)
  } finally {
    host.close()
  }
})
