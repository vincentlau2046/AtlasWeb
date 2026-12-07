// W-UPLOAD-1 T2：attachments 回合注入——host 组 prompt（工单 v1.1 @c065f7e
// §2 T2 + §5-8「组 prompt 在 host：UI 保持 dumb（只递 attachments），wire 可
// 断言，组装单测直钉」）。
// - 文本类 = 内联 fenced 块（≤32KB §5-5，4 反引号外栅——内容含 ``` 不破栅；
//   超限转 Read 指引形）；图像/PDF = 指引行逐字：「用户附加了文件 `<rel>`
//   （位于工作区目录）。请先用 Read 工具查看该文件后再回应。」
// - 校验面（违者 400 由 routes 层映射 invalidAttachment）：非 string[] /
//   非 uploads/ 平铺相对形（raw reject 先于前缀判定——'\\'、NUL、'..' 任一
//   在场即拒，T1 同族）/ 不存在 / 非 正则文件（uploads 内 symlink 指外 =
//   读原语逃逸面 fail-closed——lstat 分型 T1.1 同族）/ uploads 本身指外
//   （realpath fence T1 ⑦ 镜像）/ 白名单外 ext（上传面永不产 = 带外植入）。
// - kind 分类与上传面共源（uploadRoute.kindForExt 第三集单源）。
// - 零 attachments（undefined 与 [] 同）= prompt 原形不变（回归守）。
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import { kindForExt } from './uploadRoute'

/** 文本内联阈值（§5-5：防 prompt 爆量；超限降级 Read 指引形）。 */
const INLINE_MAX_BYTES = 32 * 1024

const UPLOADS_PREFIX = 'uploads/'

export type AttachmentPromptResult =
  | { ok: true; prompt: string }
  | { ok: false; error: string }

function fail(error: string): AttachmentPromptResult {
  return { ok: false, error }
}

function guidance(rel: string): string {
  return `用户附加了文件 \`${rel}\`（位于工作区目录）。请先用 Read 工具查看该文件后再回应。`
}

/**
 * 组装单点：text + 附件段（'\n\n' 相连）→ 最终 prompt。
 * attachments undefined/[] → prompt = text（byte 原形，回归守）；
 * text 空 + 附件在场 → 附件块单独成 prompt（图像首发回合可达）。
 */
export function composeAttachmentsPrompt(opts: {
  workspaceDir: string
  text: string
  attachments: unknown
}): AttachmentPromptResult {
  const { workspaceDir, text } = opts
  const attachments = opts.attachments
  if (attachments === undefined) return { ok: true, prompt: text }
  if (!Array.isArray(attachments)) return fail('attachments must be an array of strings')
  if (attachments.length === 0) return { ok: true, prompt: text }
  // fence 先立：uploads realpath ∈ workspace realpath（T1 ⑦ 镜像——uploads
  // 本身 symlink 指外 = 附件读面整体失守，fail-closed）。
  let wsReal: string
  try {
    wsReal = realpathSync(workspaceDir)
  } catch {
    return fail('workspace root unavailable')
  }
  let uploadsReal: string
  try {
    uploadsReal = realpathSync(join(workspaceDir, UPLOADS_PREFIX.slice(0, -1)))
  } catch {
    return fail('attachments directory unavailable')
  }
  if (!uploadsReal.startsWith(wsReal + sep)) {
    return fail('attachments directory escapes workspace root')
  }
  const sections: string[] = []
  for (const entry of attachments) {
    if (typeof entry !== 'string' || entry.length === 0) {
      return fail('attachments must be an array of strings')
    }
    // raw reject 形（T1 同族）：反斜杠（win32 分隔符）/ NUL / '..' 任一在场
    // 即拒——先于 uploads/ 前缀判定，零 strip 后过验窗。
    if (entry.includes('\\') || entry.includes('\0') || entry.includes('..')) {
      return fail(`attachment ${JSON.stringify(entry)} must be a relative path under uploads/`)
    }
    if (!entry.startsWith(UPLOADS_PREFIX)) {
      return fail(`attachment ${JSON.stringify(entry)} must be a relative path under uploads/`)
    }
    const name = entry.slice(UPLOADS_PREFIX.length)
    // 平铺钉：上传面仅产 uploads/<name>（'..' 已 raw 拒；'.'/'空名'/嵌套在此收口）。
    if (name.length === 0 || name === '.' || name.includes('/')) {
      return fail(`attachment ${JSON.stringify(entry)} must be a relative path under uploads/`)
    }
    const filePath = join(uploadsReal, name)
    // lstat 分型（T1.1 同族）：非正则文件（symlink/FIFO/设备）= 带外植入
    // → fail-closed——读原语永不穿 symlink 出 uploads/。
    let size: number
    try {
      const st = lstatSync(filePath)
      if (!st.isFile()) return fail(`attachment ${JSON.stringify(entry)} is not a regular file`)
      size = st.size
    } catch {
      return fail(`attachment ${JSON.stringify(entry)} not found`)
    }
    // 二重钉 belt：realpath ∈ uploadsReal（lstat 已拒 symlink，此为目录级
    // 漂移兜底面）。
    let realFile: string
    try {
      realFile = realpathSync(filePath)
    } catch {
      return fail(`attachment ${JSON.stringify(entry)} not found`)
    }
    if (!realFile.startsWith(uploadsReal + sep)) {
      return fail(`attachment ${JSON.stringify(entry)} escapes uploads/`)
    }
    const ext = name.includes('.') ? (name.split('.').pop() ?? '').toLowerCase() : ''
    const kind = kindForExt(ext)
    if (kind === undefined) {
      // 上传白名单外 ext = 带外植入（上传面永不产此类件）→ fail-closed。
      return fail(`attachment ${JSON.stringify(entry)} has an unsupported extension`)
    }
    if (kind === 'text' && size <= INLINE_MAX_BYTES) {
      const content = readFileSync(realFile, 'utf8')
      sections.push(`用户附加了文件 \`${entry}\`（位于工作区目录），内容如下：\n\`\`\`\`${ext}\n${content}\n\`\`\`\``)
    } else {
      sections.push(guidance(entry))
    }
  }
  const block = sections.join('\n\n')
  if (text.length === 0) return { ok: true, prompt: block }
  return { ok: true, prompt: `${text}\n\n${block}` }
}
