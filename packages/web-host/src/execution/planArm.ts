/**
 * W43a 计划臂校验族（SDD 01x-plan W43a 镜像 + 工单卡 1——kind=plan v1 消费面
 * 宿主域纯函数）。
 *
 * 契约钉形（SDD W43a 逐字）：
 * - 严格识别 ExitPlanMode → kind=plan → plan.v=1；
 * - input_digest.state 与 plan.content_state **分判禁混**——两维独立判、独立
 *   报（digestState 原样在案；contentState 独立分类）；批准门 = 两维独立全过；
 * - content_state=complete 必须非空、≤65536 UTF-8 字节、version = 原始字节
 *   SHA-256 小写十六进制（64 hex）；
 * - **禁 trim 后算摘要、禁转换换行、禁自行读取 plan_file**——校验纯函数只依
 *   wire 交付值（content 按原样字节算摘要，零归一化；plan_file 等额外字段零
 *   消费）；
 * - absent/too_large/未知形一律**不能肯定授权**（fail-closed）+ **F4 预注 1
 *   结构性禁形**：不可批形视图恒零正文/版本材料外泄（content/version 恒
 *   undefined）——宿主永不启用 absent-approve 路径的结构地基（卡 3 面板
 *   data-approve 面以 canApprove 为唯一闸）；
 * - **一致性守恒腿（F4 终裁 2026-12-23）**：digest 与 content_state 同源耦合
 *   （引擎 digestFromPlanArm 现役不变式——complete/absent → digest complete；
 *   too_large → digest unavailable/plan_too_large），矛盾组合 = 畸形 → 未知形
 *   fail-closed（零独立批准门——守恒腿与 content 侧 fail-closed 族等效全拒，
 *   不偏离 SDD 逐字：digest 仅供辨识、content 为批准锚）。
 *
 * 非计划臂（tool≠ExitPlanMode ∨ kind≠plan）→ undefined——调用方落既
 * ordinary 审批预览分支（零回归）。
 */
import { createHash } from 'node:crypto'

/** plan 正文分类（complete = 全检过；absent/too_large = 引擎如实形；其余 = 未知形）。 */
export type PlanContentState = 'complete' | 'absent' | 'too_large' | 'unknown_form'

/** 不可批原因（闭集——显文基座归卡 3；本件只出码）。 */
export type PlanUnapprovableReason =
  | 'missing_plan' // plan 块缺席/非对象
  | 'bad_plan_version' // plan.v ≠ 1
  | 'engine_absent' // 引擎 content_state=absent（格② 活体形）
  | 'engine_too_large' // 引擎 content_state=too_large
  | 'bad_content_state' // content_state 未知值 ∨ complete 载荷形态违形
  | 'empty_body' // complete + 空正文
  | 'over_limit' // complete + >65536 UTF-8 字节
  | 'version_mismatch' // version 缺席/非 64 小写 hex/与原始字节 SHA-256 不符
  | 'bad_digest_state' // 一致性守恒腿：digest 与 content_state 耦合矛盾（畸形）

export interface PlanArmView {
  kind: 'plan'
  /** wire input_digest.state 逐字（分判——digest 维度原样在案；非 string = 空串）。 */
  digestState: string
  /** plan 正文分类（独立于 digestState——分判禁混）。 */
  contentState: PlanContentState
  /** 全检过后正文材料（complete 形在位；不可批形恒 undefined——预注 1）。 */
  content?: string
  /** 验真后版本（complete 形在位；不可批形恒 undefined——预注 1）。 */
  version?: string
  canApprove: boolean
  /** 不可批原因（闭集；ready 形缺席）。 */
  reason?: PlanUnapprovableReason
}

const PLAN_BODY_LIMIT = 65_536
const SHA256_HEX_LOWER = /^[0-9a-f]{64}$/

const sha256hex = (content: string): string =>
  createHash('sha256').update(content, 'utf8').digest('hex')

export function readPlanArm(
  toolName: string,
  kind: unknown,
  digest: Record<string, unknown>,
  plan: unknown,
): PlanArmView | undefined {
  if (toolName !== 'ExitPlanMode' || kind !== 'plan') return undefined
  // digest 维度（分判第一维）：wire 原样；非 string state = 空串（门不过）。
  const rawState = (digest as { state?: unknown }).state
  const digestState = typeof rawState === 'string' ? rawState : ''
  const fail = (contentState: PlanContentState, reason: PlanUnapprovableReason): PlanArmView => ({
    kind: 'plan',
    digestState,
    contentState,
    canApprove: false,
    reason,
  })
  if (plan === undefined || plan === null || typeof plan !== 'object' || Array.isArray(plan)) {
    return fail('unknown_form', 'missing_plan')
  }
  const rec = plan as Record<string, unknown>
  if (rec.v !== 1) return fail('unknown_form', 'bad_plan_version')
  const contentState = rec.content_state
  if (contentState !== 'absent' && contentState !== 'too_large' && contentState !== 'complete') {
    return fail('unknown_form', 'bad_content_state')
  }
  // 一致性守恒腿（引擎耦合不变式）：complete/absent ⇔ digest complete；
  // too_large ⇔ digest unavailable。矛盾组合 = 畸形 → 未知形 fail-closed
  // （零材料外泄；非独立批准门——F4 终裁，效果与保守门等效）。
  const expectedDigestState = contentState === 'too_large' ? 'unavailable' : 'complete'
  if (digestState !== expectedDigestState) return fail('unknown_form', 'bad_digest_state')
  if (contentState === 'absent') return fail('absent', 'engine_absent')
  if (contentState === 'too_large') return fail('too_large', 'engine_too_large')
  // complete 载荷全检（SDD 逐字：非空 / ≤65536 UTF-8 字节 / version = 原始
  // 字节 SHA-256 小写 hex；content 原样字节——零 trim 零换行转换）。
  const content = rec.content
  if (typeof content !== 'string') return fail('unknown_form', 'bad_content_state')
  if (content.length === 0) return fail('unknown_form', 'empty_body')
  if (Buffer.byteLength(content, 'utf8') > PLAN_BODY_LIMIT) return fail('unknown_form', 'over_limit')
  const version = rec.version
  if (typeof version !== 'string' || !SHA256_HEX_LOWER.test(version) || version !== sha256hex(content)) {
    return fail('unknown_form', 'version_mismatch')
  }
  // 全检过：ready 形（守恒腿已保证 digest complete——分判两维独立在案）。
  return { kind: 'plan', digestState, contentState: 'complete', content, version, canApprove: true }
}
