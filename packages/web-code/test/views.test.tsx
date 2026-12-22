// T6-A Task 8 RED: 四视图 SSR 腿（DOM-free，react-dom/server）——
// RF2 空态 / RF3 标注可见 / RF5 有界渲染。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { ConversationView } from '../src/views/ConversationView.tsx'
import { messagePlainText } from '../src/views/ConversationView.tsx'
import { ThinkingPanel } from '../src/views/ConversationView.tsx'
import { Composer } from '../src/views/Composer.tsx'
import { NavigationColumnView } from '../src/views/NavigationColumnView.tsx'
import { emptyConversation, modelFromProjection, type ConversationModel, type MessageVM } from '../src/projection.ts'

const ROWS = [
  { id: 's1', title: 'Session one', messageCount: 4, updatedAt: '2026-11-20T01:00:00Z' },
  { id: 's2', title: null, messageCount: null, updatedAt: '2026-11-19T01:00:00Z' },
]

const RESULTS = [{ sessionId: 's1', messageId: 'm1', snippet: '…hello world…' }]

describe('NavigationColumnView', () => {
  const base = {
    sessions: ROWS, listStatus: 'ready' as const,
    searchResults: [] as typeof RESULTS, searchQuery: '',
    onOpenSession: () => {}, onSearch: () => {},
  }

  test('RF2: an empty repo renders the empty state, not a blank or crash', () => {
    const html = renderToString(<NavigationColumnView {...base} sessions={[]} />)
    expect(html).toContain('data-empty-state')
    expect(html.length).toBeGreaterThan(50)
  })

  test('session rows render titles and stable order', () => {
    const html = renderToString(<NavigationColumnView {...base} />)
    expect(html.indexOf('Session one')).toBeLessThan(html.indexOf('未命名会话'))
    expect(html).toContain('Session one')
    expect(html).toContain('未命名会话')
  })

  test('search results render snippets', () => {
    const html = renderToString(<NavigationColumnView {...base} searchResults={RESULTS} searchQuery='hello' />)
    expect(html).toContain('…hello world…')
  })

  test('the selected session row carries data-selected (W-UI-V 选中态)', () => {
    const html = renderToString(<NavigationColumnView {...base} selectedId='s2' />)
    expect(html).toContain('data-session-id="s2"')
    expect(html).toContain('data-selected="true"')
    // 选中态恰一行：s1 行不带 data-selected。
    const s1Row = html.slice(html.indexOf('data-session-id="s1"'), html.indexOf('data-session-id="s2"'))
    expect(s1Row).not.toContain('data-selected')
  })

  test('an error list status renders the error annotation, not a crash', () => {
    const html = renderToString(
      <NavigationColumnView {...base} sessions={[]} listStatus='error' listError={{ code: 'scopeDenied', message: 'session list denied' }} />,
    )
    expect(html).toContain('data-list-error')
    expect(html).toContain('scopeDenied')
    expect(html).toContain('session list denied')
  })

  test('A1: a session-request 401 renders the reopen guidance (atlasweb 重开指引, 兑换失败区分面)', () => {
    const html = renderToString(
      <NavigationColumnView {...base} sessions={[]} listStatus='error' listError={{ code: 'unauthorized', message: 'unexpected envelope kind: HTTP 401' }} />,
    )
    expect(html).toContain('data-list-error')
    expect(html).toContain('unauthorized')
    // 重开指引：指回 atlasweb 命令（与 boot 兑换失败恢复面同词汇族）。
    expect(html).toContain('atlasweb')
    expect(html).toContain('新链接')
  })
})

// —— W-USE-2 T2（S2/S3）：行级 hover 菜单 + 删除确认框 + 行内重命名。
// 视图纯展示层（受控 props：pendingDeleteId/renamingId 由装配面持有）；
// 悬停显隐归 CSS（hover/focus-within），SSR 判据 = 标记与 aria 面。
// 删除 = 破坏性动作 = 确认框（role=dialog + aria-modal，§2 a11y）+ 文案
// 如实（「从列表移除」——转录数据保留）。
describe('NavigationColumnView — W-USE-2 T2 会话菜单面', () => {
  const base = {
    sessions: ROWS, listStatus: 'ready' as const,
    searchResults: [] as typeof RESULTS, searchQuery: '',
    onOpenSession: () => {}, onSearch: () => {},
    onRequestDelete: () => {}, onConfirmDelete: () => {}, onCancelDelete: () => {},
    onRequestRename: () => {}, onRenameSubmit: () => {}, onRenameCancel: () => {},
  }

  test('每行 hover 菜单：删除/重命名动作钮 + aria-label（icon-only 面）', () => {
    const html = renderToString(<NavigationColumnView {...base} />)
    expect(html).toContain('data-session-menu')
    expect((html.match(/data-session-action="delete"/g) ?? []).length).toBe(2)
    expect((html.match(/data-session-action="rename"/g) ?? []).length).toBe(2)
    expect(html).toContain('aria-label="移除会话"')
    expect(html).toContain('aria-label="重命名会话"')
  })

  test('零回归：无删除/重命名 handler（只读宿主）零菜单', () => {
    const html = renderToString(<NavigationColumnView {...base} onRequestDelete={undefined} onConfirmDelete={undefined} onCancelDelete={undefined} onRequestRename={undefined} onRenameSubmit={undefined} onRenameCancel={undefined} />)
    expect(html).not.toContain('data-session-menu')
  })

  test('删除确认框：pendingDeleteId 在场 → role=dialog + aria-modal + 确认/取消 + 如实文案', () => {
    const html = renderToString(<NavigationColumnView {...base} pendingDeleteId='s1' />)
    expect(html).toMatch(/role="dialog"[^>]*aria-modal="true"|aria-modal="true"[^>]*role="dialog"/)
    expect(html).toContain('data-confirm-delete')
    expect(html).toContain('data-cancel-delete')
    // 如实文案（tombstone 语义：数据保留，仅列表移除）。
    expect(html).toContain('保留在本地')
    // 零态：无 pending → 无框。
    const idle = renderToString(<NavigationColumnView {...base} />)
    expect(idle).not.toContain('role="dialog"')
  })

  test('行内重命名：renamingId 在场 → data-rename-input 预填当前标题 + 提交/取消', () => {
    const html = renderToString(<NavigationColumnView {...base} renamingId='s1' />)
    expect(html).toContain('data-rename-input')
    expect(html).toContain('value="Session one"')
    expect(html).toContain('data-rename-submit')
    expect(html).toContain('data-rename-cancel')
    const idle = renderToString(<NavigationColumnView {...base} />)
    expect(idle).not.toContain('data-rename-input')
  })
})

describe('ConversationView', () => {
  const seeded = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: 'hello' }] },
      { id: 'm2', role: 'assistant', createdAt: null, blocks: [{ kind: 'activity', label: 'Reading src/app.ts', status: 'done' }] },
    ],
    truncated: false,
  }

  test('RF2: an empty conversation renders the empty state', () => {
    const model = modelFromProjection(null)
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('data-empty-state')
  })

  test('text and activity blocks render their content', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('hello')
    expect(html).toContain('Reading src/app.ts')
    expect(html).toContain('done')
  })

  test('RF3: annotation blocks render their reason visibly', () => {
    const model = modelFromProjection({
      projection: {
        ...seeded,
        messages: [{ id: 'm1', role: 'assistant', createdAt: null, blocks: [{ kind: 'blob' as unknown as 'text', x: 1 }] }],
      },
    })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('data-annotation')
  })

  test('connection status renders as a marked attribute', () => {
    for (const status of ['live', 'reset', 'closed', 'error'] as const) {
      const model = { ...modelFromProjection({ projection: seeded }), status }
      const html = renderToString(<ConversationView conversation={model} />)
      expect(html).toContain(`data-conn-status="${status}"`)
    }
  })

  test('an error model renders the error code', () => {
    const model = { ...modelFromProjection({ projection: seeded }), status: 'error' as const, error: { code: 'resourceLimit', message: 'too big' } }
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('resourceLimit')
  })

  test('A4: a connectionLost error renders the retry affordance; other errors do not', () => {
    const lost = { ...modelFromProjection({ projection: seeded }), status: 'error' as const, error: { code: 'connectionLost', message: 'budget exhausted' } }
    const html = renderToString(<ConversationView conversation={lost} onRetry={() => {}} />)
    expect(html).toContain('data-conn-retry')
    // 其他错误码不是「无法恢复可重试」面（无 retry 按钮）。
    const other = { ...modelFromProjection({ projection: seeded }), status: 'error' as const, error: { code: 'unauthorized', message: 'no' } }
    const htmlOther = renderToString(<ConversationView conversation={other} onRetry={() => {}} />)
    expect(htmlOther).not.toContain('data-conn-retry')
    // 无 onRetry 时按钮不渲染（只读宿主不冒充可重试）。
    const htmlNoHandler = renderToString(<ConversationView conversation={lost} />)
    expect(htmlNoHandler).not.toContain('data-conn-retry')
  })

  test('RF5: only the visible window slice is rendered (bounded DOM)', () => {
    const big = {
      ...seeded,
      messages: Array.from({ length: 500 }, (_, i) => ({
        id: `m${i}`, role: 'assistant', createdAt: null, blocks: [{ kind: 'text', text: `row-${i}` }],
      })),
    }
    const model = modelFromProjection({ projection: big })
    const html = renderToString(<ConversationView conversation={model} visibleRange={{ start: 100, end: 160 }} />)
    expect(html).toContain('row-100')
    expect(html).toContain('row-159')
    expect(html).toContain('data-message-id="m100"')
    expect(html).not.toContain('data-message-id="m99"')
    expect(html).not.toContain('data-message-id="m160"')
    expect(html).not.toContain('data-message-id="m499"')
  })

  test('A2: the target message row carries data-search-target', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} targetMessageId='m2' />)
    // 标记与稳定 ID 同行绑定（搜索命中锚的可定位判据）。
    expect(html).toMatch(/data-message-id="m2"[^>]*data-search-target/)
  })

  test('A2: non-target rows do not carry the marker (no cross-hit leak)', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} targetMessageId='m2' />)
    const m1Row = html.slice(html.indexOf('data-message-id="m1"'), html.indexOf('data-message-id="m2"'))
    expect(m1Row).not.toContain('data-search-target')
  })

  test('A3: a missed anchor renders the explicit notice, not a silent fallback', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} anchorMissed />)
    expect(html).toContain('data-anchor-missed')
    expect(html).toContain('role="status"')
    expect(html).toContain('阅读位置')
  })

  test('A3: no notice without a missed anchor', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).not.toContain('data-anchor-missed')
  })
})

// F6-PAGE UI 消费波：行进进度面 + cursorExpired 显性（格 1/4 UI 层）。
describe('ConversationView — F6-PAGE 行进面', () => {
  const pagingModel = (overrides: Partial<ConversationModel> = {}): ConversationModel => ({
    sessionId: 'big', status: 'paging-walk', messages: [], annotations: [], annotationCount: 0,
    paging: { loaded: 42, complete: false }, ...overrides,
  })

  test('paging-walk renders the progress face with the loaded count', () => {
    const html = renderToString(<ConversationView conversation={pagingModel()} />)
    expect(html).toContain('data-paging-progress')
    expect(html).toContain('正在加载更早的消息')
    expect(html).toContain('data-paging-loaded="42"')
  })

  test('live status renders no progress face (行进完即隐)', () => {
    const html = renderToString(<ConversationView conversation={pagingModel({ status: 'live', paging: { loaded: 99, complete: true } })} />)
    expect(html).not.toContain('data-paging-progress')
  })

  test('cursorExpired renders the explicit error face with a Reload entry (格 4 显性)', () => {
    const html = renderToString(
      <ConversationView
        conversation={pagingModel({ status: 'error', error: { code: 'cursorExpired', message: 'replay pageToken anchor drift' } })}
        onRetry={() => {}}
      />,
    )
    expect(html).toContain('data-conn-error')
    expect(html).toContain('cursorExpired')
    expect(html).toContain('data-conn-retry-kind="cursorExpired"')
  })

  test('connectionLost retry button keeps its existing shape (零回归)', () => {
    const html = renderToString(
      <ConversationView
        conversation={pagingModel({ status: 'error', error: { code: 'connectionLost', message: 'lost' } })}
        onRetry={() => {}}
      />,
    )
    expect(html).toContain('data-conn-retry')
    expect(html).not.toContain('data-conn-retry-kind')
  })
})

// W-FC-2 修形 2（格 4/5，判据八格预注册）：follow 流内引擎错形 source 分面
// 呈现——流内 resourceLimit 显性分面（label/code 可见 + Reload 处置入口，
// cursorExpired 先例形）区分于 replay 429 分页行进面；replay 侧（无 source）
// 零回归不落分面；connectionLost 保持既有 Retry 直通面（零新标记）。
describe('ConversationView — W-FC-2 follow-stream error face', () => {
  const errModel = (code: string, message: string, source?: string): ConversationModel => ({
    sessionId: 's1', status: 'error', messages: [], annotations: [], annotationCount: 0,
    error: source === undefined ? { code, message } : { code, message, source },
  })

  test('follow-stream resourceLimit renders the distinct stream-error face with Reload entry (格 4)', () => {
    const html = renderToString(
      <ConversationView conversation={errModel('resourceLimit', 'projection exceeds follow cap', 'follow-stream')} onRetry={() => {}} />,
    )
    expect(html).toContain('data-stream-error="resourceLimit"')
    expect(html).toContain('实时消息中断')
    expect(html).toContain('projection exceeds follow cap')
    expect(html).toContain('data-conn-retry-kind="follow-stream"')
  })

  test('replay-side resourceLimit (no source) keeps the plain face — zero regression (F2 族)', () => {
    const html = renderToString(
      <ConversationView conversation={errModel('resourceLimit', 'too big')} onRetry={() => {}} />,
    )
    expect(html).not.toContain('data-stream-error')
    expect(html).not.toContain('data-conn-retry-kind')
  })

  test('connectionLost keeps the existing Retry face, no stream-error marker (格 5 直通不坍缩)', () => {
    const html = renderToString(
      <ConversationView conversation={errModel('connectionLost', 'budget exhausted', 'follow-stream')} onRetry={() => {}} />,
    )
    expect(html).toContain('data-conn-retry')
    expect(html).not.toContain('data-stream-error')
  })

  test('cursorExpired keeps its own Reload face even when source-tagged (分面不双渲)', () => {
    const html = renderToString(
      <ConversationView conversation={errModel('cursorExpired', 'anchor drift', 'follow-stream')} onRetry={() => {}} />,
    )
    expect(html).toContain('data-conn-retry-kind="cursorExpired"')
    expect(html).not.toContain('data-stream-error')
  })
})

// —— W-USE-2 T3（S4 消息复制）：每条有文本块的消息 hover/focus 显复制钮
// （28×28 icon-only + aria-label + Tooltip；显隐归 CSS hover/focus-visible，
// SSR 判据 = 标记与 aria 面）；复制原文 = text 块 markdown 源（activity/
// annotation 系 UI 进度/系统注记面，非消息原文）；Copied 反馈 2s（点击链
// = pw 腿，同 T2 先例延后至候选 tgz 时段）。
describe('ConversationView — W-USE-2 T3 消息复制面', () => {
  const seeded = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: 'hello question' }] },
      { id: 'm2', role: 'assistant', createdAt: null, blocks: [{ kind: 'activity', label: 'Reading src/app.ts', status: 'done' }] },
      { id: 'm3', role: 'assistant', createdAt: null, blocks: [{ kind: 'text', text: 'answer **part one**' }, { kind: 'text', text: 'part two' }] },
    ],
    truncated: false,
  }

  test('S4: 有文本块的消息渲染复制钮（icon-only 标记 + aria-label）', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} />)
    // m1 与 m3 各一钮（m2 activity-only 无钮）；标记与行绑定可切片。
    expect((html.match(/data-copy-message="true"/g) ?? []).length).toBe(2)
    expect((html.match(/aria-label="复制消息"/g) ?? []).length).toBe(2)
    const m1Row = html.slice(html.indexOf('data-message-id="m1"'), html.indexOf('data-message-id="m2"'))
    expect(m1Row).toContain('data-copy-message="true"')
  })

  test('S4: 无文本块（activity-only）消息零复制钮', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} />)
    const m2Row = html.slice(html.indexOf('data-message-id="m2"'), html.indexOf('data-message-id="m3"'))
    expect(m2Row).not.toContain('data-copy-message')
  })

  // S4 tooltip 面：Tooltip 气泡 visible 门控（primitives 契约——交互前零渲染，
  // SSR 无从观测）→ tooltip 显现腿归 pw 时段（同点击链延后）。

  test('S4: 复制原文 = text 块 markdown 源拼接（多块 \\n\\n 连接；activity/annotation 不入原文）', () => {
    const message: MessageVM = {
      id: 'm9', role: 'assistant', createdAt: null,
      blocks: [
        { kind: 'text', text: 'first **bold**' },
        { kind: 'activity', label: 'tool call', status: 'done' },
        { kind: 'text', text: 'second' },
        { kind: 'annotation', reason: 'collapsed' },
      ],
    }
    expect(messagePlainText(message)).toBe('first **bold**\n\nsecond')
  })

  test('S4: 纯 activity 消息原文为空（复制钮不渲染的面判据）', () => {
    const message: MessageVM = { id: 'm8', role: 'assistant', createdAt: null, blocks: [{ kind: 'activity', label: 'busy' }] }
    expect(messagePlainText(message)).toBe('')
  })
})

// —— W-USE-2 T1（S1 流式上屏）：in-flight assistant 行（缓冲 + 光标）。
// 权威面 = follow/replay 投影消息流；streaming 非空 = 展示缓冲在场
// （controller 侧 T1 语义：turnId + 累积 text）。行面：纯文本 pre-wrap
// （半截 markdown 不中途渲染，completed 后权威行接管排版）；光标装饰面
// aria-hidden（§2 a11y：流式追加不逐字进读屏）。
describe('ConversationView — W-USE-2 T1 流式面', () => {
  const seeded = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: 'hello' }] },
      { id: 'm2', role: 'assistant', createdAt: null, blocks: [{ kind: 'activity', label: 'Reading src/app.ts', status: 'done' }] },
    ],
    truncated: false,
  }
  const streaming = { turnId: 't9', text: 'Hello streaming' }

  test('S1: in-flight 行渲染缓冲文本 + 光标，且位于最后一条权威消息之后', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} streaming={streaming} />)
    expect(html).toContain('data-stream-row="true"')
    expect(html).toContain('Hello streaming')
    expect(html).toContain('data-stream-cursor="true"')
    expect(html.indexOf('data-message-id="m2"')).toBeLessThan(html.indexOf('data-stream-row'))
  })

  test('S1: 无流（prop 缺省 / null）零 in-flight 行（零回归）', () => {
    const model = modelFromProjection({ projection: seeded })
    expect(renderToString(<ConversationView conversation={model} />)).not.toContain('data-stream-row')
    expect(renderToString(<ConversationView conversation={model} streaming={null} />)).not.toContain('data-stream-row')
  })

  test('S1: completed 后权威替换恰一次——缓冲清 + 权威行在场 → 文本恰一次、零流行', () => {
    const model = modelFromProjection({
      projection: {
        ...seeded,
        messages: [...seeded.messages, { id: 'm3', role: 'assistant', createdAt: null, blocks: [{ kind: 'text', text: 'Hello streaming' }] }],
      },
    })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).not.toContain('data-stream-row')
    expect(html.indexOf('Hello streaming')).toBe(html.lastIndexOf('Hello streaming'))
  })

  test('S1: 光标装饰面 aria-hidden（读屏不逐字播报）', () => {
    const model = modelFromProjection({ projection: seeded })
    const html = renderToString(<ConversationView conversation={model} streaming={streaming} />)
    expect(html).toMatch(/data-stream-cursor="true"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*data-stream-cursor="true"/)
  })

  test('S1: 空会话首回合流式也渲染 in-flight 行（首条消息回合不空屏）', () => {
    const model = modelFromProjection(null)
    const html = renderToString(<ConversationView conversation={model} streaming={streaming} />)
    expect(html).toContain('data-stream-row="true"')
  })
})

// —— W-USE-3 T1（S1 thinking-ready 面，F4 裁定 (b) 范围 2026-12-03）：思考面板。
// 缝位勘定：carrier projectBlocks 全版本（≤0.1.140）丢 thinking 块（F4 独立点核
// 采讫），carrier 投影分支 + BlockSchema 第三型 = AtlasCode 0.1.141 跨仓工单
// （映射钉 carrier 落：{kind:'thinking', text: block.thinking}，signature 不出
// carrier）——本组腿 = web-code 侧义务（缝位落地即点亮，真实会话零行为变化）。
// §2 规格：DisclosureRow 形默认收起、标签「思考过程」、region aria-label、
// 展开逐字；复制面排除 thinking（messagePlainText 既有 text-only 过滤钉）。
describe('ConversationView — W-USE-3 T1 思考面板 (thinking-ready)', () => {
  const thinkingSeeded = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: '求解 abc = a! + b! + c!' }] },
      {
        id: 'm2', role: 'assistant', createdAt: '2026-11-20T00:01:30Z', blocks: [
          { kind: 'thinking', text: '第一步：枚举 a,b,c ∈ 0..9；145 = 1! + 4! + 5! = 1 + 24 + 120 成立。' },
          { kind: 'text', text: '满足条件的三位数是 145 与 405。' },
        ],
      },
    ],
    truncated: false,
  }

  test('thinking block renders the disclosure panel, default collapsed (工单 §2)', () => {
    const model = modelFromProjection({ projection: thinkingSeeded })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('data-thinking-panel')
    expect(html).toContain('思考过程')
    // 默认收起：开态 aria-expanded=false，展开内容不在场。
    expect(html).toContain('aria-expanded="false"')
    expect(html).not.toContain('145 = 1! + 4! + 5!')
  })

  test('open panel renders verbatim thinking in the labelled region (§2 a11y + 逐字保真)', () => {
    const html = renderToString(<ThinkingPanel text='第一步：枚举 a,b,c ∈ 0..9；145 = 1! + 4! + 5! = 1 + 24 + 120 成立。' defaultOpen />)
    expect(html).toContain('145 = 1! + 4! + 5! = 1 + 24 + 120 成立。')
    expect(html).toMatch(/role="region"[^>]*aria-label="思考过程"|aria-label="思考过程"[^>]*role="region"/)
    expect(html).toContain('aria-expanded="true"')
  })

  test('no-thinking message renders zero panel (无 thinking 零 panel)', () => {
    const model = modelFromProjection({ projection: { ...thinkingSeeded, messages: thinkingSeeded.messages.slice(0, 1) } })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).not.toContain('data-thinking-panel')
    expect(html).not.toContain('思考过程')
  })

  test('copy face excludes thinking text (messagePlainText text-only 钉，S4 复用面同禁)', () => {
    const model = modelFromProjection({ projection: thinkingSeeded })
    const assistant = model.messages.find(m => m.role === 'assistant')
    expect(messagePlainText(assistant!)).toBe('满足条件的三位数是 145 与 405。')
  })
})

// —— W-USE-3 T3（S3 重新生成）：最后一条 user 消息 hover 动作钮。语义 =
// 同文新回合提交（POST turn 同路），不截断历史；tooltip 显文「历史保留，
// 将追加新回合」（防「替换上次回答」误导，工单 v1.1 建议 4）；回合运行中
// disabled（§2 降透明 0.38 + aria-disabled）；handler 缺席 = 零钮（W-USE-2
// handler-optional 先例形，只读宿主零回归）。
describe('ConversationView — W-USE-3 T3 重新生成', () => {
  const regenSeeded = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: '第一问' }] },
      { id: 'm2', role: 'assistant', createdAt: '2026-11-20T00:01:00Z', blocks: [{ kind: 'text', text: '第一答' }] },
      { id: 'm3', role: 'user', createdAt: '2026-11-20T00:02:00Z', blocks: [{ kind: 'text', text: '第二问' }] },
      { id: 'm4', role: 'assistant', createdAt: '2026-11-20T00:03:00Z', blocks: [{ kind: 'text', text: '第二答' }] },
    ],
    truncated: false,
  }

  test('regenerate action renders on the LAST user message only (最后一条 user 消息作用面)', () => {
    const model = modelFromProjection({ projection: regenSeeded })
    const html = renderToString(<ConversationView conversation={model} onRegenerate={() => {}} />)
    expect(html).toContain('data-regenerate="true"')
    // 恰一钮：m3 行（最后 user）有，m1 行（先前 user）无。
    const m1Row = html.slice(html.indexOf('data-message-id="m1"'), html.indexOf('data-message-id="m2"'))
    const m3Row = html.slice(html.indexOf('data-message-id="m3"'), html.indexOf('data-message-id="m4"'))
    expect(m3Row).toContain('data-regenerate="true"')
    expect(m1Row).not.toContain('data-regenerate')
  })

  test('handler absent renders zero regenerate buttons (只读宿主零回归)', () => {
    const model = modelFromProjection({ projection: regenSeeded })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).not.toContain('data-regenerate')
  })

  test('running turn disables the action (在途禁用：disabled + aria-disabled)', () => {
    const model = modelFromProjection({ projection: regenSeeded })
    const html = renderToString(
      <ConversationView conversation={model} onRegenerate={() => {}} streaming={{ turnId: 't9', text: '流式中' }} />,
    )
    expect(html).toMatch(/data-regenerate="true"[^>]*disabled|disabled[^>]*data-regenerate="true"/)
    expect(html).toMatch(/data-regenerate="true"[^>]*aria-disabled="true"|aria-disabled="true"[^>]*data-regenerate="true"/)
  })

  test('turnInFlight (queue window before first delta) disables the action too (禁用判据补齐)', () => {
    const model = modelFromProjection({ projection: regenSeeded })
    const html = renderToString(
      <ConversationView conversation={model} onRegenerate={() => {}} turnInFlight />,
    )
    expect(html).toMatch(/data-regenerate="true"[^>]*disabled|disabled[^>]*data-regenerate="true"/)
  })

  test('honest-history copy is asserted on the aria face (SSR 判据 = 标记与 aria 面；tooltip 悬停显形归 pw)', () => {
    const model = modelFromProjection({ projection: regenSeeded })
    const html = renderToString(<ConversationView conversation={model} onRegenerate={() => {}} />)
    // W-USE-2 模式：悬停显隐归 CSS/Tooltip，SSR 判据 = 标记与 aria 面——
    // 诚实显文入 aria-label（读屏逐字朗读），Tooltip 保悬停视觉同文。
    expect(html).toMatch(/aria-label="重新生成：历史保留，将追加新回合"/)
  })
})

// —— W-USE-3 T4（S4 编辑预填，近似形）：最后一条 user 消息 hover「编辑」→
// 预填 Composer（≡ 原文可改）→ 提交为新回合（真截断无引擎入口——T0-② 定谳，
// 近似形 + 「历史保留，将追加新回合」显文同 S3）。预填源钉（v1.1）= 最后一条
// user 消息 text 块串联（messagePlainText 既有 '\n\n' 连接形，thinking/
// activity/annotation 不入）。handler 缺席 = 零钮；Composer prefill = 代际
// 键控（generation 变更才覆写，防后续重渲染抹用户编辑）。
describe('ConversationView — W-USE-3 T4 编辑预填', () => {
  const editSeeded = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: '第一问' }] },
      { id: 'm2', role: 'assistant', createdAt: '2026-11-20T00:01:00Z', blocks: [{ kind: 'text', text: '第一答' }] },
      { id: 'm3', role: 'user', createdAt: '2026-11-20T00:02:00Z', blocks: [{ kind: 'text', text: '第二问' }] },
      { id: 'm4', role: 'assistant', createdAt: '2026-11-20T00:03:00Z', blocks: [{ kind: 'text', text: '第二答' }] },
    ],
    truncated: false,
  }

  test('edit action renders on the LAST user message only (与重新生成同排动作族)', () => {
    const model = modelFromProjection({ projection: editSeeded })
    const html = renderToString(<ConversationView conversation={model} onEditPrefill={() => {}} />)
    expect(html).toContain('data-edit-prefill="true"')
    const m1Row = html.slice(html.indexOf('data-message-id="m1"'), html.indexOf('data-message-id="m2"'))
    const m3Row = html.slice(html.indexOf('data-message-id="m3"'), html.indexOf('data-message-id="m4"'))
    expect(m3Row).toContain('data-edit-prefill="true"')
    expect(m1Row).not.toContain('data-edit-prefill')
  })

  test('handler absent renders zero edit buttons (只读宿主零回归)', () => {
    const model = modelFromProjection({ projection: editSeeded })
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).not.toContain('data-edit-prefill')
  })

  test('honest-history copy on the aria face (同 S3 显文，SSR 判据 = aria 面)', () => {
    const model = modelFromProjection({ projection: editSeeded })
    const html = renderToString(<ConversationView conversation={model} onEditPrefill={() => {}} />)
    expect(html).toMatch(/aria-label="编辑：历史保留，将追加新回合"/)
  })
})

// —— W-USE-3 T4：Composer prefill 代际键控（SSR 面值形；「代际变更才覆写、
// 用户编辑不被无关重渲染抹除」为运行时行为，pw 腿承载端到端）。 
describe('Composer — W-USE-3 T4 prefill', () => {
  const base = {
    phase: 'ready' as const,
    queue: { runningTurnId: null, queuedTurnIds: [] as string[] },
    pendingApprovals: [], settledApprovals: [],
    onSubmit: () => {}, onCancel: () => {}, onRemove: () => {}, onDecide: () => {},
  }

  test('prefill prop seeds the input value (预填 ≡ 原文)', () => {
    const html = renderToString(<Composer {...base} prefill={{ text: '原始文本：求解 abc', generation: 1 }} />)
    expect(html).toContain('>原始文本：求解 abc</textarea>')
  })

  test('no prefill renders an empty input (零回归)', () => {
    const html = renderToString(<Composer {...base} />)
    expect(html).toContain('data-exec-input')
    expect(html).toContain('></textarea>')
  })
})

describe('S5 loading transition face (0.1.8)', () => {
  test('loading model with zero messages renders three shimmer rows (data-loading), not the empty state', () => {
    // openSession 过渡形（controller :232）＝ status replay + 零消息 + loading。
    const model: ConversationModel = { ...emptyConversation(), sessionId: 's1', status: 'replay', loading: true }
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('data-loading="true"')
    expect(html).not.toContain('data-empty-state')
    // 三行占位（TextShimmer active → data-shimmer="true"；decoration 副本走
    // data-shimmer-text，不在此列）。
    expect((html.match(/data-shimmer="true"/g) ?? []).length).toBe(3)
  })

  test('loading absent keeps the empty state (零回归)', () => {
    // 既有面：loading 缺省（undefined）的空会话照旧 EmptyState。
    const model = modelFromProjection(null)
    const html = renderToString(<ConversationView conversation={model} />)
    expect(html).toContain('data-empty-state')
    expect(html).not.toContain('data-loading')
  })
})

describe('NavigationColumnView — W-SIDE-1 T3 分节面', () => {
  const rows = [
    { id: 's3', title: 'Pinned latest', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
    { id: 's1', title: 'Pinned older', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
    { id: 's2', title: 'Grouped', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
    { id: 's4', title: 'Resting', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
  ]
  const sections = [
    { kind: 'pinned' as const, key: 'pinned', rows: rows.slice(0, 2) },
    { kind: 'group' as const, key: 'g-1', title: '项目', rows: [rows[2]!] },
    { kind: 'rest' as const, key: 'rest', rows: [rows[3]!] },
  ]
  const base = {
    listStatus: 'ready' as const,
    searchResults: [] as Array<{ sessionId: string; messageId: string; snippet: string }>,
    searchQuery: '',
    onOpenSession: () => {},
    onSearch: () => {},
  }

  test('sections 在场 → 分节渲染：data-section 钉 + 组头 data-group-header/toggle + aria-expanded + 行序照 prop', () => {
    const html = renderToString(<NavigationColumnView {...base} sessions={rows} sections={sections} />)
    expect(html).toContain('data-section="pinned"')
    expect(html).toContain('data-section="group"')
    expect(html).toContain('data-section="rest"')
    expect(html).toContain('data-group-header="g-1"')
    expect(html).toContain('data-group-toggle')
    expect(html).toContain('aria-expanded="true"') // 折叠态 ephemeral v0——初始全展开
    expect(html).toContain('项目')
    const p3 = html.indexOf('Pinned latest')
    const p1 = html.indexOf('Pinned older')
    const p2 = html.indexOf('Grouped')
    const p4 = html.indexOf('Resting')
    expect(p3).toBeGreaterThanOrEqual(0)
    expect(p3 < p1 && p1 < p2 && p2 < p4).toBe(true) // 区序照 prop（置顶→组→rest）
  })

  test('sections 缺省 undefined → 扁平现状（零 data-section 零组头，零回归）', () => {
    const html = renderToString(<NavigationColumnView {...base} sessions={rows.slice(0, 2)} />)
    expect(html).not.toContain('data-section')
    expect(html).not.toContain('data-group-header')
    expect(html).not.toContain('data-group-toggle')
    expect(html).toContain('Pinned latest') // 行渲染原样
  })
})

describe('NavigationColumnView — W-SIDE-1 T4 菜单+a11y 面', () => {
  const rows = [
    { id: 's1', title: 'Pinned one', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
    { id: 's2', title: 'Grouped', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
    { id: 's3', title: 'Resting', messageCount: 1, updatedAt: '2026-12-06T00:00:00Z' },
  ]
  const sections = [
    { kind: 'pinned' as const, key: 'pinned', rows: [rows[0]!] },
    { kind: 'group' as const, key: 'g-1', title: '项目', rows: [rows[1]!] },
    { kind: 'rest' as const, key: 'rest', rows: [rows[2]!] },
  ]
  const base = {
    sessions: rows, sections, listStatus: 'ready' as const,
    searchResults: [] as Array<{ sessionId: string; messageId: string; snippet: string }>,
    searchQuery: '',
    onOpenSession: () => {}, onSearch: () => {},
    onTogglePin: () => {},
    groupChoices: [{ groupId: 'g-1', title: '项目' }, { groupId: 'g-2', title: '档案' }],
    onSetGroup: () => {},
    onCreateGroup: () => {},
    onRenameGroup: () => {},
    onDeleteGroup: () => {},
  }

  test('pin 钮：data-session-action=pin + aria-pressed=当前态（pinned 区成员 true / 其余 false）', () => {
    const html = renderToString(<NavigationColumnView {...base} />)
    expect(html).toContain('data-session-action="pin"')
    // renderToString 属性双引号形（React SSR）；aria-pressed 当前态判定：
    expect(html).toMatch(/data-session-id="s1"[^]*?aria-pressed="true"/)
    expect(html).toMatch(/data-session-id="s3"[^]*?aria-pressed="false"/)
  })

  test('pin 钮缺席（onTogglePin undefined）→ 零 pin 钮（只读宿主零回归）', () => {
    const html = renderToString(<NavigationColumnView {...base} onTogglePin={undefined} />)
    expect(html).not.toContain('data-session-action="pin"')
    expect(html).not.toContain("data-session-action='pin'")
  })

  test('分组子菜单：data-session-group-menu + 组选项 data-group-choice + 移出 + 新建', () => {
    const html = renderToString(<NavigationColumnView {...base} />)
    expect(html).toContain('data-session-group-menu')
    expect(html).toContain('data-group-choice="g-1"')
    expect(html).toContain('data-group-choice="g-2"')
    expect(html).toContain('项目')
    expect(html).toContain('档案')
    expect(html).toContain('data-group-create') // 新建分组并移入
    expect(html).toMatch(/data-group-choice=""[^]*?data-group-remove/) // 移出（null 派发）
  })

  test('分组子菜单缺席（零 handler）→ 零渲染（零回归）', () => {
    const html = renderToString(<NavigationColumnView {...base} groupChoices={undefined} onSetGroup={undefined} onCreateGroup={undefined} />)
    expect(html).not.toContain('data-session-group-menu')
  })

  test('组头管理钮：data-group-rename + data-group-delete；空组 data-group-empty；section aria-labelledby', () => {
    const html = renderToString(<NavigationColumnView {...base} sections={[
      { kind: 'pinned' as const, key: 'pinned', rows: [] },
      { kind: 'group' as const, key: 'g-1', title: '项目', rows: [] },
      { kind: 'rest' as const, key: 'rest', rows },
    ]} />)
    expect(html).toContain('data-group-rename')
    expect(html).toContain('data-group-delete')
    expect(html).toContain('data-group-empty') // 空组空态（管理面可见）
    expect(html).toContain('aria-labelledby')
  })
})

// —— W-0139 卡 2：sessionModelRef 详情投影（F4 裁定③：详情为主列表不列；
// P-T01 = 历史事实显示；null/缺席 = 不显示禁猜测）。
describe('ConversationView sessionModelRef (W-0139 卡 2)', () => {
  const seededModelRef = {
    sessionId: 's1', productId: 'atlascode', scopeId: 'main',
    semantics: 'persisted-effective-conversation',
    messages: [
      { id: 'm1', role: 'user', createdAt: '2026-11-20T00:00:00Z', blocks: [{ kind: 'text', text: 'hello' }] },
    ],
    truncated: false,
  }
  test('resolved ref → 头部渲染 data-session-model；缺席 → 零渲染', () => {
    const model = modelFromProjection({ projection: seededModelRef })
    const withModel = renderToString(<ConversationView conversation={model} sessionModelRef='glm-5.3-flash' />)
    expect(withModel).toContain('data-session-model="glm-5.3-flash"')
    const without = renderToString(<ConversationView conversation={model} />)
    expect(without).not.toContain('data-session-model')
  })
})

// —— W-0140 卡 1：AskCard 问题卡片（AC-06 消费面——annotations 面 review
// 注记①点名：option.preview 选中回填 annotations[q].preview + 自由补充 notes；
// 独立通道分立零触碰审批卡面）。
describe('AskCard (W-0140 卡 1)', () => {
  const entry = {
    askId: 'ask-1', toolName: 'AskUserQuestion',
    questions: [
      { question: '用哪个库?', header: '选型', options: [{ label: 'A', description: '库 A', preview: '```cfg\nA-config\n```' }, { label: 'B', description: '库 B' }], multiSelect: false },
      { question: '补充说明?', header: '备注', options: [], multiSelect: false },
    ],
  }

  test('buildAskAnswer：单选 answers + 选中项 preview 回填 annotations + 自由补充 notes + 空选项题补充即答案', async () => {
    const { buildAskAnswer } = await import('../src/views/AskCard.tsx')
    const r = buildAskAnswer(
      entry,
      new Map([['用哪个库?', ['A']]]),
      new Map([['补充说明?', '自由文本']]),
    )
    expect(r.answers).toEqual({ '用哪个库?': 'A', '补充说明?': '自由文本' })
    expect(r.annotations['用哪个库?']).toEqual({ preview: '```cfg\nA-config\n```' })
    expect(r.annotations['补充说明?']).toEqual({ notes: '自由文本' })
    // 多选 join ', '；未选无 preview 题零 annotations 键。
    const multi = buildAskAnswer(
      { ...entry, questions: [{ ...entry.questions[0]!, multiSelect: true }] } as never,
      new Map([['用哪个库?', ['A', 'B']]]),
      new Map(),
    )
    expect(multi.answers['用哪个库?']).toBe('A, B')
    expect(multi.annotations['用哪个库?']).toEqual({ preview: '```cfg\nA-config\n```' }) // preview 回填不分单/多选（选中项预览）
  })

  test('SSR：data-ask 锚渲染（id/header/question/option label+description+preview）+ 零审批卡面字段', async () => {
    const { AskCard } = await import('../src/views/AskCard.tsx')
    const { modelFromProjection } = await import('../src/projection.ts')
    const html = renderToString(<AskCard entry={entry} />)
    expect(html).toContain('data-ask-card')
    expect(html).toContain('data-ask-id="ask-1"')
    expect(html).toContain('data-ask-header="选型"')
    expect(html).toContain('data-ask-question="用哪个库?"')
    expect(html).toContain('data-ask-option-label="A"')
    expect(html).toContain('data-ask-option-description="库 A"')
    expect(html).toContain('data-ask-option-preview="A"') // annotations.preview 渲染面（review 注记①）
    expect(html).toContain('data-ask-once-hint') // 一次性显文（红线 3）
    expect(html).not.toContain('data-exec-approval') // 独立通道分立（零触碰审批卡面）
  })

  test('applySelection/applyNote reducer（pw 活体交互的后端——受控态纯函数）', async () => {
    const { applySelection, applyNote } = await import('../src/views/AskCard.tsx')
    // 单选：置 [label]（幂等重选同值）。
    const s0 = new Map<string, string[]>()
    const s1 = applySelection(s0, '用哪个库?', 'A', false)
    expect(s1.get('用哪个库?')).toEqual(['A'])
    expect(applySelection(s1, '用哪个库?', 'A', false).get('用哪个库?')).toEqual(['A'])
    expect(applySelection(s1, '用哪个库?', 'B', false).get('用哪个库?')).toEqual(['B']) // 单选覆盖
    // 多选 toggle：加/去。
    const m0 = new Map<string, string[]>()
    const m1 = applySelection(m0, '用哪个库?', 'A', true)
    expect(m1.get('用哪个库?')).toEqual(['A'])
    const m2 = applySelection(m1, '用哪个库?', 'B', true)
    expect(m2.get('用哪个库?')).toEqual(['A', 'B'])
    const m3 = applySelection(m2, '用哪个库?', 'A', true)
    expect(m3.get('用哪个库?')).toEqual(['B']) // toggle 去 A
    // 异题隔离 + 原态不变（纯）。
    expect(s1.get('补充说明?')).toBeUndefined()
    expect(s0.size).toBe(0)
    // notes：写/覆盖。
    const n0 = new Map<string, string>()
    const n1 = applyNote(n0, '补充说明?', '自由文本')
    expect(n1.get('补充说明?')).toBe('自由文本')
    expect(applyNote(n1, '补充说明?', '改写').get('补充说明?')).toBe('改写')
    expect(n0.size).toBe(0)
  })
})
