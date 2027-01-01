// B3 切片（工单 docs/2026-11-27-b3-deliverables-status-settings-wave.md §3 门1）
// 三新视图 SSR 形断言：StatusStrip（产品状态条）/ DeliverablesCard（交付物卡，
// F8 不造假——只基于 ConversationModel 真实输出 + 差异登记明示）/ SettingsPanel
// （F9 无空壳开关——只渲染注入的受支持设置面，host 缺席零渲染 fail-closed）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { StatusStrip, type StatusStripProps } from '../src/views/StatusStrip.tsx'
import { DeliverablesCard, detailLayout } from '../src/views/DeliverablesCard.tsx'
import { SettingsPanel, type ThemeSettingsLike } from '../src/settings/settingsPanel.tsx'
import type { ExecutionStatusModel } from '../src/execution/executionController.ts'
import { emptyConversation, type ConversationModel } from '../src/projection.ts'

function status(over: Partial<ExecutionStatusModel> = {}): ExecutionStatusModel {
  return {
    phase: 'ready',
    queue: { runningTurnId: null, queuedTurnIds: [] },
    pendingApprovals: [],
    settledApprovals: [],
    planArms: {},
    planDecisions: {},
    stream: { turnId: null, text: '' },
    lastCursor: null,
    ...over,
  }
}

describe('B3 StatusStrip（shell.bottom 产品状态条）', () => {
  test('renders phase + running turn + pending approvals', () => {
    const html = renderToString(
      <StatusStrip
        status={status({
          queue: { runningTurnId: 'turn-1', queuedTurnIds: ['t2'] },
          pendingApprovals: [{ approvalId: 'a1', turnId: 'turn-1' }],
        })}
      />,
    )
    expect(html).toContain('data-status-strip')
    expect(html).toContain('data-strip-phase="ready"')
    expect(html).toContain('data-strip-running="turn-1"')
    expect(html).toContain('data-strip-queued="1"')
    expect(html).toContain('data-strip-pending="1"')
  })

  test('surfaces stream/command errors distinctly', () => {
    const html = renderToString(
      <StatusStrip status={status({ streamError: { code: 'stream', message: 'broken' } })} />,
    )
    expect(html).toContain('data-strip-stream-error')
    const html2 = renderToString(
      <StatusStrip status={status({ error: { code: 'denied', message: 'no' } })} />,
    )
    expect(html2).toContain('data-strip-error')
  })

  test('idle phase renders strip with idle marker (mounted only when execution channel exists)', () => {
    const html = renderToString(<StatusStrip status={status({ phase: 'idle' })} />)
    expect(html).toContain('data-status-strip')
    expect(html).toContain('data-strip-phase="idle"')
  })
})

describe('B3 DeliverablesCard（F8 转录推导 · 不造假）', () => {
  test('empty conversation → zero render', () => {
    expect(renderToString(<DeliverablesCard conversation={(emptyConversation as (id: string) => ConversationModel)('s1')} />)).toBe('') // W-FC-5 注记：契约 0 参，实参运行时被忽略，arity cast 零语义变更
  })

  test('derives from real kernel output: activity count + last assistant text + derived-source notice', () => {
    // W-FC-5 注记：fixture 宽形（createdAt 数值等）经 unknown 桥收窄，消费面零依赖差异字段。
    const conversation = {
      ...(emptyConversation as (id: string) => ConversationModel)('s1'), // W-FC-5 注记：同上 arity cast
      messages: [
        {
          id: 'm1', role: 'user' as const, createdAt: 1,
          blocks: [{ kind: 'text' as const, text: 'make a file' }],
        },
        {
          id: 'm2', role: 'assistant' as const, createdAt: 2,
          blocks: [
            { kind: 'activity' as const, label: 'Write' },
            { kind: 'activity' as const, label: 'Bash' },
            { kind: 'text' as const, text: 'Done — created hello.ts and ran the tests.' },
          ],
        },
      ],
    } as unknown as ConversationModel
    const html = renderToString(<DeliverablesCard conversation={conversation} />)
    expect(html).toContain('data-deliverables')
    expect(html).toContain('data-deliverables-activities="2"')
    expect(html).toContain('data-deliverables-summary')
    expect(html).toContain('Done — created hello.ts')
    // F8 差异登记明示（工单 §4）：卡面自陈「转录推导」，不虚构文件清单
    expect(html).toContain('data-deliverables-derived')
  })
})

describe('B3 SettingsPanel（F9 只展示受支持设置有效值）', () => {
  // W-UI-1 T1：mock 形随契约对齐改包裹形（ThemeSettingsLike.getSnapshot →
  // { value } ≅ web-brand ThemeSettingsStore 真线形）；section 引用稳定
  //（useSyncExternalStore getSnapshot 缓存钉）。
  const host = (snapshot?: Partial<{ preference: string; fontSize: number; codeFontSize: number; terminalFontSize: number }>): ThemeSettingsLike => {
    const section = {
      preference: 'system', fontSize: 16, codeFontSize: 13, terminalFontSize: 13,
      textFontFamily: '', codeFontFamily: '', terminalFontFamily: '', ...snapshot,
    }
    return {
      getSnapshot: () => ({ value: section }),
      set: () => {},
      subscribe: () => () => {},
    }
  }

  test('no host injected → zero render (fail-closed, 无空壳开关)', () => {
    expect(renderToString(<SettingsPanel themeHost={null} />)).toBe('')
  })

  test('renders only supported settings with current valid values', () => {
    const html = renderToString(
      <SettingsPanel themeHost={host({ preference: 'dark', fontSize: 18 })} defaultOpen />,
    )
    expect(html).toContain('data-settings-panel')
    expect(html).toContain('data-settings-preference="dark"')
    expect(html).toContain('data-settings-field="fontSize"')
    expect(html).toContain('18')
    // 受支持值域三支在场（light|dark|system）
    expect(html).toContain('data-settings-option="light"')
    expect(html).toContain('data-settings-option="dark"')
    expect(html).toContain('data-settings-option="system"')
  })

  test('closed by default: toggle present, panel absent', () => {
    const html = renderToString(<SettingsPanel themeHost={host()} />)
    expect(html).toContain('data-settings-toggle')
    expect(html).not.toContain('data-settings-panel')
  })
})

// StatusStripProps 面冻结（视图纯投影 props 形，惯例对齐 QueueListProps）
type _PropsCheck = StatusStripProps

// —— B3 增量①：WorkspaceListPanel（发现列表选择 UI；选择 ≠ 授权纪律）——
import { WorkspaceListPanel } from '../src/views/WorkspaceListPanel.tsx'

describe('B3 WorkspaceListPanel（增量① 发现列表）', () => {
  test('列表渲染：data-workspace-list + 逐项 option 锚点 + 选中标记', () => {
    const html = renderToString(
      <WorkspaceListPanel
        workspaces={[{ workspaceId: 'ws-a' }, { workspaceId: 'ws-b' }]}
        selectedId='ws-b'
        onSelect={() => {}}
      />,
    )
    expect(html).toContain('data-workspace-list')
    expect(html).toContain('data-workspace-option="ws-a"')
    expect(html).toContain('data-workspace-option="ws-b"')
    expect(html).toContain('data-workspace-selected="ws-b"')
    expect(html).not.toContain('data-workspace-selected="ws-a"')
  })

  test('无选中：零 selected 标记；空列表 → 零渲染（fail-closed 非占位）', () => {
    const none = renderToString(
      <WorkspaceListPanel workspaces={[{ workspaceId: 'ws-a' }]} selectedId={null} onSelect={() => {}} />,
    )
    expect(none).toContain('data-workspace-option="ws-a"')
    expect(none).not.toContain('data-workspace-selected')
    expect(renderToString(<WorkspaceListPanel workspaces={[]} selectedId={null} onSelect={() => {}} />)).toBe('')
  })
})

describe('workbench detail layout', () => {
  test('uses the remaining workbench width, including the exact docking boundary', () => {
    expect(detailLayout(819, 420, false).overlay).toBe(true)
    expect(detailLayout(820, 420, false)).toEqual({ overlay: false, width: 340 })
    expect(detailLayout(980, 420, false)).toEqual({ overlay: false, width: 420 })
  })

  test('a larger preference yields to the conversation and returns after widening', () => {
    expect(detailLayout(980, 720, false).width).toBe(500)
    expect(detailLayout(1200, 720, false).width).toBe(720)
    expect(detailLayout(1200, 720, true).overlay).toBe(true)
  })
})
