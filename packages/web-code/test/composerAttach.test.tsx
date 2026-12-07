// W-UPLOAD-1 T3（工单 §2 T3 + lexicon 红线内）：Composer 附件面单测腿——
// wire 形（controller.submit attachments 透传 + 零附件键回归守）+ SSR 形
// （附件钮/选取器在 aria 形；upload 注入缺省 = 面零渲染 fail-closed 只读
// 宿主同族）。交互腿（选取/粘贴/错误态/真回合）归 e2e/wupload1-attach.pw.ts。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { Composer } from '../src/views/Composer.tsx'
import { ExecutionController,
  type ExecutionBinding, type ExecutionTransport } from '../src/execution/executionController.ts'

const BINDING: ExecutionBinding = { workspaceId: 'ws1', sessionId: 'sess1' }

class FakeTransport implements ExecutionTransport {
  posts: Array<{ path: string; body: Record<string, unknown> }> = []
  commandBody: unknown = { type: 'turn.accepted', id: 'e1', cursor: 'c1', v: 0, ts: 0, bind: {}, payload: {} }

  async post(path: string, body: unknown): Promise<{ status: number; body: unknown }> {
    this.posts.push({ path, body: body as Record<string, unknown> })
    if (path === '/execution/probe') return { status: 200, body: { enabled: true, supportedV: 0 } }
    return { status: 200, body: this.commandBody }
  }

  openEventStream(): AsyncIterable<unknown> {
    return (async function* () {})()
  }
}

const noop = () => {}

describe('W-UPLOAD-1 T3: controller.submit attachments wire 形', () => {
  test('① attachments 在场 → payload.attachments 透传（键值形，submitId 同在）', async () => {
    const transport = new FakeTransport()
    const controller = new ExecutionController(transport, { binding: () => BINDING })
    await controller.attach()
    await controller.submit('看图', { attachments: ['uploads/pic.png'] })
    expect(transport.posts).toHaveLength(2) // probe + turn.submit
    const submit = transport.posts[1]!
    expect(submit.path).toBe('/execution/turn.submit')
    const payload = submit.body.payload as Record<string, unknown>
    expect(payload.attachments).toEqual(['uploads/pic.png'])
    expect(typeof payload.submitId).toBe('string')
    expect(payload.text).toBe('看图')
  })

  test('② 零 attachments → payload 无 attachments 键（wire 零新增回归守）', async () => {
    const transport = new FakeTransport()
    const controller = new ExecutionController(transport, { binding: () => BINDING })
    await controller.attach()
    await controller.submit('原形')
    const payload = transport.posts[1]!.body.payload as Record<string, unknown>
    expect('attachments' in payload).toBe(false)
  })

  test('③ attachments 空数组 → 键不落 wire（与零附件同形，UI 空清除面）', async () => {
    const transport = new FakeTransport()
    const controller = new ExecutionController(transport, { binding: () => BINDING })
    await controller.attach()
    await controller.submit('原形', { attachments: [] })
    const payload = transport.posts[1]!.body.payload as Record<string, unknown>
    expect('attachments' in payload).toBe(false)
  })
})

describe('W-UPLOAD-1 T3: Composer 附件面 SSR 形', () => {
  const base = {
    phase: 'ready' as const,
    queue: { runningTurnId: null, queuedTurnIds: [] },
    pendingApprovals: [],
    settledApprovals: [],
    onSubmit: noop, onCancel: noop, onRemove: noop, onDecide: noop,
  }

  test('④ upload 注入 → 附件钮（aria-label 附加文件）+ 隐藏选取器在场', () => {
    const html = renderToString(
      <Composer {...base} upload={async () => ({ rel: 'uploads/x.png', name: 'x.png', size: 1, kind: 'image' })} />,
    )
    expect(html).toContain('data-exec-attach')
    expect(html).toContain('aria-label="附加文件"')
    expect(html).toContain('data-exec-file-input')
  })

  test('⑤ upload 缺省 → 附件面零渲染（只读宿主 fail-closed 同族；发送面原形不变）', () => {
    const html = renderToString(<Composer {...base} />)
    expect(html).not.toContain('data-exec-attach')
    expect(html).not.toContain('data-exec-file-input')
    expect(html).toContain('data-exec-input')
    expect(html).toContain('data-exec-submit')
  })
})
