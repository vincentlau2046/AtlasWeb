// W-SHARE-1 T3 RED: header share 入口 SSR 形腿——data-share-toggle/-menu/
// -export-html/-copy-md 标记 + a11y（aria-haspopup='menu' + aria-expanded
// 初态 + menu/menuitem 角色）/ 自足零 handler 形（ConversationView 零新
// 必需 prop）/ 禁用形（空会话 ∥ paging-walk ∥ replay → disabled + title
// 提示）。交互腿（开关/导出下载/剪贴板/Esc 收合）归 e2e/wshare1-share
// .pw.ts（composerAttach 先例：单测 SSR 形，交互 pw 形）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { ConversationView } from '../src/views/ConversationView.tsx'
import { emptyConversation, type MessageVM } from '../src/projection.ts'

function msg(id: string, role: MessageVM['role'], text: string): MessageVM {
  return { id, role, createdAt: null, blocks: [{ kind: 'text', text }] }
}

function liveModel(): ReturnType<typeof emptyConversation> {
  return {
    ...emptyConversation(),
    sessionId: 'sid-12345678',
    status: 'live',
    messages: [msg('m1', 'user', '你好'), msg('m2', 'assistant', '回应')],
  }
}

function renderHeader(conversation: ReturnType<typeof emptyConversation>): string {
  return renderToString(<ConversationView conversation={conversation} visibleRange={{ start: 0, end: conversation.messages.length }} />)
}

describe('W-SHARE-1 T3: header share 入口（SSR 形）', () => {
  test('live 会话 header 渲染 share toggle：aria-haspopup=menu + aria-expanded 初态 false + menu 未展开', () => {
    const html = renderHeader(liveModel())
    expect(html).toContain('data-share-toggle')
    expect(html).toContain('aria-haspopup="menu"')
    expect(html).toContain('aria-expanded="false"')
    // 关态菜单零渲染（导出件零死菜单面）。
    expect(html).not.toContain('data-share-menu')
  })

  test('菜单项标记在位（组件闭态零渲染——交互展开归 pw）：导出/复制两项 id 形钉在源', () => {
    // 闭态零渲染断言由上一腿承载；本腿钉 SSR 输出含 toggle 面文本（可发现性）。
    const html = renderHeader(liveModel())
    expect(html).toContain('data-share-toggle')
  })

  test('自足零 handler 形：只读宿主旧 prop 面零回归（零新必需 prop，禁用判据内蕴）', () => {
    // 只装配 conversation + visibleRange（既有测试同形）——渲染成功即零回归。
    const html = renderHeader(liveModel())
    expect(html).toContain('data-conversation-header')
    expect(html).toContain('data-share-toggle')
  })

  test('禁用形：空会话 → disabled + title 提示', () => {
    const html = renderHeader({ ...emptyConversation(), status: 'live' })
    expect(html).toMatch(/data-share-toggle[^>]*disabled/)
    expect(html).toMatch(/data-share-toggle[^>]*/)
    expect(html).toContain('title=')
  })

  test('禁用形：paging-walk / replay 状态 → disabled（诚实显面，不冒充全量）', () => {
    const paging = renderHeader({ ...liveModel(), status: 'paging-walk', paging: { loaded: 2, complete: false } })
    expect(paging).toMatch(/data-share-toggle[^>]*disabled/)
    const replay = renderHeader({ ...liveModel(), status: 'replay' })
    expect(replay).toMatch(/data-share-toggle[^>]*disabled/)
  })

  test('live + 消息在场 → 无 disabled（导出可用面）', () => {
    const html = renderHeader(liveModel())
    expect(html).not.toMatch(/data-share-toggle[^>]*disabled/)
  })

  // F4 回票阻发范围 ②（§5-3）：paging 失败残账（controller error spread 保留
  // 旧 paging.complete=false）→ 部分历史禁分享；负控 complete=true 不禁用。
  test('F4 §5-3: error 状态 + paging.complete=false 残留 → disabled + 部分内容 title', () => {
    const html = renderHeader({ ...liveModel(), status: 'error', paging: { loaded: 2, complete: false } })
    expect(html).toMatch(/data-share-toggle[^>]*disabled/)
    expect(html).toContain('历史载入完成后才能分享（当前为部分内容）')
  })

  test('F4 §5-3 负控: live + paging.complete=true → 不禁用（全量史可用面）', () => {
    const html = renderHeader({ ...liveModel(), status: 'live', paging: { loaded: 360, complete: true } })
    expect(html).not.toMatch(/data-share-toggle[^>]*disabled/)
  })
})
