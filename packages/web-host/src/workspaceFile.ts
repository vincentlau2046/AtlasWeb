// W-DLV-1 T2：GET/HEAD /api/file——workspace 图片白名单只读服务面（v0）。
// 工单 §2 钉（v1.1 折入后形）：
// - 401 归 host auth fence 既有面——本函数零 auth 参数、零自证（必改 1-a）。
// - 判据序：400 缺参 → 403 workspaceNotGranted（workspaceDir undefined，
//   E1 同形）→ 403 raw path NUL/反斜杠/绝对根外（tryServeStatic:180 先例
//   同形）→ 415 ext 白名单外 → realpath 围栏（../ ∥ symlink 逃逸 → 403）
//   → open/fstat（ENOENT/非 regular → 404；超帽 → 413）→ 200 同 fd 流式。
// - TOCTOU 硬形（v1.1 建议 1 采纳）：open(realpath(join(root, path)),
//   O_RDONLY|O_NOFOLLOW|O_NONBLOCK) → fstat(fd) isFile/size → 该 fd 流式
//   （path 零复开；FIFO/symlink 拒随 open/fstat 免费获得——O_NONBLOCK 防
//   FIFO open 阻塞，isFile 拒之）。
// - 响应头恒：X-Content-Type-Options: nosniff ∧ Cache-Control: private,
//   max-age=60；svg 额外 CSP default-src 'none'; style-src 'unsafe-inline'。
import { closeSync, constants, createReadStream, fstatSync, openSync, realpathSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join, sep } from 'node:path'

/** ext 白名单（v0 图片面——§5-1 裁定：新读取面红线最小化）。 */
const EXT_CONTENT_TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
}

/**
 * W-FILE-1 T1：文本白名单族（工单 §2 钉 1-2）——与图片族并列同构，显式列举
 * fail-closed（未知 ext 恒 415），值恒 `text/plain; charset=utf-8`，绝不
 * text/html/application/xhtml/任何可执行型（nosniff 已恒在 + text/plain =
 * 注入类整族灭；html/htm 以源码文本形态呈现 = 设计意图）。svg 维持图片面
 * （CSP 已有）不迁。25 MiB 帽共享不另设；判据序/围栏/TOCTOU/四头恒零改动。
 * 词表：覆盖常见码/文/配面（工单 §2 钉 1 v1 集——漏项 = 后续波加行）；
 * dotfile 词法面 = split('.').pop()（`.gitignore`/`.dockerfile`/`.lock` 等
 * 点分形天然命中；真无 ext（README/Dockerfile 形）恒 415 '.(none)'）。
 */
const TEXT_PLAIN = 'text/plain; charset=utf-8'
export const EXT_TEXT: ReadonlySet<string> = new Set([
  // 文/数据/配
  'txt', 'md', 'markdown', 'json', 'jsonc', 'csv', 'tsv', 'log', 'xml', 'yml', 'yaml', 'toml',
  'ini', 'cfg', 'conf', 'env', 'properties',
  // web
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'css', 'scss', 'less', 'html', 'htm',
  // 脚本
  'py', 'rb', 'php', 'pl', 'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'sql',
  // 系统/编译
  'rs', 'go', 'java', 'kt', 'kts', 'swift', 'c', 'h', 'cpp', 'hpp', 'cc', 'hh', 'cs',
  'm', 'mm', 'vue', 'svelte', 'dart', 'lua', 'r', 'jl', 'scala', 'ex', 'exs', 'erl', 'clj',
  // 构建/工具（点分形入列：.dockerfile/.gitignore/.editorconfig/.makefile/.lock）
  'gradle', 'cmake', 'mk', 'gitignore', 'editorconfig', 'dockerfile', 'makefile', 'lock',
])

/** 尺寸帽（§2 钉 25 MiB）。 */
const MAX_BYTES = 25 * 1024 * 1024

const SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'"

function rejectJson(res: ServerResponse, status: number, body: Record<string, string>): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

/**
 * 判据面全同步执行；返回 Promise 在 res finish/close 兑现（pipe 流式异步
 * 收尾——调用方（httpHost）与测试同得确定性；断连 close 兜底 resolve）。
 */
export function serveWorkspaceFile(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  opts: { workspaceDir(id: string): string | undefined },
): Promise<void> {
  const done = new Promise<void>(resolve => {
    res.once('finish', () => resolve())
    res.once('close', () => resolve())
  })
  try {
    serveInner(req, res, url, opts)
  } catch {
    if (res.headersSent !== true) {
      rejectJson(res, 500, { error: 'file serve failed' })
      return done
    }
    res.destroy()
  }
  return done
}

function serveInner(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  opts: { workspaceDir(id: string): string | undefined },
): void {
  const workspaceId = url.searchParams.get('workspaceId')
  const rawPath = url.searchParams.get('path')
  // ① 400 缺参/空参（WHATWG URLSearchParams 对坏 % 序列不掷——解码失败
  // 面由缺参 400 族承载；见测试文件注记）。
  if (workspaceId === null || workspaceId.length === 0 || rawPath === null || rawPath.length === 0) {
    rejectJson(res, 400, { error: 'workspaceId and path query parameters are required' })
    return
  }
  // ② 403 workspaceNotGranted（E1 同形；workspaceDir 真源逐请求取）。
  const root = opts.workspaceDir(workspaceId)
  if (root === undefined) {
    rejectJson(res, 403, { code: 'workspaceNotGranted' })
    return
  }
  // ⑥/④ 403 raw path 形拒：NUL / 反斜杠（win32 分隔符越面） / 绝对路径
  // （raw 首字符 '/'——join 会中和首部 '/'，此处入口钉先行）。
  if (rawPath.includes('\0') || rawPath.includes('\\') || rawPath.startsWith('/')) {
    rejectJson(res, 403, { error: 'path contains forbidden characters' })
    return
  }
  // ⑨ 415 ext 白名单（大小写不敏感——URL 路径件名语义同 fs 大小写敏感
  // 面分离：白名单按 ext 词法判，真件名由 fs 权威）。W-FILE-1 T1：图片族
  // 真型 + 文本族恒 text/plain 双面，并集外恒 415。
  const ext = rawPath.includes('.') ? (rawPath.split('.').pop() ?? '').toLowerCase() : ''
  const contentType = EXT_CONTENT_TYPES[ext] ?? (EXT_TEXT.has(ext) ? TEXT_PLAIN : undefined)
  if (contentType === undefined) {
    rejectJson(res, 415, { error: `unsupported media type: .${ext || '(none)'}` })
    return
  }
  // 围栏：realpath(join(root, path)) ∧ 前缀 realpath(root)+sep（③ ../ 穿越
  // 与 ⑤ symlink 逃逸同 fence；ENOENT → 404 先于此处落面）。
  let rootReal: string
  let resolved: string
  try {
    rootReal = realpathSync(root)
    resolved = realpathSync(join(root, rawPath))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      rejectJson(res, 404, { error: 'not found' })
      return
    }
    rejectJson(res, 403, { error: 'path escapes workspace root' })
    return
  }
  if (!resolved.startsWith(rootReal + sep)) {
    rejectJson(res, 403, { error: 'path escapes workspace root' })
    return
  }
  // TOCTOU 硬形：open 已 realpath 的路径 + O_NOFOLLOW（终组件 symlink
  // 竞态拒）+ O_NONBLOCK（FIFO open 阻塞防）→ fstat(fd) 权威判。
  let fd: number
  try {
    fd = openSync(resolved, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') {
      rejectJson(res, 404, { error: 'not found' })
      return
    }
    if (code === 'ELOOP') {
      rejectJson(res, 403, { error: 'path escapes workspace root' })
      return
    }
    rejectJson(res, 500, { error: 'file open failed' })
    return
  }
  try {
    const st = fstatSync(fd)
    // ⑦ 404 非 regular file（目录/FIFO 随 fstat 拒）。
    if (!st.isFile()) {
      closeSync(fd)
      rejectJson(res, 404, { error: 'not a regular file' })
      return
    }
    // ⑩ 413 超帽。
    if (st.size > MAX_BYTES) {
      closeSync(fd)
      rejectJson(res, 413, { error: 'file exceeds 25 MiB limit' })
      return
    }
    // ⑪/⑫/⑬ 200：同 fd 流式（path 零复开）+ 四头恒（svg 加 CSP）。
    const headers: Record<string, string | number> = {
      'content-type': contentType,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=60',
      'content-length': st.size,
    }
    if (ext === 'svg') headers['content-security-policy'] = SVG_CSP
    res.writeHead(200, headers)
    if (req.method === 'HEAD') {
      closeSync(fd)
      res.end()
      return
    }
    const stream = createReadStream(undefined, { fd, autoClose: true })
    stream.pipe(res)
  } catch {
    try { closeSync(fd) } catch { /* fd 已闭——幂等收尾 */ }
    if (res.headersSent !== true) {
      rejectJson(res, 500, { error: 'file serve failed' })
      return
    }
    res.destroy()
  }
}
