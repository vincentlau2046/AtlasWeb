// W-SHARE-1 T1 RED: 导出 HTML 快照腿——model→render strip ThinkingBlockVM
// （审计建议 1 (a) 形：零文本泄漏 + 零残 chrome）/ visibleRange 全量注入
// （审计建议 2：末条 TextBlock 拘底——end 语义 off-by-one 拘底）/ style
// 内联（collectStyles(source?) 参数化——bun 无 DOM 注入形，审计建议 3）/
// 零 <script> 钉 / 文件名形 / meta 头 + 页脚。快照源 = model 非 DOM
// （虚拟滚动在案，DOM 快照丢窗外消息——工单 §0-2）。
import { describe, expect, test } from 'bun:test'
import {
  collectStyles,
  renderSessionSnapshotHtml,
  snapshotFileName,
  type SnapshotSheet,
} from '../src/export/sessionSnapshot.tsx'
import { emptyConversation, type ConversationModel, type MessageVM } from '../src/projection.ts'

/** Seeded conversation: user text + assistant thinking+text(code fence) + final assistant TextBlock（审计建议 2 拘底形）. */
function seededConversation(): ConversationModel {
  const messages: MessageVM[] = [
    {
      id: 'm1', role: 'user', createdAt: '2026-12-08T01:00:00Z',
      blocks: [{ kind: 'text', text: '帮我看看 AtlasWeb 的启动流程' }],
    },
    {
      id: 'm2', role: 'assistant', createdAt: '2026-12-08T01:00:05Z',
      blocks: [
        { kind: 'thinking', text: 'THINKING-SECRET-PLACEHOLDER: 先读 main 入口再追 httpHost。' },
        { kind: 'activity', label: 'Reading src/main.ts', status: 'done' },
        {
          kind: 'text', text: '启动流程如下：\n\n```python\nconst host = createHttpHost()\nhost.listen(8940)\n```\n\n即 main → createHttpHost → listen。',
        },
      ],
    },
    {
      id: 'm3', role: 'assistant', createdAt: null,
      blocks: [{ kind: 'text', text: 'FINAL-ANSWER-SENTINEL: 如需完整清单可再导出。' }],
    },
  ]
  return { ...emptyConversation(), sessionId: 'sid-12345678-aaaa-bbbb', status: 'live', messages, annotationCount: 0 }
}

describe('W-SHARE-1 T1 renderSessionSnapshotHtml', () => {
  test('exports every TextBlock text including the final message (visibleRange end off-by-one guard)', () => {
    const html = renderSessionSnapshotHtml(seededConversation())
    expect(html).toContain('帮我看看 AtlasWeb 的启动流程')
    expect(html).toContain('const host = createHttpHost()')
    expect(html).toContain('即 main → createHttpHost → listen。')
    expect(html).toContain('FINAL-ANSWER-SENTINEL: 如需完整清单可再导出。')
  })

  test('strips thinking blocks at model→render: zero text leakage AND zero residual chrome (audit rec 1a)', () => {
    const html = renderSessionSnapshotHtml(seededConversation())
    // 文本不在场（泄漏面）。
    expect(html).not.toContain('THINKING-SECRET-PLACEHOLDER')
    // 零残 chrome（收合 DisclosureRow 死壳——审计深核实证形）。
    expect(html).not.toContain('data-thinking-panel')
    expect(html).not.toContain('思考过程')
  })

  test('inlines collected styles plus snapshot supplementary rules (header dead-button hide)', () => {
    const html = renderSessionSnapshotHtml(seededConversation())
    const styleStart = html.indexOf('<style>')
    expect(styleStart).toBeGreaterThanOrEqual(0)
    const styleEnd = html.indexOf('</style>', styleStart)
    const css = html.slice(styleStart + '<style>'.length, styleEnd)
    // 快照补充规则（工单钉：隐静态导出件死钮）。
    expect(css).toContain('.web-code-conversation-header button')
    expect(css).toContain('display:none')
    // 注入 sheet 样例（审计建议 3：bun 无 DOM 注入形）经缺省 source 不可用——
    // 参数化面由 collectStyles 直接腿覆盖（下组）。
  })

  test('emits zero <script> tags; message text is React-escaped, never raw HTML', () => {
    const model = seededConversation()
    model.messages[0]!.blocks = [{ kind: 'text', text: '<script>alert(1)</script><img src=x onerror=alert(1)>' }]
    const html = renderSessionSnapshotHtml(model)
    expect(html.toLowerCase()).not.toContain('<script')
  })

  test('snapshotFileName: sessionId8 + date; null sessionId → untitled', () => {
    expect(snapshotFileName(seededConversation())).toMatch(/^atlasweb-sid-1234-\d{8}\.html$/)
    const untitled = { ...seededConversation(), sessionId: null }
    expect(snapshotFileName(untitled)).toMatch(/^atlasweb-untitled-\d{8}\.html$/)
  })

  test('meta header (title + date) and footer version line', () => {
    const html = renderSessionSnapshotHtml(seededConversation())
    expect(html).toContain('AtlasWeb 导出 · sid-1234 · ')
    expect(html).toMatch(/\d{4}-\d{2}-\d{2}/)
    expect(html).toContain('Exported from AtlasWeb 0.1.17')
  })

  test('collectStyles: injected sheets join cssText; poison entry (cross-origin-shaped) skips without breaking', () => {
    const sample: SnapshotSheet[] = [{ cssRules: [{ cssText: '.injected-rule{color:red}' }] }]
    expect(collectStyles(sample)).toContain('.injected-rule{color:red}')
    const poison = Object.defineProperty({}, 'cssRules', {
      get() { throw new Error('SecurityError: cssRules cross-origin') },
    })
    const mixed: SnapshotSheet[] = [poison as unknown as SnapshotSheet, { cssText: '.after-poison{color:blue}' }]
    const out = collectStyles(mixed)
    expect(out).toContain('.after-poison{color:blue}')
    expect(out).not.toContain('.injected-rule')
    // bun 无 DOM：缺省 source 零 document → 空串（快照补充规则兜底非空面）。
    expect(collectStyles()).toBe('')
  })

  test('empty conversation exports a valid standalone document (charset + viewport)', () => {
    const html = renderSessionSnapshotHtml({ ...emptyConversation(), status: 'live' })
    expect(html).toContain('<!doctype html>')
    expect(html.toLowerCase()).toContain('charset="utf-8"')
    expect(html.toLowerCase()).toContain('viewport')
    expect(html).toContain('data-conversation')
  })
})
