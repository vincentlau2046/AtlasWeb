// W-DLV-1 T2（工单 §3 RED 腿名单，v1.1 必改 1 重划后 13 枚逐枚对表）：
// serveWorkspaceFile——GET/HEAD /api/file 判据面。
// 401 归 host auth fence 既有面（v1.1 必改 1-a：本函数零 auth 参数、零自
// 证——本文件零 401 腿；pw L4 wire 腿保留 401 断言）。
// TOCTOU 硬形（v1.1 建议 1）：open(realpath(join(root,path)), O_RDONLY |
// O_NOFOLLOW) → fstat(fd) isFile/size → 同 fd 流式（path 零复开）。
// 解码面注记：WHATWG URLSearchParams 对坏 % 序列不掷（替换符吞化）——
// 「解码失败」腿由缺参/空参 400 面承载（400 族同一判据面）。
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Writable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'

const ROOT = join(tmpdir(), 'wsfile-fixture')
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const SVG_TINY = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>'

beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(join(ROOT, 'report'), { recursive: true })
  writeFileSync(join(ROOT, 'report', 'chart.png'), PNG_1X1)
  writeFileSync(join(ROOT, 'notes.txt'), 'not an image')
  writeFileSync(join(ROOT, 'pic.svg'), SVG_TINY)
  writeFileSync(join(ROOT, 'report.png'), 'will be replaced by a directory below')
  rmSync(join(ROOT, 'report.png'), { recursive: true, force: true })
  mkdirSync(join(ROOT, 'report.png'), { recursive: true })
  writeFileSync(join(ROOT, 'missing-but-not-requested.png'), PNG_1X1)
  // 越界件：root 外真件（③ 穿越与 ⑤ symlink 逃逸的落点）。
  writeFileSync(join(ROOT, '..', 'wsfile-fixture-outside.png'), PNG_1X1)
  symlinkSync(join(ROOT, '..', 'wsfile-fixture-outside.png'), join(ROOT, 'escape.png'))
  // W-FILE-1 R1：文本族 fixture（正腿 .md/.ts/.txt/.html + dotfile 词法腿 + 大小写）。
  writeFileSync(join(ROOT, 'notes.md'), '# notes\n\nbody line\n')
  writeFileSync(join(ROOT, 'script.ts'), 'export const x = 1\n')
  writeFileSync(join(ROOT, 'page.html'), '<html><body>hi</body></html>\n')
  writeFileSync(join(ROOT, '.gitignore'), 'node_modules/\n')
  writeFileSync(join(ROOT, '.dockerfile'), 'FROM scratch\n')
  writeFileSync(join(ROOT, '.env'), 'K=V\n')
  writeFileSync(join(ROOT, 'pkg.lock'), '[]\n')
  writeFileSync(join(ROOT, 'upper.MD'), '# upper\n')
  // W-FILE-1 R1 负样：白名单外 ext（存在件）+ 真无 ext。
  writeFileSync(join(ROOT, 'blob.bin'), Buffer.from([0, 1, 2, 255]))
  writeFileSync(join(ROOT, 'blob.exe'), 'MZ')
  writeFileSync(join(ROOT, 'README'), 'no extension')
  // ⑩ 超帽：稀疏文件 25MiB+1（fstat size 面，零读出）。
  writeFileSync(join(ROOT, 'big.png'), '')
  truncateSync(join(ROOT, 'big.png'), 25 * 1024 * 1024 + 1)
  // W-FILE-1 R1 围栏负腿继承（文本 ext 隔离面）。
  writeFileSync(join(ROOT, '..', 'wsfile-fixture-outside.md'), 'outside md')
  symlinkSync(join(ROOT, '..', 'wsfile-fixture-outside.md'), join(ROOT, 'escape.md'))
  writeFileSync(join(ROOT, 'dir.md'), 'placeholder')
  rmSync(join(ROOT, 'dir.md'), { recursive: true, force: true })
  mkdirSync(join(ROOT, 'dir.md'), { recursive: true })
  // W-FILE-1 R1 ⑩ 继承：文本 ext 超帽（稀疏件 25MiB+1，fstat size 面）。
  writeFileSync(join(ROOT, 'big.txt'), '')
  truncateSync(join(ROOT, 'big.txt'), 25 * 1024 * 1024 + 1)
})

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  rmSync(join(ROOT, '..', 'wsfile-fixture-outside.png'), { force: true })
  rmSync(join(ROOT, '..', 'wsfile-fixture-outside.md'), { force: true })
})

/** 假 req/res：writeHead 捕获 + Writable 收体（pipe 流式真形）。 */
function fakePair(method: 'GET' | 'HEAD'): {
  req: IncomingMessage
  res: ServerResponse
  status: () => number
  headers: () => Record<string, unknown>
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
  const req = { method } as unknown as IncomingMessage
  return {
    req, res,
    status: () => captured?.status ?? -1,
    headers: () => captured?.headers ?? {},
    body: () => Buffer.concat(chunks),
  }
}

async function serve(ws: string | undefined, rawPath: string | undefined, method: 'GET' | 'HEAD' = 'GET') {
  const { serveWorkspaceFile } = await import('../src/workspaceFile')
  const url = new URL('http://127.0.0.1/api/file')
  if (ws !== undefined) url.searchParams.set('workspaceId', ws)
  if (rawPath !== undefined) url.searchParams.set('path', rawPath)
  const pair = fakePair(method)
  await serveWorkspaceFile(pair.req, pair.res, url, {
    workspaceDir: (id: string) => (id === 'ws1' ? ROOT : undefined),
  })
  return pair
}

describe('W-DLV-1 T2: workspaceFile 13 腿', () => {
  test('① 400 缺参/空参（workspaceId 缺 / path 缺 / path 空）', async () => {
    expect((await serve(undefined, 'report/chart.png')).status()).toBe(400)
    expect((await serve('ws1', undefined)).status()).toBe(400)
    expect((await serve('ws1', '')).status()).toBe(400)
  })

  test('② 403 workspaceNotGranted（code 逐字）', async () => {
    const p = await serve('ws-x', 'report/chart.png')
    expect(p.status()).toBe(403)
    expect((p.headers() as { 'content-type'?: string })['content-type']).toContain('application/json')
    expect(JSON.parse(p.body().toString('utf8'))).toEqual({ code: 'workspaceNotGranted' })
  })

  test('③ 403 ../ 穿越（root 外真件落点，图 ext 隔离 fence 面）', async () => {
    expect((await serve('ws1', '../wsfile-fixture-outside.png')).status()).toBe(403)
  })

  test('④ 403 绝对路径根外（raw 首字符 "/" 拒）', async () => {
    expect((await serve('ws1', '/etc/passwd.png')).status()).toBe(403)
  })

  test('⑤ 403 symlink 逃逸（root 内 symlink → root 外真件）', async () => {
    expect((await serve('ws1', 'escape.png')).status()).toBe(403)
  })

  test('⑥ 403 NUL / 反斜杠（tryServeStatic:180 先例同形）', async () => {
    expect((await serve('ws1', 'ch\0art.png')).status()).toBe(403)
    expect((await serve('ws1', 'report\\chart.png')).status()).toBe(403)
  })

  test('⑦ 404 目录（ext 白名单内目录名 → open 成功 fstat 非 regular）', async () => {
    expect((await serve('ws1', 'report.png')).status()).toBe(404)
  })

  test('⑧ 404 缺席', async () => {
    expect((await serve('ws1', 'no-such-chart.png')).status()).toBe(404)
  })

  test('⑨ 415 ext 白名单外（存在件 .bin/.exe + 真无 ext README → .(none)）——W-FILE-1 后 .txt 迁入文本族，负样换 .bin', async () => {
    expect((await serve('ws1', 'blob.bin')).status()).toBe(415)
    expect((await serve('ws1', 'blob.exe')).status()).toBe(415)
    const none = await serve('ws1', 'README')
    expect(none.status()).toBe(415)
    expect(JSON.parse(none.body().toString('utf8'))).toEqual({ error: 'unsupported media type: .(none)' })
  })

  test('⑩ 413 超帽（fstat size 25MiB+1 稀疏件）', async () => {
    expect((await serve('ws1', 'big.png')).status()).toBe(413)
  })

  test('⑪ 200 png 字节≡ + 四头恒（content-type/nosniff/cache-control/content-length）', async () => {
    const p = await serve('ws1', 'report/chart.png')
    expect(p.status()).toBe(200)
    expect(p.body()).toEqual(PNG_1X1)
    const h = p.headers() as Record<string, string>
    expect(h['content-type']).toBe('image/png')
    expect(h['x-content-type-options']).toBe('nosniff')
    expect(h['cache-control']).toBe('private, max-age=60')
    expect(Number(h['content-length'])).toBe(PNG_1X1.length)
  })

  test('⑫ 200 svg：nosniff + CSP 双头（default-src none; style-src unsafe-inline）', async () => {
    const p = await serve('ws1', 'pic.svg')
    expect(p.status()).toBe(200)
    const h = p.headers() as Record<string, string>
    expect(h['content-type']).toBe('image/svg+xml')
    expect(h['x-content-type-options']).toBe('nosniff')
    expect(h['content-security-policy']).toBe("default-src 'none'; style-src 'unsafe-inline'")
  })

  test('⑬ HEAD 200 零体（四头恒）', async () => {
    const p = await serve('ws1', 'report/chart.png', 'HEAD')
    expect(p.status()).toBe(200)
    expect(p.body().length).toBe(0)
    const h = p.headers() as Record<string, string>
    expect(h['content-type']).toBe('image/png')
    expect(h['x-content-type-options']).toBe('nosniff')
    expect(h['cache-control']).toBe('private, max-age=60')
    expect(Number(h['content-length'])).toBe(PNG_1X1.length)
  })
})

describe('W-FILE-1 R1: 文本白名单族（工单 §2 钉 1-4，v1.1 dotfile 词法腿折入）', () => {
  test('R1-1 .md/.ts/.txt 200：content-type 恒 text/plain; charset=utf-8 + 字节≡ + 四头恒', async () => {
    for (const [name, body] of [['notes.md', '# notes\n\nbody line\n'], ['script.ts', 'export const x = 1\n'], ['notes.txt', 'not an image']] as const) {
      const p = await serve('ws1', name)
      expect(p.status()).toBe(200)
      expect(p.body().toString('utf8')).toBe(body)
      const h = p.headers() as Record<string, string>
      expect(h['content-type']).toBe('text/plain; charset=utf-8')
      expect(h['x-content-type-options']).toBe('nosniff')
      expect(h['cache-control']).toBe('private, max-age=60')
      expect(Number(h['content-length'])).toBe(Buffer.byteLength(body))
    }
  })

  test('R1-2 html 以源码文本形态呈现：text/plain 绝非 text/html（nosniff 恒在）', async () => {
    const p = await serve('ws1', 'page.html')
    expect(p.status()).toBe(200)
    const h = p.headers() as Record<string, string>
    expect(h['content-type']).toBe('text/plain; charset=utf-8')
    expect(h['content-type'].startsWith('text/html')).toBe(false)
    expect(h['x-content-type-options']).toBe('nosniff')
  })

  test('R1-3 dotfile 词法腿：.gitignore/.dockerfile/.env/.lock → split(\'.\').pop() 命中 → 200', async () => {
    for (const name of ['.gitignore', '.dockerfile', '.env', 'pkg.lock']) {
      const p = await serve('ws1', name)
      expect(p.status(), name).toBe(200)
      expect((p.headers() as Record<string, string>)['content-type'], name).toBe('text/plain; charset=utf-8')
    }
  })

  test('R1-4 大小写不敏感：.MD → 200 text/plain（词法 lower 同现形）', async () => {
    const p = await serve('ws1', 'upper.MD')
    expect(p.status()).toBe(200)
    expect((p.headers() as Record<string, string>)['content-type']).toBe('text/plain; charset=utf-8')
  })

  test('R1-5 围栏负腿全族继承（文本 ext 隔离面）：../ 穿越 403 / symlink 403 / 目录 404 / 超帽 413', async () => {
    expect((await serve('ws1', '../wsfile-fixture-outside.md')).status()).toBe(403)
    expect((await serve('ws1', 'escape.md')).status()).toBe(403)
    expect((await serve('ws1', 'dir.md')).status()).toBe(404)
    expect((await serve('ws1', 'big.txt')).status()).toBe(413)
  })

  test('R1-6 HEAD .md 200 零体（四头恒，文本族同面）', async () => {
    const p = await serve('ws1', 'notes.md', 'HEAD')
    expect(p.status()).toBe(200)
    expect(p.body().length).toBe(0)
    const h = p.headers() as Record<string, string>
    expect(h['content-type']).toBe('text/plain; charset=utf-8')
    expect(h['x-content-type-options']).toBe('nosniff')
    expect(Number(h['content-length'])).toBe(Buffer.byteLength('# notes\n\nbody line\n'))
  })
})
