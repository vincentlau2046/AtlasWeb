// W-UPLOAD-1 T1（工单 §3 RED 腿名单 @v1.1 + 审计建 1/2/4 折入形）：
// POST /api/upload 判据面。401 归 host auth fence 既有面——本文件唯一 401 腿
// 走 httpHost 集成（createHttpHost + execution stub + 无 cookie），函数级零
// auth 自证（workspaceFile v1.1 必改 1-a 同族）。
// 校验链序（工单 §2 T1 v1.1）：auth(host) → filename 缺失 400 → raw 串 403
// （'/'、'\'、NUL、'..' 任一在场即拒——**先于 basename**，杜绝 '../x' strip
// 后过验〔audit 建 1〕）→ 字节长帽 ≤200B 400〔audit 建 4〕→ basename 归一
// → ext 大小写不敏感白名单 415〔audit 建 2；images png/jpg/jpeg/gif/webp /
// text txt/md/markdown/csv/json/log/ts/tsx/js/py/sh/html/css / doc pdf；
// 上传白名单 = 第三集，与 /api/file 读面两集互不推导（允许上传 ≠ 允许读取）〕
// → 8MB 413 → 0 字节 422 → ws 鉴权 403（query ws 缺省 'main'）→ fence
// （uploads 目录 realpath ∈ workspace realpath 内——uploads 本身 symlink 指
// 外 403；终组件 symlink 由落盘 'wx' O_EXCL 天然拒 = 碰撞环递增，永不写穿）
// → 落盘 `<stem>-<n>.<ext>` O_EXCL 'wx' 递增环（TOCTOU 硬化〔audit 注记 1〕）
// → 200 {path:'uploads/<name>', name, size, kind:'image'|'text'|'pdf'}。
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { closeSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const PDF_TINY = Buffer.from('%PDF-1.4\n%%EOF\n', 'utf8')
const TXT_BODY = Buffer.from('hello upload\n', 'utf8')

let WS1: string
let WS2: string
let MAIN_WS: string
let OUTSIDE: string

beforeAll(() => {
  WS1 = mkdtempSync(join(tmpdir(), 'upload-ws1-'))
  WS2 = mkdtempSync(join(tmpdir(), 'upload-ws2-'))
  MAIN_WS = mkdtempSync(join(tmpdir(), 'upload-main-'))
  OUTSIDE = mkdtempSync(join(tmpdir(), 'upload-outside-'))
  // symlink 逃逸落点（uploads 本身指外——fence 面）。
  writeFileSync(join(OUTSIDE, 'planted.txt'), 'outside')
})

afterAll(() => {
  for (const dir of [WS1, WS2, MAIN_WS, OUTSIDE]) rmSync(dir, { recursive: true, force: true })
})

/** 假 res：writeHead 捕获 + Writable 收体（workspaceFile 判例同形）。 */
function fakeRes(): {
  res: ServerResponse
  status: () => number
  body: () => Buffer
} {
  const chunks: Buffer[] = []
  let captured: { status: number; headers: Record<string, unknown> } | null = null
  const res = new Writable({
    write(chunk, _enc, cb) { chunks.push(chunk as Buffer); cb() },
  }) as unknown as ServerResponse
  ;(res as unknown as { writeHead: (s: number, h?: Record<string, unknown>) => void }).writeHead = (status, headers) => {
    captured = { status, headers: headers ?? {} }
  }
  return { res, status: () => captured?.status ?? -1, body: () => Buffer.concat(chunks) }
}

async function upload(args: {
  filename?: string
  ws?: string
  body?: Buffer
  map?: Record<string, string>
  ringCap?: number
}): Promise<{ status: () => number; json: () => Record<string, unknown> }> {
  const { handleUpload } = await import('../src/uploadRoute')
  const url = new URL('http://127.0.0.1/api/upload')
  if (args.filename !== undefined) url.searchParams.set('filename', args.filename)
  if (args.ws !== undefined) url.searchParams.set('ws', args.ws)
  const map = args.map ?? { ws1: WS1, ws2: WS2, main: MAIN_WS }
  const { res, status, body } = fakeRes()
  const req = Readable.from(args.body ?? PNG_1X1) as unknown as IncomingMessage
  await handleUpload(req, res, url, { workspaceDir: (id) => map[id], maxCollisionRing: args.ringCap })
  const out = body()
  let parsed: Record<string, unknown> = {}
  try { parsed = JSON.parse(out.toString('utf8')) as Record<string, unknown> } catch { /* 非 JSON 体原样 */ }
  return { status: () => status(), json: () => parsed }
}

describe('W-UPLOAD-1 T1: uploadRoute 腿（工单 §3 + v1.1 审计折入）', () => {
  test('① 400 filename 缺失/空', async () => {
    expect((await upload({})).status()).toBe(400)
    expect((await upload({ filename: '' })).status()).toBe(400)
  })

  test('② 403 raw 串 traversal 形族（先于 basename——"../x" basename 后本可过验，仍拒）', async () => {
    for (const filename of ['../outside.png', '/etc/passwd.png', 'a\\b.png', 'a\0b.png', '..']) {
      const r = await upload({ filename, ws: 'ws1' })
      expect(r.status(), `filename=${JSON.stringify(filename)}`).toBe(403)
    }
  })

  test('③ 400 filename 字节长帽 >200B（audit 建 4）', async () => {
    expect((await upload({ filename: 'a'.repeat(201) + '.png', ws: 'ws1' })).status()).toBe(400)
    // 边界腿 = 全名恰 200B（196 stem + 4 ext）接受——帽按全名字节计（工单
    // 钉「≤200B 400」；原 197 行合计 201B 与腿头矛盾，修正判例）。
    expect((await upload({ filename: 'a'.repeat(196) + '.png', ws: 'ws1' })).status()).toBe(200)
  })

  test('④ 415 白名单外（双读面白名单 ∪ 上传白名单并集外例——c6d0999 判例形）+ 无 ext', async () => {
    for (const filename of ['virus.exe', 'blob.bin', 'README']) {
      const r = await upload({ filename, ws: 'ws1' })
      expect(r.status(), `filename=${filename}`).toBe(415)
    }
  })

  test('⑤ 413 8MB+1B（cap 上界）', async () => {
    const big = Buffer.alloc(8 * 1024 * 1024 + 1, 7)
    expect((await upload({ filename: 'big.png', ws: 'ws1', body: big })).status()).toBe(413)
  })

  test('⑥ 422 0 字节（fail-closed 空件）', async () => {
    expect((await upload({ filename: 'empty.png', ws: 'ws1', body: Buffer.alloc(0) })).status()).toBe(422)
  })

  test('⑦ 403 symlink 逃逸（uploads 目录本身 symlink 指外——fence 面）', async () => {
    // 前 6 腿已在 ws1 创出真 uploads/（实现 mkdirp 面）——换置 symlink 前
    // 先卸，否则 EEXIST。
    rmSync(join(WS1, 'uploads'), { recursive: true, force: true })
    symlinkSync(join(OUTSIDE), join(WS1, 'uploads'))
    const r = await upload({ filename: 'escape.txt', ws: 'ws1', body: TXT_BODY })
    expect(r.status()).toBe(403)
    // 越权落点零写入（fence 拒后外目录无新件）。
    expect(() => readFileSync(join(OUTSIDE, 'escape.txt'))).toThrow()
    // 收尾卸 symlink（污染防护：后续 ws1 腿 ⑨⑩ 需真 uploads 目录——不卸
    // 则 fence 连锁 403）。
    rmSync(join(WS1, 'uploads'))
  })

  test('⑧ 碰撞后缀序（O_EXCL wx 递增环：a.txt → a-2.txt → a-3.txt）', async () => {
    for (const [i, expected] of ['a.txt', 'a-2.txt', 'a-3.txt'].entries()) {
      const r = await upload({ filename: 'a.txt', ws: 'ws2', body: TXT_BODY })
      expect(r.status()).toBe(200)
      expect(r.json()['name']).toBe(expected)
      expect(r.json()['path']).toBe(`uploads/${expected}`)
      expect(readFileSync(join(WS2, 'uploads', expected)).equals(TXT_BODY), `round ${i + 1} 字节落盘`).toBe(true)
    }
  })

  test('⑨ 成功 200 round-trip + kind 三形（image/text/pdf）', async () => {
    const png = await upload({ filename: 'chart.png', ws: 'ws1' })
    expect(png.status()).toBe(200)
    expect(png.json()).toEqual({ path: 'uploads/chart.png', name: 'chart.png', size: PNG_1X1.length, kind: 'image' })
    expect(readFileSync(join(WS1, 'uploads', 'chart.png')).equals(PNG_1X1)).toBe(true)

    const txt = await upload({ filename: 'notes.txt', ws: 'ws1', body: TXT_BODY })
    expect(txt.status()).toBe(200)
    expect(txt.json()).toEqual({ path: 'uploads/notes.txt', name: 'notes.txt', size: TXT_BODY.length, kind: 'text' })

    const pdf = await upload({ filename: 'doc.pdf', ws: 'ws1', body: PDF_TINY })
    expect(pdf.status()).toBe(200)
    expect(pdf.json()).toEqual({ path: 'uploads/doc.pdf', name: 'doc.pdf', size: PDF_TINY.length, kind: 'pdf' })
  })

  test('⑩ ext 大小写不敏感（.PNG/.TXT/.PDF → 200 kind 对应；audit 建 2）', async () => {
    expect((await upload({ filename: 'UP.PNG', ws: 'ws1' })).json()['kind']).toBe('image')
    expect((await upload({ filename: 'UP.TXT', ws: 'ws1', body: TXT_BODY })).json()['kind']).toBe('text')
    expect((await upload({ filename: 'UP.PDF', ws: 'ws1', body: PDF_TINY })).json()['kind']).toBe('pdf')
  })

  test('⑪ ws 隔离实盘（uploads 落授权 workspace 盘，他 workspace 零写入）', async () => {
    const r = await upload({ filename: 'isolated.txt', ws: 'ws2', body: TXT_BODY })
    expect(r.status()).toBe(200)
    expect(readFileSync(join(WS2, 'uploads', 'isolated.txt')).equals(TXT_BODY)).toBe(true)
    expect(() => readFileSync(join(WS1, 'uploads', 'isolated.txt'))).toThrow()
  })

  test('⑫ 403 越权 ws（workspaceNotGranted 逐字）', async () => {
    const r = await upload({ filename: 'x.png', ws: 'ws-x' })
    expect(r.status()).toBe(403)
    expect(r.json()['code']).toBe('workspaceNotGranted')
  })

  test('⑬ ws query 缺省 main（落授权 main workspace 盘）', async () => {
    const r = await upload({ filename: 'default-ws.txt', body: TXT_BODY })
    expect(r.status()).toBe(200)
    expect(readFileSync(join(MAIN_WS, 'uploads', 'default-ws.txt')).equals(TXT_BODY)).toBe(true)
  })

  test('⑭ unauth 401（host auth fence 集成腿——createHttpHost + execution stub + 无 cookie）', async () => {
    const { createHttpHost } = await import('../src/httpHost')
    const { createSessionHost } = await import('../src/sessionHost')
    const { createLaunchAuth } = await import('../src/auth')
    const { createWorkspaceAuthorizer } = await import('../src/execution/workspaceAuth')
    const dir = mkdtempSync(join(tmpdir(), 'upload-401-'))
    try {
      const sessionHost = createSessionHost({ productId: 'atlascode', scopes: [{ scopeId: 'main', storageDir: dir }] })
      const auth = createLaunchAuth({ secret: 'upload-401-leg-secret-32bytes!!!' })
      const server = createHttpHost({
        sessionHost,
        auth,
        execution: {
          upstream: {
            handleCommand: async () => { throw new Error('unreachable: fence must reject before route') },
            onEvent: () => () => {},
            replaySince: () => { throw new Error('unreachable') },
            createSession: async () => { throw new Error('unreachable') },
            reapAll: async () => {},
          } as never,
          workspaceAuth: createWorkspaceAuthorizer(),
        },
      })
      await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
      const port = (server.address() as { port: number }).port
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/upload?filename=a.png&ws=main`, {
          method: 'POST',
          headers: { host: `127.0.0.1:${port}` },
          body: PNG_1X1,
        })
        expect(res.status).toBe(401)
      } finally {
        await new Promise<void>(resolve => server.close(() => resolve()))
        void closeSync // import 引用面（无 fd 面腿）
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // ── 安全复核折入腿（2026-12-07 commit e2dbe4d 后台复核 ①④⑤ 采）──

  test('⑮ 403 ELOOP = 容纳失败非碰撞（目标位 symlink → 即拒，不入环递增；复核④）', async () => {
    symlinkSync(join(OUTSIDE, 'planted.txt'), join(WS2, 'uploads', 'loop.txt'))
    try {
      const r = await upload({ filename: 'loop.txt', ws: 'ws2', body: TXT_BODY })
      expect(r.status()).toBe(403)
      // 越权落点零写入 + 零环递增副产物（O_NOFOLLOW 命中 = 异常 planted 面
      // fail-closed，非「占用换名」语义——碰撞（EEXIST）才入环）。
      expect(() => readFileSync(join(OUTSIDE, 'loop.txt'))).toThrow()
      expect(() => readFileSync(join(WS2, 'uploads', 'loop-2.txt'))).toThrow()
    } finally {
      rmSync(join(WS2, 'uploads', 'loop.txt'))
    }
  })

  test('⑯ 碰撞环有界（ringCap 耗尽 → 500 零未界循环；复核④）', async () => {
    writeFileSync(join(MAIN_WS, 'uploads', 'cap.txt'), 'one')
    writeFileSync(join(MAIN_WS, 'uploads', 'cap-2.txt'), 'two')
    const r = await upload({ filename: 'cap.txt', ws: 'main', body: TXT_BODY, ringCap: 2 })
    expect(r.status()).toBe(500)
    // 耗尽后零第三次尝试副产物。
    expect(() => readFileSync(join(MAIN_WS, 'uploads', 'cap-3.txt'))).toThrow()
  })

  test('⑰ 权限面 0600/0700（复核⑤：附件件 0600 + uploads 目录 0700）', async () => {
    const { statSync } = await import('node:fs')
    const fresh = mkdtempSync(join(tmpdir(), 'upload-fresh-'))
    try {
      const r = await upload({ filename: 'perm.png', ws: 'fresh', body: PNG_1X1, map: { fresh } })
      expect(r.status()).toBe(200)
      expect(statSync(join(fresh, 'uploads', 'perm.png')).mode & 0o777).toBe(0o600)
      expect(statSync(join(fresh, 'uploads')).mode & 0o777).toBe(0o700)
    } finally {
      rmSync(fresh, { recursive: true, force: true })
    }
  })
})
