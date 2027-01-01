// W-0143 卡 3（W43c/e 面板域）：PlanCard SSR 契约钉形——七要素显文（漏-A）+
// 预注 1 结构性禁形（不可批形/不可用形零 data-approve）+ 决定面（批准此版
// 确认框默认焦点取消 / 拒绝禁显示成已退回）+ 状态族（已批准等待执行/已拒绝/
// 决定失败/正在核实）+ 安全渲染（P3：HTML/外链/远程图零注入）。
import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlanCard, PlanConfirmFace, shouldLoadPlanArm, type PlanCardProps, type PlanCardView } from '../src/views/ApprovalCard'

const READY_VIEW: PlanCardView = {
  kind: 'plan' as const,
  digestState: 'complete',
  contentState: 'complete',
  content: '第一步：建立基线\n第二步：收口',
  version: 'abcdef1234567890' + '0'.repeat(48),
  canApprove: true,
}

const base = (over: Partial<PlanCardProps> = {}): PlanCardProps => ({
  approvalId: 'ap-1',
  turnId: 'turn-9',
  workspaceId: 'ws1',
  sessionId: 'sess1',
  planArm: { status: 'ready', view: READY_VIEW, approvalChannel: { kind: 'stream-json' } },
  modeLabel: 'default',
  onDecide: () => {},
  ...over,
})

describe('PlanCard 七要素显文（SDD 页面 2 子集 + W43 漏-A）', () => {
  test('ready 全形：项目/会话/提交顺序/摘要短码/完整原文/content_state/是否有额外权限 + 判据行（模式×通道）', () => {
    const html = renderToStaticMarkup(<PlanCard {...base()} />)
    expect(html).toContain('data-plan-workspace="ws1"')
    expect(html).toContain('data-plan-session="sess1"')
    expect(html).toContain('data-plan-turn="turn-9"')
    expect(html).toContain('data-plan-shortcode="abcdef1234567890"') // 摘要短码仅供辨识（16 hex）
    expect(html).toContain('data-plan-content-state="complete"')
    expect(html).toContain('data-plan-extra-perms') // 是否有额外权限（第二层 = 未报告）
    expect(html).toContain('data-plan-content') // 完整原文
    expect(html).toContain('第一步：建立基线')
    expect(html).toContain('data-plan-channel') // 基点 3 判据显文（通道对象驱动）
    expect(html).toContain('stream-json')
    expect(html).toContain('data-plan-mode="default"') // 观测模式驱动（非静态推断）
  })

  test('auto/bypass+通道：判据行走观测模式（计划回路开形——非模式名静态推断）', () => {
    const html = renderToStaticMarkup(<PlanCard {...base({ modeLabel: 'auto' })} />)
    expect(html).toContain('data-plan-mode="auto"')
  })
})

describe('PlanCard 决定面（SDD 页面 4 子集）', () => {
  test('批准此版 = 确认门：初始零 data-exec-approve（确认框承载）；确认框含版本与影响 + 原策略执行明示 + 取消默认焦点', () => {
    const card = renderToStaticMarkup(<PlanCard {...base()} />)
    expect(card).not.toContain('data-exec-approve') // 初始面零批准位（确认门后置）
    expect(card).toContain('data-plan-approve-init') // 批准此版入口
    const confirm = renderToStaticMarkup(<PlanConfirmFace shortcode="abcdef123456" onApprove={() => {}} onCancel={() => {}} />)
    expect(confirm).toContain('data-exec-approve')
    expect(confirm).toContain('abcdef123456') // 版本短码确认
    expect(confirm).toContain('原权限策略') // 工具仍按原策略执行明示
    expect(confirm).toContain('autofocus') // 确认框默认焦点放取消
    expect(confirm).toContain('data-plan-confirm-cancel')
  })

  test('零 Always/批量/快捷键面（第二层明令）', () => {
    const html = renderToStaticMarkup(<PlanCard {...base()} />) + renderToStaticMarkup(<PlanConfirmFace shortcode="x" onApprove={() => {}} onCancel={() => {}} />)
    expect(html).not.toContain('始终允许')
    expect(html).not.toContain('批量')
  })

  test('拒绝直达（明确不授权本版执行）+ 决定面禁「已退回」字样', () => {
    const html = renderToStaticMarkup(<PlanCard {...base({ settledDecision: 'denied' })} />)
    expect(html).toContain('data-exec-deny')
    expect(html).toContain('已拒绝')
    expect(html).not.toContain('已退回')
  })
})

describe('PlanCard 状态族（SDD 页面 5 子集——权威面）', () => {
  test('settled approved → 已批准，等待执行；denied → 已拒绝', () => {
    expect(renderToStaticMarkup(<PlanCard {...base({ settledDecision: 'approved' })} />)).toContain('已批准，等待执行')
    expect(renderToStaticMarkup(<PlanCard {...base({ settledDecision: 'denied' })} />)).toContain('已拒绝')
  })

  test('决定失败臂（漏-B）：failed → 决定失败显文 + 可重试；verifying → 正在核实 + 禁重发', () => {
    const failed = renderToStaticMarkup(<PlanCard {...base({ planDecision: { state: 'failed' } })} />)
    expect(failed).toContain('决定失败')
    const verifying = renderToStaticMarkup(<PlanCard {...base({ planDecision: { state: 'verifying' } })} />)
    expect(verifying).toContain('正在核实')
    expect(verifying).not.toContain('data-plan-approve-init') // 禁重发
    const sending = renderToStaticMarkup(<PlanCard {...base({ planDecision: { state: 'sending' } })} />)
    expect(sending).toContain('data-plan-busy') // 回执前禁重复提交
  })
})

describe('预注 1 结构性禁形（不可批形/不可用形零 data-approve——TDD 结构腿）', () => {
  const unapprovable: Array<[string, PlanCardProps['planArm'], string]> = [
    ['absent', { status: 'ready', view: { ...READY_VIEW, contentState: 'absent', content: undefined, version: undefined, canApprove: false, reason: 'engine_absent' }, approvalChannel: { kind: 'stream-json' } }, '无计划正文'],
    ['too_large', { status: 'ready', view: { ...READY_VIEW, contentState: 'too_large', content: undefined, version: undefined, canApprove: false, reason: 'engine_too_large' }, approvalChannel: { kind: 'stream-json' } }, '计划正文超限'],
    ['unknown_form', { status: 'ready', view: { ...READY_VIEW, contentState: 'unknown_form', content: undefined, version: undefined, canApprove: false, reason: 'version_mismatch' }, approvalChannel: { kind: 'stream-json' } }, '无法核对'],
    ['unavailable', { status: 'unavailable' }, '计划审阅不可用'],
    ['loading', { status: 'loading' }, '正在取回'],
  ]
  for (const [name, planArm, face] of unapprovable) {
    test(`${name}：零 data-exec-approve + 零批准此版入口 + 拒绝在位 + ${face} 显文`, () => {
      const html = renderToStaticMarkup(<PlanCard {...base({ planArm })} />)
      expect(html).not.toContain('data-exec-approve')
      expect(html).not.toContain('data-plan-approve-init')
      expect(html).toContain('data-exec-deny')
      expect(html).toContain(face)
    })
  }
})

describe('PlanCard 取回触发守卫（review 必改折入——unavailable 渲染环收口）', () => {
  test('守卫真值表：undefined 才触发；loading/ready/unavailable 定形零自动重查', () => {
    expect(shouldLoadPlanArm(undefined)).toBe(true)
    expect(shouldLoadPlanArm({ status: 'loading' })).toBe(false)
    expect(shouldLoadPlanArm({ status: 'ready', view: READY_VIEW, approvalChannel: { kind: 'stream-json' } })).toBe(false)
    expect(shouldLoadPlanArm({ status: 'unavailable' })).toBe(false) // 404 长挂显文形零渲染环重取
  })
})

describe('PlanCard 安全渲染（P3——HTML/外链/远程图零注入、外部网络零请求）', () => {
  const hostile = '计划 A\n<script>alert(1)</script>\n<img src="https://evil.example/x" onerror="p()">\n[点我](https://evil.example)\njavascript:alert(2)'
  const props = base({
    planArm: { status: 'ready', view: { ...READY_VIEW, content: hostile }, approvalChannel: { kind: 'stream-json' } },
  })

  test('原文态：文本原样呈现（React 转义——零元素注入）', () => {
    const html = renderToStaticMarkup(<PlanCard {...props} />)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img ')
    expect(html).not.toContain('<a ')
  })

  test('安全渲染态（切换后同域）：零 script/img/anchor 元素 + 零远程取址属性', () => {
    const html = renderToStaticMarkup(<PlanCard {...props} renderMode="safe" />)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img ')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
    expect(html).toContain('data-plan-safe')
  })

  test('渲染切换在位（原文 ⇔ 安全渲染——SDD 页面 3）', () => {
    expect(renderToStaticMarkup(<PlanCard {...base()} />)).toContain('data-plan-render-toggle')
  })
})
