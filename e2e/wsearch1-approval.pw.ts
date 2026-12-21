/**
 * W-SEARCH-1 T1 执行会话审批卡工具名判别腿（工单
 * docs/2026-12-09-websearch-0.1.19-ticket.md v1.2 §T1；候选 tgz 时段 =
 * 测的=发布的，ATLASWEB_TGZ 必带）。
 *
 * 载体 = cliPath shim（W-WEB-1 T3 放行形注入 + W-UPLOAD-1 先例）：脚本化
 * 真实 stdout 形——approval-channel stream-json 协议行 `type:'approval_request'`
 * + wire v2 形（T0-pw 专诊 2026-12-21 代际更新）：`{approval_id,
 * tool_name:'WebSearch', input_digest:{state:'complete',fields:{query}},
 * session_id, operation_id, kind:'network', purpose}`（0.1.155+ preview 门
 * 要约 complete digest——确定性探针 query = rig 对真引擎契约形建模，零真实
 * 搜索行为存续）+ 契约应答三件（--version/models resolve/permissions
 * capabilities——0.1.31 模型契约 + 0.1.156 W-APPROVALRULES capabilities，
 * batch-1 wupload1 同形续）。shim 合成 HOME（§0.8：不触真实凭据），stdin
 * 读恰一条决策行回执 + 录 wire 日志（③组等式判据面），result 行收口
 * exit 0。
 *
 * 腿 ①（批准）/ 腿 ②（拒绝，继承 ① 全部组内等式 + 恰一断言，取 denied 形）：
 * - SSE 挂点先于回合提交（订阅建立先于 submit，防首事件丢帧假红）。
 * - 卡定位用**旧 hook** `data-exec-approval`（0.1.18 冻结件同有此 selector
 *   ——RED 单变量：可见名称缺席红，非启动红/SSE 红/空卡红/超时红；新 hook
 *   `data-exec-approval-tool` 仅 GREEN 辅验）。
 * - pending 时专判可见名称（'WebSearch' 文本）；收齐双向事件（requested +
 *   settled）再判 settled 面/终态（放行附则 2）。
 * - **三组组内等式（非跨组链——v1.2 字面）**：① 卡 data-exec-approval-turn =
 *   SSE bind.turnId = decide POST bind.turnId；② 卡 data-exec-approval =
 *   requested/settled 载荷 approvalId = decide POST payload.approvalId；
 *   ③ child request approval_id = stdin 响应 approval_id（与前两组**不互等**
 *   ——kernel 自分配 `appr-N` 与 child 命名空间分立）。
 * - **恰一结算（两腿各自）**：settled 事件恰一 ∧ CLI 响应行恰一 ∧ 同 turn
 *   唯一终态且值 = turn.completed（failed/cancelled 不满足判据）。
 *
 * RED 形（gate 判定跑序）：同试件仅换制品——对冻结未发布 0.1.18 anchor 件
 * （tag v0.1.18，不走 registry）跑腿 ① 专判名称缺席；0.1.19 候选件两腿全绿。
 *
 * 报告卫生：令牌只在 runner 内存；不输出宿主绝对路径/shim 日志路径。
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  cleanupInstalled, installTgz, launchInstalledBinExecution, mkdtempSafe,
  type ExecutionHostHandle, type InstalledApp,
} from './fixtures/installedApp'
import { installReclaimBarrier } from './fixtures/reclaimBarrier'
installReclaimBarrier('wsearch1-approval')

let installed: InstalledApp

test.beforeAll(() => {
  installed = installTgz(process.env.ATLASWEB_TGZ!)
})

test.afterAll(() => {
  if (installed) cleanupInstalled(installed)
})

/** child 命名空间固定 id（kernel `appr-N` 计数命名空间分立——③组不互等前提）。 */
const CHILD_APPROVAL_ID = 'wsearch1-child-req-0001'
const TOOL_NAME = 'WebSearch'

interface ApprovalShim {
  cliPath: string
  /** wire 日志：approval_request 行 + stdin 决策行（③组等式判据面）。 */
  wireLogPath: string
  cleanup(): void
}

/**
 * approval-channel shim：合成 HOME + stream-json 协议行（生产同形 C1-c）。
 * argv 录账；--resume 解析 session_id（在场性判据）；stdout 逐行写（shell
 * printf 单 syscall 行缓冲，W-UPLOAD-1 shim 同族先例）；stdin 恰读一条
 * 决策行（C1-d pending-gated 对偶——host 仅对已答请求回写）；result 收口
 * exit 0（runner 结算权威 = close/exit code，0 → completed）。
 */
function makeApprovalShim(): ApprovalShim {
  const dir = mkdtempSafe('atlasweb-wsearch1-shim-')
  const homeDir = join(dir, 'home') // 合成 HOME（shim 自带 config，零真实凭据触达）
  const wireLogPath = join(dir, 'wire.log')
  const cliPath = join(dir, 'atlas')
  // T0-pw batch-1 同形（wupload1 先例）：0.1.31+ createSession 前置模型
  // 契约（checkCli --version + models resolve）——shim 须应答契约面（旧
  // 一行 echo rig → 503 modelQueryFailed → running 不现假红）。argv 录制
  // 语义不变。
  writeFileSync(cliPath, [
    '#!/bin/sh',
    'if [ "$1" = "--version" ]; then echo "0.1.156 (AtlasCode)"; exit 0; fi',
    'if [ "$1" = "models" ]; then',
    '  printf \'{"schemaVersion":1,"effectiveDefault":{"status":"resolved","ref":"inferfabric/fabric-lite","source":"user"},"choices":[]}\'',
    '  exit 0',
    'fi',
    `HOME='${homeDir}'`,
    'export HOME',
    `prev=''`,
    `session=''`,
    `for a in "$@"; do`,
    `  if [ "$prev" = '--resume' ]; then session=$a; fi`,
    `  prev=$a`,
    `done`,
    `[ -n "$session" ] || session='short-0001'`,
    // permissions capabilities 契约应答（T0-pw 专诊 2026-12-21，batch-1
    // wupload1 同形续）：0.1.156 W-APPROVALRULES 波宿主于 attach/决策时点
    // 查 capabilities（D6 形）——旧 shim 落空即走 approval_request 分支 =
    // 12x 调用环根因（shim 侧 rig 粗糙形，定性证据 = argv 取证 11x
    // permissions + 1x 真 turn，零重放零重发，T08 红线不涉）。
    'if [ "$1" = "permissions" ]; then',
    '  printf \'{"v":1,"workspace_id":"ws-exec","session_id":null,"model":null,"modes":{"auto":{"available":false},"bypassPermissions":{"available":true}},"rules":{"v":1}}\'',
    '  exit 0',
    'fi',
    `req="{\\"type\\":\\"approval_request\\",\\"approval_id\\":\\"${CHILD_APPROVAL_ID}\\",\\"tool_name\\":\\"${TOOL_NAME}\\",\\"input_digest\\":{\\"state\\":\\"complete\\",\\"fields\\":{\\"query\\":\\"atlasweb wsearch1 shim probe\\"}},\\"session_id\\":\\"$session\\",\\"operation_id\\":\\"op-wsearch1-1\\",\\"kind\\":\\"network\\",\\"purpose\\":\\"wsearch1 shim probe query\\"}"`,
    `printf '%s\\n' "$req" >> '${wireLogPath}'`,
    `printf '%s\\n' "$req"`,
    `IFS= read -r response`,
    `printf '%s\\n' "$response" >> '${wireLogPath}'`,
    `printf '%s\\n' "{\\"type\\":\\"result\\",\\"session_id\\":\\"$session\\"}"`,
    'exit 0',
    '',
  ].join('\n'), { mode: 0o755 })
  return {
    cliPath,
    wireLogPath,
    cleanup(): void {
      try { rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
    },
  }
}

/** wire 日志行归一（JSON 行 → 记录；非 JSON 行跳过）。 */
function wireLines(path: string): Array<Record<string, unknown>> {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter(l => l.trim().length > 0)
    .flatMap(l => {
      try { return [(JSON.parse(l) as Record<string, unknown>)] } catch { return [] }
    })
}

/** 打开链接兑换 + 执行面入口 + 先行 SSE 旁路（审批事件在提交前挂采集）。 */
async function openApprovalLeg(page: Page, host: ExecutionHostHandle): Promise<SseReader> {
  await page.goto(host.redeemUrl)
  const cookies = await page.context().cookies(host.baseUrl)
  const session = cookies.find(c => c.name === 'atlas_session')
  expect(session, 'session cookie must be present after redemption').toBeDefined()
  const sse = openExecutionSse(host, `${session!.name}=${session!.value}`, {})
  await sse.opened
  await page.goto(`${host.baseUrl}/?workspace=${encodeURIComponent(host.workspaceId)}&session=short-0001`)
  await expect(page.locator('[data-exec-composer]')).toBeVisible({ timeout: 20_000 })
  return sse
}

interface SseReader {
  frames: unknown[]
  opened: Promise<void>
  close(): void
}

/** node:http 裸 SSE 读（first-wave-execution 同形；事件流帧收集）。 */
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

/** 事件帧归一（控制帧展开；id/type/bind.turnId/cursor/payload 抽取）。 */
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

/**
 * 判别腿共用体（批准/拒绝对称——腿 ② 继承腿 ① 全部组内等式 + 恰一断言）。
 * 断言序（放行附则 2 + v1.2 RED 形）：卡（旧 hook 定位）→ SSE requested
 * （旁路 wire 直证 + bypass 侧 toolName 在场 = 丢字段点 UI-only 的判别前提）
 * → pending 时专判可见名称（RED 单变量面）→ 决策点击 → 收齐双向事件后判
 * settled 面/终态 + 三组组内等式 + 恰一结算。
 */
async function runApprovalLeg(page: Page, host: ExecutionHostHandle, shim: ApprovalShim, sse: SseReader, decision: 'approved' | 'denied'): Promise<void> {
  const decidePosts: Array<{ bind?: Record<string, unknown>; payload?: Record<string, unknown> }> = []
  await page.route('**/execution/approval.decide', async route => {
    decidePosts.push(JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>)
    await route.continue()
  })

  await page.locator('[data-exec-input]').fill(`WSEARCH1 ${decision} leg: trigger WebSearch approval via shim`)
  await page.locator('[data-exec-submit]').click()
  await expect(page.locator('[data-exec-running]')).toBeVisible({ timeout: 30_000 })

  // 卡定位：旧 hook（0.1.18 冻结件同有此 selector——RED 非启动红/空卡红）。
  const card = page.locator('[data-exec-approval]').first()
  await expect(card, '审批卡在场（shim→kernel→UI 旁路成立）').toBeVisible({ timeout: 30_000 })
  await expect(page.locator('[data-exec-approval]'), '本腿恰一卡（多卡按卡区定位既有形）').toHaveCount(1)
  const approvalId = await card.getAttribute('data-exec-approval')
  const cardTurn = await card.getAttribute('data-exec-approval-turn')
  expect(approvalId, '卡携带 kernel approvalId（②组基准）').toBeTruthy()
  expect(cardTurn, '卡携带归属 turn（①组基准）').toBeTruthy()

  // SSE requested（收齐双向事件之第一向）：②组内 卡≡载荷 approvalId、①组内
  // 卡≡bind turnId；bypass 侧 toolName 在场（0.1.18/0.1.19 同真——kernel 同
  // pin，证丢字段点 UI-only，为可见名称红提供判别前提）。
  await waitFor(() => eventFrames(sse.frames).some(e => e.type === 'approval.requested' && e.payload.approvalId === approvalId), 15_000, 'approval.requested to reach the bypass stream')
  const requested = eventFrames(sse.frames).find(e => e.type === 'approval.requested' && e.payload.approvalId === approvalId)!
  expect(requested.turnId, '①组内：卡 data-exec-approval-turn ≡ SSE bind.turnId').toBe(cardTurn)
  expect(requested.payload.toolName, 'bypass 载荷 toolName = WebSearch（生产同形 shim 透传）').toBe(TOOL_NAME)

  // pending 时专判可见名称（RED 单变量面；新 hook 仅 GREEN 辅验——文本断言
  // 先行，0.1.18 冻结件红于此 = 名称缺席，非 selector 缺席）。
  await expect(card, '卡显示搜索请求').toContainText('Atlas 请求搜索网页')
  await expect(card.locator('[data-exec-approval-tool]'), 'GREEN 辅验：tool 独立标记在场').toHaveAttribute('data-exec-approval-tool', TOOL_NAME)

  // 决策（真 UI 按钮）→ 收口。
  await page.locator(`[data-exec-${decision === 'approved' ? 'approve' : 'deny'}="${approvalId}"]`).click()
  await expect(page.locator('[data-exec-queue]'), '回合收口（队列排空）').toHaveCount(0, { timeout: 60_000 })

  // 收齐双向事件（第二向 settled）后判显示与终态。
  await waitFor(() => eventFrames(sse.frames).some(e => e.type === 'approval.settled' && e.payload.approvalId === approvalId), 30_000, 'approval.settled to reach the bypass stream')
  const events = eventFrames(sse.frames)
  const settled = events.filter(e => e.type === 'approval.settled' && e.payload.approvalId === approvalId)
  expect(settled.length, '恰一结算：settled 事件恰一').toBe(1)
  expect(settled[0]!.payload.decision, `settled decision = ${decision}`).toBe(decision)
  expect(settled[0]!.turnId, '①组内：settled bind.turnId ≡ 卡归属 turn').toBe(cardTurn)
  await expect(page.locator(`[data-exec-settled="${approvalId}"]`), 'UI 显示审批决定').toContainText(decision === 'approved' ? '已允许执行' : '已拒绝')

  // 恰一结算：同 turn 唯一终态且值 = turn.completed（failed/cancelled 不满足）。
  const terminals = events.filter(e => TERMINALS.has(e.type) && e.turnId === cardTurn)
  expect(terminals.length, '恰一结算：同 turn 终态恰一').toBe(1)
  expect(terminals[0]!.type, '终态值 = turn.completed').toBe('turn.completed')

  // decide POST wire 形：①组 bind.turnId ≡ 卡/（①②③ 全链第三点）；
  // ②组 payload.approvalId ≡ 卡/requested/settled。
  expect(decidePosts.length, '恰一 decide POST').toBe(1)
  expect(decidePosts[0]!.bind?.turnId, '①组内：decide POST bind.turnId ≡ 卡归属 turn').toBe(cardTurn)
  expect(decidePosts[0]!.payload?.approvalId, '②组内：decide POST payload.approvalId ≡ 卡 approvalId').toBe(approvalId)
  expect(decidePosts[0]!.payload?.decision, 'decide POST decision = 本腿决策').toBe(decision)

  // ③组组内等式（shim wire 日志）：child request approval_id = stdin 响应
  // approval_id；恰一请求行 + 恰一响应行；响应 decision = 本腿决策；
  // 与前两组**不互等**（kernel `appr-N` 命名空间分立）。
  const wire = wireLines(shim.wireLogPath)
  const reqLines = wire.filter(l => l.type === 'approval_request')
  const resLines = wire.filter(l => l.type === 'approval_response')
  expect(reqLines.length, '恰一 CLI approval_request 行').toBe(1)
  expect(resLines.length, '恰一 CLI 响应行（恰一结算 CLI 侧）').toBe(1)
  const childApprovalId = reqLines[0]!.approval_id
  expect(reqLines[0]!.tool_name, 'shim 请求 tool_name = WebSearch（C1-c 生产同形）').toBe(TOOL_NAME)
  // wire v2 代际 refit（T0-pw 专诊 2026-12-21）：0.1.155+ preview 门要约
  // complete digest（审批可批前提）——shim 的确定性探针 query = rig 对真
  // 引擎契约形的建模（真引擎 digest 携模型实 query；「不虚构」纪律的本意
  // = 零真实搜索行为，存续不变：shim 仅建模审批握手，搜索永不执行）。
  expect(reqLines[0]!.input_digest, 'wire v2：input_digest complete + query 字段（preview 门要约）').toEqual({
    state: 'complete',
    fields: { query: 'atlasweb wsearch1 shim probe' },
  })
  expect(reqLines[0]!.kind, 'wire v2：kind=network').toBe('network')
  expect(typeof reqLines[0]!.session_id, 'C1-c 五字段：session_id 在场').toBe('string')
  expect(resLines[0]!.approval_id, '③组内：child request approval_id = stdin 响应 approval_id').toBe(childApprovalId)
  expect(childApprovalId, '③组与前两组不互等：child 命名空间 ≠ kernel 命名空间').not.toBe(approvalId)
  expect(resLines[0]!.decision, 'CLI 响应 decision = 本腿决策').toBe(decision)
}

test('WSEARCH1 ①: approve — 工具名卡 + 三组组内等式 + 恰一结算（approved 形）', async ({ page }) => {
  test.setTimeout(120_000)
  const shim = makeApprovalShim()
  const host = await launchInstalledBinExecution(installed, { cliPath: shim.cliPath })
  const sse = await openApprovalLeg(page, host)
  try {
    await runApprovalLeg(page, host, shim, sse, 'approved')
  } finally {
    sse.close()
    host.close()
    shim.cleanup()
  }
})

test('WSEARCH1 ②: deny — 继承全部组内等式 + 恰一（denied 形，回合零悬挂）', async ({ page }) => {
  test.setTimeout(120_000)
  const shim = makeApprovalShim()
  const host = await launchInstalledBinExecution(installed, { cliPath: shim.cliPath })
  const sse = await openApprovalLeg(page, host)
  try {
    await runApprovalLeg(page, host, shim, sse, 'denied')
  } finally {
    sse.close()
    host.close()
    shim.cleanup()
  }
})
