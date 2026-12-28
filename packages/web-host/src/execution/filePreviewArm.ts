// W47 首卡 T2：CD0 file_preview 臂校验族（工单 v1.0 §1 锚 review-delivery
// §CD0a/b——planArm 镜像形，SDD「镜像既有 plan 臂展开形」逐字）。
//
// 契约钉形（SDD 逐字）：
// - operation: write|edit（NotebookEdit v1 不加臂——caller 域守卫）；
// - content_state: complete|too_large|sensitive|unavailable；
// - path_display: 工作区相对 POSIX，无前导 /、无 ..；
// - pre_sha256: 64hex | 'absent'；post_sha256: 64hex；
// - diff 可选 ≤128KiB（complete 形材料）；
// - digest 守恒腿（引擎 digestFromFilePreviewArm 耦合不变式）：content_state
//   complete ⇔ input_digest.state complete；其余 ⇔ unavailable——矛盾 = 畸形
//   fail-closed；
// - 材料分界（预注 1 同构）：**内容材料**（post_sha256/diff）不可批形恒
//   undefined；**身份材料**（path_display/pre_sha256）非 complete 形保留——
//   显文面须示「哪个文件因何不可预览」（sensitive 路径本身即敏感类证据面）。
// 非 file 臂（tool∉{Write,Edit} ∨ arm 缺席）→ undefined——调用方落既有
// ordinary 分支（零回归）。

export type FileContentState = 'complete' | 'too_large' | 'sensitive' | 'unavailable' | 'unknown_form'

export type FilePreviewUnapprovableReason =
  | 'missing_arm'
  | 'bad_operation'
  | 'bad_path'
  | 'bad_sha'
  | 'bad_content_state'
  | 'digest_mismatch'
  | 'bad_diff'
  | 'over_size'
  | 'engine_unavailable'
  | 'sensitive_path'

export interface FilePreviewArmView {
  kind: 'file_preview'
  operation: 'write' | 'edit'
  pathDisplay: string
  /** 'absent' | 64hex（wire 原样——新建文件形 absent；身份材料非 complete 形保留）。 */
  preSha256: string
  /** complete 形在位；不可批形恒 undefined（内容材料分界）。 */
  postSha256?: string
  contentState: FileContentState
  /** complete 形在位（≤128KiB）；不可批形恒 undefined。 */
  diff?: string
  canApprove: boolean
  reason?: FilePreviewUnapprovableReason
}

const SHA256_HEX_LOWER = /^[0-9a-f]{64}$/
const DIFF_LIMIT = 128 * 1024

export function readFilePreviewArm(
  toolName: string,
  digest: Record<string, unknown>,
  arm: unknown,
): FilePreviewArmView | undefined {
  if (toolName !== 'Write' && toolName !== 'Edit') return undefined
  const digestState = typeof (digest as { state?: unknown }).state === 'string' ? (digest as { state?: unknown }).state as string : ''
  if (arm === undefined || arm === null || typeof arm !== 'object' || Array.isArray(arm)) {
    return { kind: 'file_preview', operation: 'write', pathDisplay: '', preSha256: '', contentState: 'unknown_form', canApprove: false, reason: 'missing_arm' }
  }
  const rec = arm as Record<string, unknown>
  const operation = rec.operation
  if (operation !== 'write' && operation !== 'edit') {
    return { kind: 'file_preview', operation: 'write', pathDisplay: '', preSha256: '', contentState: 'unknown_form', canApprove: false, reason: 'bad_operation' }
  }
  const pathDisplay = rec.path_display
  if (typeof pathDisplay !== 'string' || pathDisplay.length === 0 || pathDisplay.length > 512
    || pathDisplay.startsWith('/') || pathDisplay.split('/').some(part => part === '..' || part.trim() !== part)) {
    return { kind: 'file_preview', operation, pathDisplay: '', preSha256: '', contentState: 'unknown_form', canApprove: false, reason: 'bad_path' }
  }
  const pre = rec.pre_sha256
  if (pre !== 'absent' && (typeof pre !== 'string' || !SHA256_HEX_LOWER.test(pre))) {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: '', contentState: 'unknown_form', canApprove: false, reason: 'bad_sha' }
  }
  const post = rec.post_sha256
  if (typeof post !== 'string' || !SHA256_HEX_LOWER.test(post)) {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState: 'unknown_form', canApprove: false, reason: 'bad_sha' }
  }
  const contentState = rec.content_state
  if (contentState !== 'complete' && contentState !== 'too_large' && contentState !== 'sensitive' && contentState !== 'unavailable') {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState: 'unknown_form', canApprove: false, reason: 'bad_content_state' }
  }
  // digest 守恒腿（planArm 同构）：complete ⇔ digest complete；其余 ⇔ unavailable。
  const expectedDigestState = contentState === 'complete' ? 'complete' : 'unavailable'
  if (digestState !== expectedDigestState) {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState: 'unknown_form', canApprove: false, reason: 'digest_mismatch' }
  }
  const diff = rec.diff
  if (diff !== undefined && (typeof diff !== 'string' || Buffer.byteLength(diff, 'utf8') > DIFF_LIMIT)) {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState: 'unknown_form', canApprove: false, reason: 'bad_diff' }
  }
  if (contentState === 'too_large') {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState, canApprove: false, reason: 'over_size' }
  }
  if (contentState === 'sensitive') {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState, canApprove: false, reason: 'sensitive_path' }
  }
  if (contentState === 'unavailable') {
    return { kind: 'file_preview', operation, pathDisplay, preSha256: pre as string, contentState, canApprove: false, reason: 'engine_unavailable' }
  }
  return {
    kind: 'file_preview', operation, pathDisplay, preSha256: pre as string,
    postSha256: post as string, contentState: 'complete', canApprove: true,
    ...(typeof diff === 'string' ? { diff } : {}),
  }
}
