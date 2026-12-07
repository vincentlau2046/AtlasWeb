// W-UPLOAD-1 T1：POST /api/upload——workspace 附件上传面（工单 v1.1 @c065f7e
// §2 T1 逐钉；workspaceFile.ts 判例族镜像）。
// - 401 归 host auth fence 既有面——本函数零 auth 参数、零自证（函数级同
//   workspaceFile v1.1 必改 1-a 形；401 集成腿在 uploadRoute.test.ts ⑭）。
// - 校验链序（工单钉）：filename 缺失 400 → **raw 串检查先于 basename**
//   （'/'、'\'、NUL、'..' 任一在场即 403——reject 形非 strip-first，杜绝
//   '../x' basename 后过验〔audit 建 1〕）→ 字节长帽 ≤200B 400〔audit 建 4〕
//   → basename 归一 → ext 白名单 415（**词法大小写不敏感**〔audit 建 2〕；
//   images: png/jpg/jpeg/gif/webp；text: txt/md/markdown/csv/json/log/ts/
//   tsx/js/py/sh/html/css；doc: pdf——上传白名单 = 第三集，与 /api/file 读面
//   双白名单互不推导：允许上传 ≠ 允许读取，三集各自 fail-closed；读面注记：
//   html/sh/js 等经 /api/file 恒 text/plain 无执行面〔W-FILE-1 形〕）→
//   8MB 413（raw body 有界读，超限即停——readJsonBody 同形不整读）→ 0 字节
//   422（§5-4 fail-closed 空件）→ ws 鉴权 403（query ws 缺省 'main'，
//   workspaceDir 真源逐请求取）→ fence（uploads 目录 realpath ∈ workspace
//   realpath 内——uploads 本身 symlink 指外 403 判例 #4 镜像；落盘目标为
//   新件，终组件 symlink 由 'wx' O_EXCL 天然拒 = EEXIST 入碰撞环，永不
//   写穿〔audit 注记 1 TOCTOU 硬化〕）→ 落盘 `<stem>-<n>.<ext>` 递增环。
// - 200 体 = {path: 'uploads/<name>', name, size, kind: 'image'|'text'|'pdf'}。
// - 上传件 mode 0644（非凭据内容件——0600 先例系 token/sidecar 凭据面；
//   引擎同 uid 读，工作内容件随 workspace 常规权限面）。
import { closeSync, constants, mkdirSync, openSync, realpathSync, writeSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { basename, join, sep } from 'node:path'

/** 尺寸帽（§5-3：DeepSeek 量级 + bun 体读内存面安全余量）。 */
const UPLOAD_MAX_BYTES = 8 * 1024 * 1024
/** filename 字节长帽（audit 建 4）。 */
const FILENAME_MAX_BYTES = 200

const IMAGE_EXTS: ReadonlySet<string> = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp'])
const TEXT_EXTS: ReadonlySet<string> = new Set([
  'txt', 'md', 'markdown', 'csv', 'json', 'log', 'ts', 'tsx', 'js', 'py', 'sh', 'html', 'css',
])

function rejectJson(res: ServerResponse, status: number, body: Record<string, string>): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

/**
 * 判据面全同步执行（body 有界异步收集除外）；返回 Promise 在 res finish/close
 * 兑现（调用方 httpHost 与测试同得确定性——workspaceFile 判例同形）。
 */
export function handleUpload(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  opts: { workspaceDir(workspaceId: string): string | undefined },
): Promise<void> {
  const done = new Promise<void>(resolve => {
    res.once('finish', () => resolve())
    res.once('close', () => resolve())
  })
  void (async () => {
    try {
      await uploadInner(req, res, url, opts)
    } catch {
      if (res.headersSent !== true) {
        rejectJson(res, 500, { error: 'upload failed' })
        return
      }
      res.destroy()
    }
  })()
  return done
}

async function uploadInner(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  opts: { workspaceDir(workspaceId: string): string | undefined },
): Promise<void> {
  const rawName = url.searchParams.get('filename')
  // ① 400 filename 缺失/空。
  if (rawName === null || rawName.length === 0) {
    rejectJson(res, 400, { error: 'filename query parameter is required' })
    return
  }
  // ② 403 raw 串检查 **先于 basename**（reject 形）：分隔符越面（'/' join
  //    逃逸、'\' win32 分隔符越面）、NUL 截断、'..' 相对穿越——任一在场即拒，
  //    零 strip 后过验窗（audit 建 1）。
  if (rawName.includes('/') || rawName.includes('\\') || rawName.includes('\0') || rawName.includes('..')) {
    rejectJson(res, 403, { error: 'filename contains forbidden characters' })
    return
  }
  // ③ 400 字节长帽（字符长 ≠ 字节长——UTF-8 多字节 filename 以 Buffer 权威
  //    计，audit 建 4）。
  if (Buffer.byteLength(rawName, 'utf8') > FILENAME_MAX_BYTES) {
    rejectJson(res, 400, { error: `filename exceeds ${String(FILENAME_MAX_BYTES)} bytes` })
    return
  }
  // ④ basename 归一（raw 检查已拒分隔符，此处保形——platform 差异兜底面）。
  const name = basename(rawName)
  // ⑤ 415 ext 白名单（词法大小写不敏感——真件名由 fs 权威；workspaceFile
  //    :124 同形词法面）。上传白名单 = 第三集（读面双集互不推导）。
  const ext = name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : ''
  const kind = IMAGE_EXTS.has(ext) ? 'image' : TEXT_EXTS.has(ext) ? 'text' : ext === 'pdf' ? 'pdf' : undefined
  if (kind === undefined) {
    rejectJson(res, 415, { error: `unsupported media type: .${ext || '(none)'}` })
    return
  }
  // ⑥ raw body 有界读（8MB，超限即停不整读；413 → 0 字节 422）。
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    total += (chunk as Buffer).length
    if (total > UPLOAD_MAX_BYTES) {
      rejectJson(res, 413, { error: 'upload exceeds 8 MiB limit' })
      return
    }
    chunks.push(chunk as Buffer)
  }
  const body = Buffer.concat(chunks)
  if (body.length === 0) {
    rejectJson(res, 422, { error: 'empty file' })
    return
  }
  // ⑦ 403 ws 鉴权（query ws 缺省 'main'；workspaceDir 真源逐请求取——
  //    吊销即时生效，workspaceFile ② 同形）。
  const wsId = url.searchParams.get('ws') ?? 'main'
  const wsDir = opts.workspaceDir(wsId)
  if (wsDir === undefined) {
    rejectJson(res, 403, { code: 'workspaceNotGranted' })
    return
  }
  // ⑧ fence：workspace realpath 先立（ vanished ws 不复创——mkdirp 只在
  //    真实 ws 内）；uploads 目录 mkdirp 后 realpath ∈ ws realpath 内
  //    （uploads 本身 symlink 指外 403——判例 #4 镜像）。
  let wsReal: string
  try {
    wsReal = realpathSync(wsDir)
  } catch {
    rejectJson(res, 403, { error: 'workspace root unavailable' })
    return
  }
  const uploadsDir = join(wsDir, 'uploads')
  mkdirSync(uploadsDir, { recursive: true })
  let uploadsReal: string
  try {
    uploadsReal = realpathSync(uploadsDir)
  } catch {
    rejectJson(res, 403, { error: 'path escapes workspace root' })
    return
  }
  if (!uploadsReal.startsWith(wsReal + sep)) {
    rejectJson(res, 403, { error: 'path escapes workspace root' })
    return
  }
  // ⑨ 落盘 O_EXCL 'wx' 递增环（audit 注记 1：stat-then-write TOCTOU 硬化
  //    ——碰撞探测与占位同原子步；终组件 symlink 命中 O_EXCL EEXIST 同环
  //    递增，永不写穿）。file mode 0644（非凭据内容件）。
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const extRaw = dot > 0 ? name.slice(dot) : ''
  for (let n = 1; ; n++) {
    const finalName = n === 1 ? name : `${stem}-${String(n)}${extRaw}`
    let fd: number
    try {
      fd = openSync(join(uploadsReal, finalName), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o644)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'EEXIST' || code === 'ELOOP') continue // 碰撞/symlink → 环递增
      throw error
    }
    try {
      writeSync(fd, body)
    } finally {
      closeSync(fd)
    }
    rejectJson(res, 200, { path: `uploads/${finalName}`, name: finalName, size: body.length, kind })
    return
  }
}
