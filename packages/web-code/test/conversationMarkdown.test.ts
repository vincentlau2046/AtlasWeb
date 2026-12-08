// W-SHARE-1 T2 RED: conversationToMarkdown 腿——## User/## Assistant 逐消息
// 标题（createdAt ISO 斜杠注记，null 省略）/ system 引用行形 / thinking
// 默认排除（§5-2 隐私默认）/ activity+annotation 排除（活动噪声）/ 代码
// 围栏原文直入 / 空会话空串。复制走 primitives writeClipboard + copied
// 反馈 label = T3 菜单组件面（Ruling 在 ledger——writeClipboard 为浏览器
// 胶水，bun 无 document）。
import { describe, expect, test } from 'bun:test'
import { conversationToMarkdown } from '../src/export/conversationMarkdown.ts'
import { emptyConversation, type MessageVM } from '../src/projection.ts'

function msg(id: string, role: MessageVM['role'], blocks: MessageVM['blocks'], createdAt: string | null = null): MessageVM {
  return { id, role, createdAt, blocks }
}

describe('W-SHARE-1 T2 conversationToMarkdown', () => {
  test('renders ## User / ## Assistant headings in message order with text bodies', () => {
    const model = {
      ...emptyConversation(),
      messages: [
        msg('m1', 'user', [{ kind: 'text' as const, text: '第一条用户消息' }], '2026-12-08T01:00:00Z'),
        msg('m2', 'assistant', [{ kind: 'text' as const, text: '助手回应正文' }], '2026-12-08T01:00:05Z'),
      ],
    }
    const md = conversationToMarkdown(model)
    expect(md).toContain('## User')
    expect(md).toContain('## Assistant')
    expect(md).toContain('第一条用户消息')
    expect(md).toContain('助手回应正文')
    expect(md.indexOf('## User')).toBeLessThan(md.indexOf('## Assistant'))
  })

  test('createdAt ISO annotation rides the heading slash form; null omits it', () => {
    const model = {
      ...emptyConversation(),
      messages: [
        msg('m1', 'user', [{ kind: 'text' as const, text: '带时间' }], '2026-12-08T01:00:00Z'),
        msg('m2', 'assistant', [{ kind: 'text' as const, text: '无时间' }]),
      ],
    }
    const md = conversationToMarkdown(model)
    expect(md).toContain('## User / 2026-12-08T01:00:00Z')
    const assistantHeading = md.slice(md.indexOf('## Assistant'))
    expect(assistantHeading.startsWith('## Assistant\n')).toBe(true)
  })

  test('system messages render as `> (system) ` quote lines, no heading level', () => {
    const model = {
      ...emptyConversation(),
      messages: [msg('m1', 'system', [{ kind: 'text' as const, text: '系统提示内容' }])],
    }
    const md = conversationToMarkdown(model)
    expect(md).toContain('> (system) 系统提示内容')
    expect(md).not.toContain('## System')
  })

  test('thinking blocks excluded by default (privacy default, §5-2)', () => {
    const model = {
      ...emptyConversation(),
      messages: [
        msg('m1', 'assistant', [
          { kind: 'thinking' as const, text: 'MD-THINKING-SECRET: 内部推理不导出' },
          { kind: 'text' as const, text: '可见正文' },
        ]),
      ],
    }
    const md = conversationToMarkdown(model)
    expect(md).toContain('可见正文')
    expect(md).not.toContain('MD-THINKING-SECRET')
  })

  test('activity and annotation blocks excluded (noise; skip records stay out of body)', () => {
    const model = {
      ...emptyConversation(),
      messages: [
        msg('m1', 'assistant', [
          { kind: 'activity' as const, label: 'Reading src/app.ts', status: 'done' },
          { kind: 'text' as const, text: '正文在前' },
          { kind: 'annotation' as const, reason: 'skipped unknown block kind: object(kind=weird)' },
        ]),
      ],
    }
    const md = conversationToMarkdown(model)
    expect(md).toContain('正文在前')
    expect(md).not.toContain('Reading src/app.ts')
    expect(md).not.toContain('skipped unknown block kind')
  })

  test('code fence text passes through verbatim (fence chars already in source text)', () => {
    const fenced = '代码如下：\n\n```ts\nconst x = 1\n```\n\n完毕。'
    const model = { ...emptyConversation(), messages: [msg('m1', 'assistant', [{ kind: 'text' as const, text: fenced }])] }
    const md = conversationToMarkdown(model)
    expect(md).toContain('```ts\nconst x = 1\n```')
  })

  test('empty conversation → empty string', () => {
    expect(conversationToMarkdown({ ...emptyConversation(), status: 'live' })).toBe('')
  })
})
