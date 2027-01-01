// W-0143 卡 3（W43e）：executionController 按请求身份归并——planArms 视图
// 按 approvalId 归并（身份幂等取回 + 工作区切换清除）+ plan 决定状态机
// （sending/failed/verifying——回执前禁重复提交，超时正在核实禁重发）。
import { describe, expect, test } from 'bun:test'
import { ExecutionController, type ExecutionBinding, type ExecutionTransport, type PlanArmView } from '../src/execution/executionController.ts'

const BINDING: ExecutionBinding = { workspaceId: 'ws1', sessionId: 'sess1' }

const PLAN_VIEW: PlanArmView = {
  kind: 'plan' as const,
  digestState: 'complete',
  contentState: 'complete',
  content: '计划正文',
  version: 'a'.repeat(64),
  canApprove: true,
}

class FakeTransport implements ExecutionTransport {
  posts: Array<{ path: string; body: Record<string, unknown> }> = []
  failNext = false
  hangNext = false
  probeBody: unknown = { enabled: true, supportedV: 0 }
  pendingOnAttach = false
  async post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
    this.posts.push({ path, body: body as Record<string, unknown> })
    if (path === '/execution/probe') return { status: 200, body: this.probeBody }
    if (this.hangNext) return new Promise(() => {})
    if (this.failNext) return { status: 403, body: { code: 'approvalPreviewUnavailable', message: 'denied' } }
    return { status: 200, body: { type: 'turn.accepted', id: 'x', cursor: 'c', v: 0, ts: 0, bind: {}, payload: {} } }
  }
  async *openEventStream(): AsyncIterable<unknown> {
    if (this.pendingOnAttach) {
      yield {
        type: 'approval.requested',
        id: 'fixture-request',
        bind: { ...BINDING, turnId: 't1' },
        payload: { approvalId: 'ap-1' },
      }
    }
  }
}

type PlanFetchStub = (workspaceId: string, sessionId: string, approvalId: string) => Promise<{ status: 'ready' | 'unavailable'; view?: PlanArmView; approvalChannel?: { kind: string } }>

function makeController(transport = new FakeTransport(), fetchPlanArm?: PlanFetchStub, decideTimeoutMs?: number) {
  const controller = new ExecutionController(transport, {
    binding: () => BINDING,
    ...(fetchPlanArm !== undefined ? { fetchPlanArm } : {}),
    ...(decideTimeoutMs !== undefined ? { decideTimeoutMs } : {}),
  })
  return { controller, transport }
}

describe('W43e controller 按请求身份归并（planArms）', () => {
  test('loadPlanArm：取回视图按 approvalId 归并（ready 形含 view + approvalChannel 对象）', async () => {
    let calls = 0
    const { controller } = makeController(new FakeTransport(), async () => {
      calls += 1
      return { status: 'ready', view: PLAN_VIEW, approvalChannel: { kind: 'stream-json' } }
    })
    await controller.loadPlanArm('ap-1')
    const arm = controller.status.getSnapshot().planArms['ap-1']
    expect(arm?.status).toBe('ready')
    expect(arm?.view).toEqual(PLAN_VIEW)
    expect(arm?.approvalChannel).toEqual({ kind: 'stream-json' })
    // 身份幂等：同 approvalId 二次取回零重复外呼（正文按需取回一次性）
    await controller.loadPlanArm('ap-1')
    expect(calls).toBe(1)
    // 异请求身份独立
    await controller.loadPlanArm('ap-2')
    expect(calls).toBe(2)
    expect(controller.status.getSnapshot().planArms['ap-2']?.status).toBe('ready')
  })

  test('404/取回失败 → unavailable 形（计划审阅不可用显文基座——零视图材料）', async () => {
    const { controller } = makeController(new FakeTransport(), async () => ({ status: 'unavailable' }))
    await controller.loadPlanArm('ap-x')
    const arm = controller.status.getSnapshot().planArms['ap-x']
    expect(arm?.status).toBe('unavailable')
    expect(arm?.view).toBeUndefined()
  })

  test('工作区切换（attach 重置）→ planArms 清除（切换工作区清除旧正文与反馈）', async () => {
    const { controller } = makeController(new FakeTransport(), async () => ({ status: 'ready', view: PLAN_VIEW, approvalChannel: { kind: 'stream-json' } }))
    await controller.loadPlanArm('ap-1')
    expect(Object.keys(controller.status.getSnapshot().planArms)).toEqual(['ap-1'])
    await controller.attach() // 绑定不变但 attach 重置投影（工作区切换同缝）
    expect(controller.status.getSnapshot().planArms).toEqual({})
  })

  test('渲染环收口腿：unavailable 定形后 effect 重跑语义（守卫谓词拦）→ 零二次取回（fetcher 计数恒 1）', async () => {
    let calls = 0
    const { controller } = makeController(new FakeTransport(), async () => {
      calls += 1
      return { status: 'unavailable' }
    })
    await controller.loadPlanArm('ap-1') // 首取 → unavailable 定形
    expect(calls).toBe(1)
    expect(controller.status.getSnapshot().planArms['ap-1']?.status).toBe('unavailable')
    // effect 重跑语义：PlanCard effect 每次重渲染执行，shouldLoadPlanArm 守卫
    // （unavailable → false）拦触发 → loadPlanArm 零再调 → fetcher 计数不变。
    const planArm = controller.status.getSnapshot().planArms['ap-1']
    const { shouldLoadPlanArm } = await import('../src/views/ApprovalCard.tsx')
    if (shouldLoadPlanArm(planArm)) await controller.loadPlanArm('ap-1')
    expect(calls).toBe(1) // 零二次取回（404 渲染环风暴收口实证）
    // 刷新语义 = attach 重置清 → undefined → 守卫放行重取承接
    await controller.attach()
    const { shouldLoadPlanArm: guardAfterReset } = await import('../src/views/ApprovalCard.tsx')
    expect(guardAfterReset(controller.status.getSnapshot().planArms['ap-1'])).toBe(true)
  })
})

async function attachWithPending(controller: ExecutionController, transport: FakeTransport): Promise<void> {
  transport.pendingOnAttach = true
  const { promise, resolve } = Promise.withResolvers<void>()
  const unsubscribe = controller.status.subscribe(() => {
    if (controller.status.getSnapshot().pendingApprovals.some(approval => approval.approvalId === 'ap-1')) resolve()
  })
  try {
    await controller.attach()
    await promise
  } finally { unsubscribe() }
}

describe('W43e plan 决定状态机（sending/failed/verifying）', () => {
  test('decide 发起 → sending；成功回执 → 清（权威面 = settled 事件）', async () => {
    const { controller, transport } = makeController(new FakeTransport())
    await attachWithPending(controller, transport)
    const p = controller.decide('ap-1', 'approved')
    expect(controller.status.getSnapshot().planDecisions['ap-1']?.state).toBe('sending')
    await p
    expect(controller.status.getSnapshot().planDecisions['ap-1']).toBeUndefined()
    expect(transport.posts.some(x => x.path === '/execution/approval.decide')).toBe(true)
  })

  test('非 2xx → failed（决定未送达不得假装成功——fail-closed 显文基座）', async () => {
    const transport = new FakeTransport()
    transport.failNext = true
    const { controller } = makeController(transport)
    await attachWithPending(controller, transport)
    await controller.decide('ap-1', 'approved').catch(() => {})
    expect(controller.status.getSnapshot().planDecisions['ap-1']?.state).toBe('failed')
  })

  test('超时 → verifying（正在核实——重新查询禁重发）', async () => {
    const transport = new FakeTransport()
    transport.hangNext = true
    const { controller } = makeController(transport, undefined, 10)
    await attachWithPending(controller, transport)
    await controller.decide('ap-1', 'approved').catch(() => {})
    expect(controller.status.getSnapshot().planDecisions['ap-1']?.state).toBe('verifying')
  })
})
