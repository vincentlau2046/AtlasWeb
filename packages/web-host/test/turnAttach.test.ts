// W-UPLOAD-1 T2（工单 §2 T2 + §3 turnAttach.test.ts 腿名单 @v1.1）：
// attachments 回合注入——host 组 prompt（§5-8 组 prompt 在 host，UI dumb 只递
// attachments；wire 可断言组装函数单测直钉）。
// - 组装面（attachmentPrompt.ts composeAttachmentsPrompt，独立单测）：
//   文本类 = 内联 fenced 块（≤32KB §5-5；超限转 Read 指引形）；图像/PDF =
//   指引行「用户附加了文件 `<rel>`（位于工作区目录）。请先用 Read 工具查看
//   该文件后再回应。」（工单逐字钉）；混合序保持；零 attachments = 原形
//   不变（回归守）。
// - 校验面（违者 400 工单钉）：attachments 非 string[] / 非 uploads/ 相对
//   形（含绝对、'\\'、NUL、'..'、嵌套子目录——raw reject 形 T1 同族）/
//   不存在 / symlink（uploads 内植 symlink 或 uploads 本身指外）/ 白名单
//   外 ext（上传面永不产此类件 = 带外面）→ 全 400。
// - 接线面：dispatch（turn.submit 专属）+ createSession（首发回合同组——
//   否则 composer 首附件静默丢）共享组装；upstream 零改（prompt 文本组装
//   = wire 协议零新增，§0#8）。
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let WS1: string
let OUTSIDE: string

const GUIDANCE = (rel: string) => `用户附加了文件 \`${rel}\`（位于工作区目录）。请先用 Read 工具查看该文件后再回应。`

beforeAll(() => {
  WS1 = mkdtempSync(join(tmpdir(), 'attach-ws1-'))
  OUTSIDE = mkdtempSync(join(tmpdir(), 'attach-outside-'))
  const uploads = join(WS1, 'uploads')
  mkdirSync(uploads, { recursive: true })
  writeFileSync(join(uploads, 'notes.txt'), 'hello attach\n')
  writeFileSync(join(uploads, 'big.txt'), 'a'.repeat(32 * 1024)) // 恰阈值 → 内联
  writeFileSync(join(uploads, 'over.txt'), 'b'.repeat(32 * 1024 + 1)) // 超限 → 指引
  writeFileSync(join(uploads, 'pic.png'), Buffer.from([0x89, 0x50]))
  writeFileSync(join(uploads, 'doc.pdf'), '%PDF-1.4\n')
  writeFileSync(join(uploads, 'leaf.csv'), 'x,y\n1,2\n')
})

afterAll(() => {
  for (const dir of [WS1, OUTSIDE]) rmSync(dir, { recursive: true, force: true })
})

async function compose(args: { text?: string; attachments: unknown; ws?: string }) {
  const { composeAttachmentsPrompt } = await import('../src/attachmentPrompt')
  return composeAttachmentsPrompt({
    workspaceDir: join(WS1, '..') === '' ? WS1 : (args.ws !== undefined ? args.ws : WS1),
    text: args.text ?? '',
    attachments: args.attachments,
  })
}

describe('W-UPLOAD-1 T2: attachmentPrompt 组装单测（工单 §3 腿名单）', () => {
  test('① 文本内联形（≤32KB → 头行 + 4 反引号 fenced 块，内容 byte 保真）', async () => {
    const r = await compose({ text: '帮我看看', attachments: ['uploads/notes.txt'] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.prompt).toBe(
      '帮我看看\n\n'
      + '用户附加了文件 `uploads/notes.txt`（位于工作区目录），内容如下：\n'
      + '````txt\nhello attach\n\n````',
    )
  })

  test('② 恰阈值 32KB 内联 / 超 1B 转指引形（§5-5 边界）', async () => {
    const at = await compose({ text: 't', attachments: ['uploads/big.txt'] })
    expect(at.ok).toBe(true)
    if (at.ok) expect(at.prompt).toContain('````txt\n' + 'a'.repeat(32 * 1024))
    const over = await compose({ text: 't', attachments: ['uploads/over.txt'] })
    expect(over.ok).toBe(true)
    if (over.ok) expect(over.prompt).toBe('t\n\n' + GUIDANCE('uploads/over.txt'))
  })

  test('③ 图像/PDF 指引形逐字（工单钉句）', async () => {
    const png = await compose({ text: '看图', attachments: ['uploads/pic.png'] })
    expect(png.ok).toBe(true)
    if (png.ok) expect(png.prompt).toBe('看图\n\n' + GUIDANCE('uploads/pic.png'))
    const pdf = await compose({ text: '看件', attachments: ['uploads/doc.pdf'] })
    expect(pdf.ok).toBe(true)
    if (pdf.ok) expect(pdf.prompt).toBe('看件\n\n' + GUIDANCE('uploads/doc.pdf'))
  })

  test('④ 混合序保持（txt/png/txt 三段按 attachments 序）', async () => {
    const r = await compose({ text: 'x', attachments: ['uploads/notes.txt', 'uploads/pic.png', 'uploads/leaf.csv'] })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const i1 = r.prompt.indexOf(GUIDANCE('uploads/pic.png'))
    const i0 = r.prompt.indexOf('````txt')
    const i2 = r.prompt.indexOf('````csv')
    expect(i0).toBeGreaterThan(-1)
    expect(i1).toBeGreaterThan(i0)
    expect(i2).toBeGreaterThan(i1)
    // 三段以 '\n\n' 相连。
    expect(r.prompt).toContain(GUIDANCE('uploads/pic.png') + '\n\n用户附加了文件 `uploads/leaf.csv`')
  })

  test('⑤ 零 attachments = 原形不变（回归守：undefined 与 [] 同原形）', async () => {
    const a = await compose({ text: '原形文本', attachments: undefined })
    expect(a.ok).toBe(true)
    if (a.ok) expect(a.prompt).toBe('原形文本')
    const b = await compose({ text: '原形文本', attachments: [] })
    expect(b.ok).toBe(true)
    if (b.ok) expect(b.prompt).toBe('原形文本')
  })

  test('⑥ 400 形族——非 uploads/ 相对形（绝对/裸名/嵌套/反斜杠/NUL/../），raw reject', async () => {
    for (const bad of [
      '/etc/passwd', // 绝对
      'notes.txt', // 非 uploads/ 前缀
      'uploads/sub/a.txt', // 嵌套子目录（上传面仅平铺）
      'uploads\\..\\evil.txt', // win32 分隔符
      'uploads/a\0b.txt', // NUL
      'uploads/../evil.txt', // 穿越
      'uploads/..', // 目录自身
      'uploads/', // 空名
      'uploads', // 裸前缀
    ]) {
      const r = await compose({ text: 't', attachments: [bad] })
      expect(r.ok, `entry=${JSON.stringify(bad)}`).toBe(false)
    }
  })

  test('⑦ 400 形族——非 string[] 形（非数组/元素非串）', async () => {
    expect((await compose({ text: 't', attachments: 'uploads/notes.txt' })).ok).toBe(false)
    expect((await compose({ text: 't', attachments: [42] })).ok).toBe(false)
    expect((await compose({ text: 't', attachments: [null] })).ok).toBe(false)
  })

  test('⑧ 400 形族——不存在件 + fence 面（uploads 内 symlink 指外 / uploads 本身指外 / 白名单外 ext）', async () => {
    expect((await compose({ text: 't', attachments: ['uploads/ghost.txt'] })).ok).toBe(false)
    // uploads 内植 symlink 指外（读原语逃逸面——fail-closed）。
    symlinkSync(join(OUTSIDE, 'planted.txt'), join(WS1, 'uploads', 'sneak.txt'))
    try {
      expect((await compose({ text: 't', attachments: ['uploads/sneak.txt'] })).ok).toBe(false)
    } finally {
      rmSync(join(WS1, 'uploads', 'sneak.txt'))
    }
    // uploads 本身 symlink 指外（fence 面 T1 ⑦ 镜像）。
    const ws2 = mkdtempSync(join(tmpdir(), 'attach-ws2-'))
    try {
      symlinkSync(OUTSIDE, join(ws2, 'uploads'))
      const r = await compose({ text: 't', attachments: ['uploads/x.txt'], ws: ws2 })
      expect(r.ok).toBe(false)
    } finally {
      rmSync(ws2, { recursive: true, force: true })
    }
    // 白名单外 ext = 带外植入（上传面永不产此类件）。
    writeFileSync(join(WS1, 'uploads', 'evil.exe'), 'MZ')
    try {
      expect((await compose({ text: 't', attachments: ['uploads/evil.exe'] })).ok).toBe(false)
    } finally {
      rmSync(join(WS1, 'uploads', 'evil.exe'))
    }
  })

  test('⑨ 空文本 + 附件 = 附件块单独成 prompt（图像首发回合可达）', async () => {
    const r = await compose({ text: '', attachments: ['uploads/pic.png'] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.prompt).toBe(GUIDANCE('uploads/pic.png'))
  })
})

describe('W-UPLOAD-1 T2: routes 接线腿（dispatch turn.submit + createSession 共组）', () => {
  test('⑩ dispatch turn.submit 携 attachments → upstream 收组后 payload.text，原 command 零变异', async () => {
    const { createExecutionRoutes } = await import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const seen: unknown[] = []
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', WS1)
    const routes = createExecutionRoutes({
      workspaceAuth: auth,
      upstream: {
        handleCommand: async (c: unknown) => { seen.push(c); return { type: 'turn.accepted' } },
        onEvent: () => () => {},
        replaySince: () => { throw new Error('unreachable') },
        createSession: async () => { throw new Error('unreachable') },
        reapAll: async () => {},
      } as never,
    })
    const command = {
      v: 0,
      type: 'turn.submit',
      bind: { workspaceId: 'ws1', sessionId: 's1', turnId: '' },
      payload: { submitId: 'p1', text: '看图', attachments: ['uploads/pic.png'] },
    }
    const r = await routes.dispatch(command as never)
    expect(r.status).toBe(200)
    expect(seen).toHaveLength(1)
    const forwarded = seen[0] as { payload: { text: string; attachments?: unknown } }
    expect(forwarded.payload.text).toBe('看图\n\n' + GUIDANCE('uploads/pic.png'))
    // 组装在 host，attachments 键不入 upstream（wire 协议零新增 §0#8）。
    expect('attachments' in forwarded.payload).toBe(false)
    // 原 command 对象零变异（调用方复用面安全）。
    expect((command.payload as { text: string }).text).toBe('看图')
  })

  test('⑪ dispatch 违例 attachments → 400 invalidAttachment 且 upstream 零触达', async () => {
    const { createExecutionRoutes } = await import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    let touched = 0
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', WS1)
    const routes = createExecutionRoutes({
      workspaceAuth: auth,
      upstream: {
        handleCommand: async () => { touched++; return { type: 'turn.accepted' } },
        onEvent: () => () => {},
        replaySince: () => { throw new Error('unreachable') },
        createSession: async () => { throw new Error('unreachable') },
        reapAll: async () => {},
      } as never,
    })
    const r = await routes.dispatch({
      v: 0,
      type: 'turn.submit',
      bind: { workspaceId: 'ws1', sessionId: 's1', turnId: '' },
      payload: { submitId: 'p1', text: 'x', attachments: ['../outside/evil.txt'] },
    } as never)
    expect(r.status).toBe(400)
    expect((r.body as { code?: string }).code).toBe('invalidAttachment')
    expect(touched).toBe(0)
  })

  test('⑫ dispatch 零 attachments → payload.text byte 原形（回归守）', async () => {
    const { createExecutionRoutes } = await import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const seen: unknown[] = []
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', WS1)
    const routes = createExecutionRoutes({
      workspaceAuth: auth,
      upstream: {
        handleCommand: async (c: unknown) => { seen.push(c); return { type: 'turn.accepted' } },
        onEvent: () => () => {},
        replaySince: () => { throw new Error('unreachable') },
        createSession: async () => { throw new Error('unreachable') },
        reapAll: async () => {},
      } as never,
    })
    await routes.dispatch({
      v: 0,
      type: 'turn.submit',
      bind: { workspaceId: 'ws1', sessionId: 's1', turnId: '' },
      payload: { submitId: 'p1', text: '原形' },
    } as never)
    expect((seen[0] as { payload: { text: string } }).payload.text).toBe('原形')
  })

  test('⑬ createSession 携 attachments → 上游 text 组后形（首发回合同组）', async () => {
    const { createExecutionRoutes } = await import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const seen: Array<{ text: string }> = []
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', WS1)
    const routes = createExecutionRoutes({
      workspaceAuth: auth,
      upstream: {
        handleCommand: async () => { throw new Error('unreachable') },
        onEvent: () => () => {},
        replaySince: () => { throw new Error('unreachable') },
        createSession: async (input: { text: string }) => { seen.push(input); return { sessionId: 'new-1' } },
        reapAll: async () => {},
      } as never,
    })
    const r = await routes.createSession('ws1', '第一看图', undefined, ['uploads/pic.png'])
    expect(r.status).toBe(200)
    expect(seen[0]?.text).toBe('第一看图\n\n' + GUIDANCE('uploads/pic.png'))
  })

  test('⑭ createSession 空文本 + 附件 = 附件块单独首发（图像首发回合）；双空仍 400', async () => {
    const { createExecutionRoutes } = await import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const seen: Array<{ text: string }> = []
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', WS1)
    const routes = createExecutionRoutes({
      workspaceAuth: auth,
      upstream: {
        handleCommand: async () => { throw new Error('unreachable') },
        onEvent: () => () => {},
        replaySince: () => { throw new Error('unreachable') },
        createSession: async (input: { text: string }) => { seen.push(input); return { sessionId: 'new-2' } },
        reapAll: async () => {},
      } as never,
    })
    const img = await routes.createSession('ws1', '', undefined, ['uploads/pic.png'])
    expect(img.status).toBe(200)
    expect(seen[0]?.text).toBe(GUIDANCE('uploads/pic.png'))
    const empty = await routes.createSession('ws1', '   ', undefined, undefined)
    expect(empty.status).toBe(400)
    expect((empty.body as { code?: string }).code).toBe('invalidPayload')
  })

  test('⑮ createSession 违例 attachments → 400 invalidAttachment 且上游零触达', async () => {
    const { createExecutionRoutes } = await import('../src/execution/executionRoutes')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    let touched = 0
    const auth = createWorkspaceAuthorizer()
    auth.grantWorkspace('ws1', WS1)
    const routes = createExecutionRoutes({
      workspaceAuth: auth,
      upstream: {
        handleCommand: async () => { throw new Error('unreachable') },
        onEvent: () => () => {},
        replaySince: () => { throw new Error('unreachable') },
        createSession: async () => { touched++; return { sessionId: 'nope' } },
        reapAll: async () => {},
      } as never,
    })
    const r = await routes.createSession('ws1', 'hi', undefined, ['uploads/ghost.txt'])
    expect(r.status).toBe(400)
    expect((r.body as { code?: string }).code).toBe('invalidAttachment')
    expect(touched).toBe(0)
  })
})
