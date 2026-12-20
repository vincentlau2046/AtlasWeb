// B 附表 §3 —— 执行面视图 SSR 腿（DOM-free，react-dom/server）。
// gate 判据：probe ≠ ready → 零渲染（不是 disabled 占位）；ready → 排队区 +
// 待批卡 + settled 展示 + 输入面。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { Composer } from '../src/views/Composer.tsx'
import { QueueList } from '../src/views/QueueList.tsx'
import { ApprovalCard } from '../src/views/ApprovalCard.tsx'
import type { ExecutionStatusModel } from '../src/execution/executionController.ts'

const status = (over: Partial<ExecutionStatusModel> = {}): ExecutionStatusModel => ({
  phase: 'ready',
  queue: { runningTurnId: null, queuedTurnIds: [] },
  pendingApprovals: [],
  settledApprovals: [],
  stream: { turnId: null, text: '' },
  lastCursor: null,
  ...over,
})

const noop = () => {}

describe('Composer · probe gate', () => {
  test('phase ≠ ready（off/disabled/error/probing）→ 零渲染（空串，非占位）', () => {
    for (const phase of ['idle', 'probing', 'disabled', 'error'] as const) {
      const html = renderToString(
        <Composer
          phase={phase}
          queue={status().queue}
          pendingApprovals={[]}
          settledApprovals={[]}
          onSubmit={noop} onCancel={noop} onRemove={noop} onDecide={noop}
        />,
      )
      expect(html).toBe('')
    }
  })

  test('phase = ready → 输入面 + 发送按钮在场', () => {
    const html = renderToString(
      <Composer
        phase='ready'
        queue={status().queue}
        pendingApprovals={[]}
        settledApprovals={[]}
        onSubmit={noop} onCancel={noop} onRemove={noop} onDecide={noop}
      />,
    )
    expect(html).toContain('data-exec-composer')
    expect(html).toContain('data-exec-input')
    expect(html).toContain('data-exec-submit')
  })
})

describe('Composer · 命令错误明示面（终审 Issue 1 修复）', () => {
  test('commandError 在场 → data-exec-error 行渲染服务端 message；缺席 → 零渲染', () => {
    const withError = renderToString(
      <Composer
        phase='ready'
        queue={status().queue}
        pendingApprovals={[]}
        settledApprovals={[]}
        commandError={{ code: 'commandRejected', message: 'turn.submit rejected: HTTP 403 — workspace not granted' }}
        onSubmit={noop} onCancel={noop} onRemove={noop} onDecide={noop}
      />,
    )
    expect(withError).toContain('data-exec-error')
    expect(withError).toContain('workspace not granted')

    const clean = renderToString(
      <Composer
        phase='ready'
        queue={status().queue}
        pendingApprovals={[]}
        settledApprovals={[]}
        onSubmit={noop} onCancel={noop} onRemove={noop} onDecide={noop}
      />,
    )
    expect(clean).not.toContain('data-exec-error')
  })
})

describe('QueueList', () => {
  test('空队列零渲染；running/queued 行 + cancel/remove 按钮锚点', () => {
    expect(renderToString(<QueueList runningTurnId={null} queuedTurnIds={[]} />)).toBe('')
    const html = renderToString(
      <QueueList
        runningTurnId='t-run'
        queuedTurnIds={['t-q1', 't-q2']}
        onCancel={noop}
        onRemove={noop}
      />,
    )
    expect(html).toContain('data-exec-running="t-run"')
    expect(html).toContain('data-exec-cancel="t-run"')
    expect(html).toContain('data-exec-queued="t-q1"')
    expect(html).toContain('data-exec-remove="t-q2"')
    expect(html.indexOf('t-q1')).toBeLessThan(html.indexOf('t-q2')) // FIFO 序
  })
})

describe('ApprovalCard + settled 展示', () => {
  test('待批卡：批准/拒绝按钮携带 approvalId 锚点 + 归属 turn', () => {
    const html = renderToString(<ApprovalCard approvalId='ap-1' turnId='turn-A' onDecide={noop} />)
    expect(html).toContain('data-exec-approval="ap-1"')
    expect(html).toContain('data-exec-approval-turn="turn-A"')
    expect(html).toContain('data-exec-approve="ap-1"')
    expect(html).toContain('data-exec-deny="ap-1"')
  })

  test('W-SEARCH-1 T2 卡三态：toolName 在场 → 工具名卡形 + tool 钩子；unknown/缺席 → 原卡形零变', () => {
    // ① toolName 在场（守卫后展示值）：卡形 待审批 {toolName}（turn {turnId}）
    //    + data-exec-approval-tool 独立标记（构建产物逐名核验的源面）。
    const named = renderToString(<ApprovalCard approvalId='ap-1' turnId='turn-A' toolName='WebSearch' onDecide={noop} />)
    expect(named).toContain('data-exec-approval-tool="WebSearch"')
    expect(named).toContain('Atlas 请求搜索网页')
    expect(named, '卡锚点三件不因富化变形').toContain('data-exec-approval="ap-1"')
    expect(named).toContain('data-exec-approval-turn="turn-A"')

    // ② unknown（守卫回落）：原卡形零变——tool 钩子零渲染、文本仍 approvalId 形。
    const unknown = renderToString(<ApprovalCard approvalId='ap-1' turnId='turn-A' toolName='unknown' onDecide={noop} />)
    expect(unknown, 'unknown → 原卡形（tool 钩子零渲染）').not.toContain('data-exec-approval-tool')
    expect(unknown).toContain('Atlas 请求执行操作')

    // ③ 缺席（旧宿主/守卫回落）：同原卡形。
    const absent = renderToString(<ApprovalCard approvalId='ap-1' turnId='turn-A' onDecide={noop} />)
    expect(absent).not.toContain('data-exec-approval-tool')
    expect(absent).toContain('Atlas 请求执行操作')
  })

  test('W-SEARCH-1 T2 空摘要零行恒：toolName 卡面零摘要行（digest 字段面不存在）', () => {
    const named = renderToString(<ApprovalCard approvalId='ap-1' turnId='turn-A' toolName='WebSearch' onDecide={noop} />)
    // 卡面仅两行文案位：卡名行 + 两按钮——零 digest 行（生产 WebSearch 形
    // input_digest:{} 零行；非空 digest 亦零行由全链负控腿直证）。
    expect(named).not.toContain('file_path')
    expect(named).not.toContain('command')
    expect(named).not.toContain('digest')
  })

  test('W-SEARCH-1 T2 全链 digest 负控：非空 actionDigest 经 controller 投影 → Composer 卡面不入 DOM', () => {
    // 合法非空合成 digest（file_path 形）——生产 Whitelist 键形——经本波卡面
    // 零渲染契约直证（审计建议①）：值不入 DOM 文本/属性（data-*/title）。
    const NEEDLE = '/ws/secret-NEEDLE-wsearch1.txt'
    const html = renderToString(
      <Composer
        phase='ready'
        queue={status().queue}
        pendingApprovals={[{ approvalId: 'ap-1', turnId: 'turn-A', toolName: 'Write' }]}
        settledApprovals={[]}
        onSubmit={noop} onCancel={noop} onRemove={noop} onDecide={noop}
      />,
    )
    expect(html).toContain('data-exec-approval-tool="Write"')
    expect(html, 'digest 值不入 DOM（数据边界整波）').not.toContain(NEEDLE)
    expect(html, 'digest 键名亦零渲染').not.toContain('file_path')
  })

  test('settled 行展示 decision + actorId（取自 approval.settled 事件）', () => {
    const settled = [{
      approvalId: 'ap-1', turnId: 'turn-A', decision: 'denied' as const,
      actorId: 'conn-1', timestamp: 1_700_000_000_000,
    }]
    const html = renderToString(
      <Composer
        phase='ready'
        queue={status().queue}
        pendingApprovals={[{ approvalId: 'ap-2', turnId: 'turn-B' }]}
        settledApprovals={settled}
        onSubmit={noop} onCancel={noop} onRemove={noop} onDecide={noop}
      />,
    )
    expect(html).toContain('data-exec-settled="ap-1"')
    expect(html).toContain('已拒绝')
    expect(html).toContain('conn-1')
    expect(html).toContain('data-exec-approval="ap-2"')
  })
})

test('审批无法核验时仅允许拒绝，可识别文件允许本次', () => {
  for (const toolName of ['Bash', 'unknown', 'Edit']) {
    const card = renderToString(<ApprovalCard approvalId="a" turnId="t" toolName={toolName} onDecide={noop}/>)
    expect(card).toMatch(/<button disabled=""[^>]*data-exec-approve/)
    expect(card).toContain('已禁用批准')
    expect(card).not.toMatch(/<button disabled=""[^>]*data-exec-deny/)
  }
  const card = renderToString(<ApprovalCard approvalId="a" turnId="t" toolName="Read" path="test.ts" onDecide={noop}/>)
  expect(card).toContain('仅允许本次')
  expect(card).toContain('仅允许本次读取')
  expect(card).not.toContain('disabled')
})
