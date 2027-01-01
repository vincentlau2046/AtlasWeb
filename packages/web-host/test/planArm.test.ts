import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readApprovalPreview } from '../src/execution/approvalPreview'
import { streamJsonApprovalRequest } from '../src/execution/upstream'
import type { PlanArmView } from '../src/execution/planArm'

/**
 * W43a 校验族（SDD 01x-plan W43a 镜像 + 工单卡 1）——kind=plan v1 消费面
 * 宿主域 TDD。Fixture = W43 卡 0 正式包实勘（docs/2026-12-23-w0143-shikan-0169.md）
 * 格①/格② 臂 JSON 逐字（registry 0.1.169 发布件活体；id 为运行时实例值，
 * plan content 为实勘合成 marker 文——零真实工程内容）。
 *
 * 契约钉形（SDD W43a 逐字）：
 * - 严格识别 ExitPlanMode → kind=plan → plan.v=1；
 * - input_digest.state 与 plan.content_state 分判禁混；
 * - content_state=complete 必须非空、≤65536 UTF-8 字节、version = 原始字节
 *   SHA-256 小写十六进制；
 * - 禁 trim 后算摘要、禁转换换行、禁自行读取 plan_file；
 * - absent/too_large/未知形一律不能肯定授权（fail-closed——F4 预注 1 结构性
 *   禁形：宿主永不启用 absent-approve 路径，unapprovable 形零 body 材料外泄）。
 */

// 格① default+通道+带文批准臂（实勘活体 pending 态逐字——批准前捕获）。
const SHIKAN_ARM_COMPLETE = {
  type: 'approval_request',
  approval_id: '575898f8-5d84-4912-b3ff-49fb731a87bc',
  operation_id: '5badb1da-d9da-4822-8638-e2dc4a895aba',
  tool_name: 'ExitPlanMode',
  kind: 'plan',
  input_digest: { state: 'complete', fields: {} },
  reason: 'ordinary_ask',
  plan: {
    v: 1,
    version: '124e77a5e9efca032fea238fa5dbc92e944fc06c04afc38ce126993971cea48f',
    content_state: 'complete',
    content: 'W43 卡 0 实勘 PLAN-A HEAD-MARKER：先建文件；TAIL-MARKER 完',
  },
  session_id: '0153cff8-647f-44a4-b8b9-75d5e1ad5637',
} as const

// 格② absent 臂（实勘活体逐字——content_state=absent，无 version/content）。
const SHIKAN_ARM_ABSENT = {
  type: 'approval_request',
  approval_id: 'ac39f9a2-d04e-4ff1-892f-50db56f33ed8',
  operation_id: 'c4f84ff0-470c-424c-81e1-445ab558121f',
  tool_name: 'ExitPlanMode',
  kind: 'plan',
  input_digest: { state: 'complete', fields: {} },
  reason: 'ordinary_ask',
  plan: { v: 1, content_state: 'absent' },
  session_id: 'e687eec5-b4f0-4e6c-ac59-de1be8941ecd',
} as const

const sha256hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex')

/** 组装 wire 行（引擎 stream-json 单行形）→ 解析器。 */
const parseArm = (arm: Record<string, unknown>) => streamJsonApprovalRequest(JSON.stringify(arm))

describe('W43a 识别族（严格 ExitPlanMode → kind=plan → plan.v=1）', () => {
  test('格① 全形臂：识别 kind=plan + plan.v=1 + complete 全对形（实勘活体）', () => {
    const req = parseArm(SHIKAN_ARM_COMPLETE)
    expect(req).not.toBeNull()
    expect(req!.toolName).toBe('ExitPlanMode')
    expect(req!.v2?.kind).toBe('plan')
    expect(req!.v2?.plan).toEqual(SHIKAN_ARM_COMPLETE.plan)
  })

  test('非 plan 臂（Bash command）→ 非计划臂：readApprovalPreview 走既 ordinary 分支零 plan 视图', () => {
    const preview = readApprovalPreview('Bash', 'command', { state: 'complete', fields: { command: 'ls' } }, undefined, 'ordinary_ask', SHIKAN_ARM_COMPLETE.plan)
    expect(preview.plan).toBeUndefined()
    expect(preview.canApprove).toBe(true) // 既 ordinary 形零回归
  })

  test('ExitPlanMode + kind≠plan（command）→ 非计划臂', () => {
    const req = parseArm({ ...SHIKAN_ARM_COMPLETE, kind: 'command' })
    expect(req).not.toBeNull()
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    expect(preview.plan).toBeUndefined()
  })

  test('kind=plan + plan 缺块 → 未知形 fail-closed（不能肯定授权）', () => {
    const req = parseArm({ ...SHIKAN_ARM_COMPLETE, plan: undefined })
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    expect(preview.plan).toBeDefined()
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
    expect(preview.canApprove).toBe(false)
  })

  test('kind=plan + plan.v≠1 → 未知形 fail-closed（严格 v=1）', () => {
    const bad = { ...SHIKAN_ARM_COMPLETE, plan: { ...SHIKAN_ARM_COMPLETE.plan, v: 2 } }
    const req = parseArm(bad)
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
  })
})

describe('W43a wire 捕获（解析器零丢 plan 块）', () => {
  test('streamJsonApprovalRequest 捕获 rec.plan 原样（格①）', () => {
    const req = parseArm(SHIKAN_ARM_COMPLETE)
    expect(req!.v2?.plan).toEqual(SHIKAN_ARM_COMPLETE.plan)
  })

  test('streamJsonApprovalRequest 捕获 rec.plan 原样（格② absent）', () => {
    const req = parseArm(SHIKAN_ARM_ABSENT)
    expect(req!.v2?.plan).toEqual(SHIKAN_ARM_ABSENT.plan)
  })

  test('plan 缺席臂行 → v2.plan undefined（零杜撰）', () => {
    const req = parseArm({ ...SHIKAN_ARM_COMPLETE, plan: undefined })
    expect(req!.v2?.plan).toBeUndefined()
  })
})

describe('W43a 分判禁混（input_digest.state ⊥ plan.content_state）', () => {
  test('格② absent 臂：digest=complete ∧ content_state=absent → absent 形如实（digest 完整不得豁免/混释 content 缺席）', () => {
    const req = parseArm(SHIKAN_ARM_ABSENT)
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    const plan = preview.plan!
    expect(plan.digestState).toBe('complete') // 分判：digest 维度原样在案
    expect(plan.contentState).toBe('absent') // 分判：content 维度独立判
    expect(plan.canApprove).toBe(false)
    expect(preview.canApprove).toBe(false)
  })

  test('矛盾组合腿（一致性守恒——F4 终裁）：content_state=complete ∧ digest.state≠complete → 畸形 fail-closed 零材料', () => {
    const content = '分判边界计划正文'
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'partial', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    const plan = preview.plan!
    expect(plan.contentState).toBe('unknown_form') // 守恒腿：矛盾 = 畸形（非「content 如实 complete」）
    expect(plan.canApprove).toBe(false)
    expect(plan.reason).toBe('bad_digest_state')
    expect(plan.content).toBeUndefined() // 零材料外泄（回票「全族恒零」折入后如实）
    expect(plan.version).toBeUndefined()
  })

  test('矛盾组合腿：digest.state 缺席 + complete 带文 → 畸形 fail-closed（complete ⇒ digest complete 不变式）', () => {
    const content = '守恒正文'
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.reason).toBe('bad_digest_state')
    expect(preview.plan!.content).toBeUndefined()
    expect(preview.plan!.version).toBeUndefined()
  })

  test('矛盾组合腿：content_state=absent ∧ digest.state≠complete → 畸形（非 engine_absent——引擎耦合 absent→complete）', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'partial', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, content_state: 'absent' })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.reason).toBe('bad_digest_state')
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('矛盾组合腿：content_state=too_large ∧ digest.state=complete → 畸形（引擎耦合 too_large→unavailable）', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, content_state: 'too_large' })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.reason).toBe('bad_digest_state')
  })
})

describe('W43a complete 校验族（非空 / ≤65536 UTF-8 字节 / version = 原始字节 SHA-256 小写 hex）', () => {
  test('格① 臂：全检过 → ready 形（content 逐字 + version 验真 + canApprove）', () => {
    const req = parseArm(SHIKAN_ARM_COMPLETE)
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    const plan = preview.plan!
    expect(plan.contentState).toBe('complete')
    expect(plan.content).toBe(SHIKAN_ARM_COMPLETE.plan.content)
    expect(plan.version).toBe(SHIKAN_ARM_COMPLETE.plan.version)
    expect(plan.canApprove).toBe(true)
    expect(preview.canApprove).toBe(true)
  })

  test('fixture 自洽腿：格① version = content 原始字节 SHA-256 小写 hex（重算恒等）', () => {
    expect(sha256hex(SHIKAN_ARM_COMPLETE.plan.content)).toBe(SHIKAN_ARM_COMPLETE.plan.version)
    expect(SHIKAN_ARM_COMPLETE.plan.version).toMatch(/^[0-9a-f]{64}$/)
  })

  test('空正文（content_state=complete + content=""）→ 不能肯定授权', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(''), content_state: 'complete', content: '' })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('65536 字节边界（恰界）→ 有效可批', () => {
    const content = 'x'.repeat(65_536)
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    expect(preview.plan!.contentState).toBe('complete')
    expect(preview.plan!.canApprove).toBe(true)
  })

  test('65537 字节（越界）→ 不能肯定授权', () => {
    const content = 'x'.repeat(65_537)
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('version 与 content 不符（篡改一 hex）→ 不能肯定授权（摘要不符 fail-closed）', () => {
    const content = '正文'
    const truth = sha256hex(content)
    const tampered = (truth[0] === '0' ? '1' : '0') + truth.slice(1)
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: tampered, content_state: 'complete', content })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('version 大写 hex → 不能肯定授权（小写十六进制钉形）', () => {
    const content = '正文'
    const upper = sha256hex(content).toUpperCase()
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: upper, content_state: 'complete', content })
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('content 非 string（number）→ 未知形 fail-closed', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex('x'), content_state: 'complete', content: 42 })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
  })
})

describe('W43a 摘要纪律（禁 trim 后算摘要 / 禁转换换行 / 禁自读 plan_file）', () => {
  test('尾随换行按原始字节算摘要（trim 实现即 RED）', () => {
    const content = '计划正文\n'
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    expect(preview.plan!.canApprove).toBe(true)
  })

  test('首尾空白按原始字节算摘要（trim 实现即 RED）', () => {
    const content = '  计划正文\t'
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    expect(preview.plan!.canApprove).toBe(true)
  })

  test('CRLF 按原始字节算摘要（换行转换实现即 RED）', () => {
    const content = '第一行\r\n第二行\r\n'
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    expect(preview.plan!.canApprove).toBe(true)
  })

  test('臂内 plan_file 字段零消费（禁自读 plan_file——验证纯函数只依 wire 值）', () => {
    const content = '纯 wire 计划'
    const base = { v: 1, version: sha256hex(content), content_state: 'complete', content }
    const withFile = { ...base, plan_file: '/etc/shadow' }
    const a = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask', base)
    const b = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask', withFile)
    expect(b.plan).toEqual(a.plan) // 结果逐字恒等——plan_file 零消费
    expect(JSON.stringify(b.plan)).not.toContain('/etc/shadow') // 视图零携带
  })
})

describe('W43a absent/too_large/未知形 fail-closed + F4 预注 1 结构性禁形（宿主侧）', () => {
  test('格② absent 臂：contentState=absent + canApprove=false（reason engine_absent）', () => {
    const req = parseArm(SHIKAN_ARM_ABSENT)
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    const plan = preview.plan!
    expect(plan.contentState).toBe('absent')
    expect(plan.canApprove).toBe(false)
    expect(plan.reason).toBe('engine_absent')
  })

  test('content_state=too_large（引擎耦合形 digest unavailable）→ 不能肯定授权（reason engine_too_large）', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'unavailable', reason: 'plan_too_large', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, content_state: 'too_large' })
    expect(preview.plan!.contentState).toBe('too_large')
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('content_state 未知值 → unknown_form fail-closed', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, content_state: 'weird_state' })
    expect(preview.plan!.contentState).toBe('unknown_form')
    expect(preview.plan!.canApprove).toBe(false)
  })

  test('结构性禁形：全部不可批形零 body 材料外泄（content/version 恒 undefined）', () => {
    const unapprovablePlans: unknown[] = [
      undefined, // 缺块
      { v: 2, content_state: 'complete', content: 'x', version: sha256hex('x') }, // v≠1
      { v: 1, content_state: 'absent' }, // 格②形
      { v: 1, content_state: 'too_large' },
      { v: 1, content_state: 'weird' },
      { v: 1, content_state: 'complete', content: '', version: sha256hex('') },
      { v: 1, content_state: 'complete', content: 'x'.repeat(65_537), version: sha256hex('x'.repeat(65_537)) },
      { v: 1, content_state: 'complete', content: 'x', version: 'deadbeef' },
    ]
    for (const plan of unapprovablePlans) {
      const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask', plan)
      const view = preview.plan!
      expect(view.canApprove).toBe(false)
      expect(view.content).toBeUndefined() // 预注 1：不可批形零正文材料
      expect(view.version).toBeUndefined() // 预注 1：不可批形零版本材料
      expect(typeof view.reason).toBe('string')
    }
  })
})

describe('W43a pending 挂起位（CP0 pending 样本 = 格① 活体——验证不裁决，kernel 权威）', () => {
  test('pending 臂 preview：canApprove 全形在位 + 视图零决定字段（裁决归 kernel 审批链）', () => {
    const req = parseArm(SHIKAN_ARM_COMPLETE)
    const preview = readApprovalPreview(req!.toolName, req!.v2?.kind, req!.inputDigest, undefined, req!.reason, req!.v2?.plan)
    expect(preview.canApprove).toBe(true) // 挂起待决——验证面放行呈现，裁决归 kernel
    const view = preview.plan
    if (view === undefined) throw new Error('expected a plan preview')
    expect('decision' in view).toBe(false)
    expect('settled' in view).toBe(false)
    expect(Object.keys(view).sort()).toEqual(['canApprove', 'content', 'contentState', 'digestState', 'kind', 'version']) // 键闭集
  })
})

describe('W43a 视图类型面（PlanArmView 键闭集——消费方 卡 3 面板契约）', () => {
  test('ready 形视图键闭集（无多余键上 wire）', () => {
    const content = '键闭集正文'
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, version: sha256hex(content), content_state: 'complete', content })
    const view: PlanArmView = preview.plan!
    expect(Object.keys(view).sort()).toEqual(['canApprove', 'content', 'contentState', 'digestState', 'kind', 'version'])
    expect(view.kind).toBe('plan')
    expect(view.digestState).toBe('complete')
    expect(view.contentState).toBe('complete')
  })

  test('unapprovable 形视图键闭集（reason 替代 content/version）', () => {
    const preview = readApprovalPreview('ExitPlanMode', 'plan', { state: 'complete', fields: {} }, undefined, 'ordinary_ask',
      { v: 1, content_state: 'absent' })
    expect(Object.keys(preview.plan!).sort()).toEqual(['canApprove', 'contentState', 'digestState', 'kind', 'reason'])
  })
})
