import { readPlanArm, type PlanArmView } from './planArm'
import { readFilePreviewArm, type FilePreviewArmView } from './filePreviewArm'

export type ApprovalReason = 'ordinary_ask' | 'explicit_ask' | 'safety_check' | 'unknown'

export interface ApprovalPreview {
  command?: string
  target?: string
  offer?: { preview: string; scopes: RuleScope[] }
  purpose?: string
  /** W4-S1：B 卡触发原因四值（engine 0.1.157 wire；缺席 = 未报告面）。 */
  reason?: ApprovalReason
  /** W43a：计划臂视图（kind=plan 消费面——校验族全检输出；卡 3 面板
   *  data-approve 面唯一闸 = canApprove，不可批形零 body 材料外泄）。 */
  plan?: PlanArmView
  /** W47 T2：CD0 file_preview 臂视图（Write/Edit 消费面——planArm 镜像形；
   *  不可批形零内容材料外泄，身份材料 path/pre 保留显文）。 */
  agent?: { type: string; description: string; prompt: string; modelRole: string; modelSource: string }
  filePreview?: FilePreviewArmView
  canApprove: boolean
}

export function readAgentPreview(value: unknown, binding: {
  workspaceId: string; sessionId: string; turnId: string; runId: string
}, digest: Record<string, unknown>, reason?: ApprovalReason) {
  const row = value as Record<string, unknown> | null
  if (!row || row.v !== 1 || row.workspace_id !== binding.workspaceId || row.session_id !== binding.sessionId ||
      row.turn_id !== binding.turnId || row.run_id !== binding.runId || row.run_in_background !== true ||
      digest.state !== 'complete' || typeof row.input_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.input_sha256)) return
  const safe = (value: unknown, limit: number, multiline = false): value is string =>
    typeof value === 'string' && !!value.trim() && Buffer.byteLength(value) <= limit &&
    !/[\p{Cc}\p{Cf}]/u.test(multiline ? value.replace(/[\t\n]/g, '') : value)
  const { agent_type, description, prompt, model_role, model_source } = row
  if (!safe(agent_type, 256) || !safe(description, 256) || !safe(prompt, 8192, true) ||
      typeof model_role !== 'string' || !['premium', 'fast', 'small'].includes(model_role) ||
      typeof model_source !== 'string' || !['requested', 'agent_default', 'inherited'].includes(model_source)) return
  const preview: ApprovalPreview = {
    reason, canApprove: true,
    agent: { type: agent_type, description, prompt, modelRole: model_role, modelSource: model_source },
  }
  return { preview, digest: row.input_sha256 }
}

export function readApprovalPreview(tool: string, kind: unknown, digest: Record<string, unknown>, purpose: unknown, reason?: ApprovalReason, plan?: unknown, filePreview?: unknown): ApprovalPreview {
  const unsafe = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\u00ad]/
  const description = typeof purpose === 'string' && Buffer.byteLength(purpose) <= 256
    && !unsafe.test(purpose) && !/[\n\t]/.test(purpose) ? { purpose } : {}
  // W43a：计划臂分支（严格识别 ExitPlanMode ∧ kind=plan——校验族全检；
  // absent/too_large/未知形 fail-closed + 预注 1 结构性禁形地基）。
  if (tool === 'ExitPlanMode' && kind === 'plan') {
    const view = readPlanArm(tool, kind, digest, plan)
    if (view !== undefined) return { ...description, reason, plan: view, canApprove: view.canApprove }
  }
  // W47 T2：CD0 file_preview 臂分支（严格识别 Write/Edit ∧ 臂在场——校验族
  // 全检；sensitive/too_large/unavailable 零内容材料外泄 + digest 守恒腿）。
  if ((tool === 'Write' || tool === 'Edit') && filePreview !== undefined) {
    const view = readFilePreviewArm(tool, digest, filePreview)
    if (view !== undefined) return { ...description, reason, filePreview: view, canApprove: view.canApprove }
  }
  const command = (digest.fields as { command?: unknown } | undefined)?.command
  if (kind === 'command' && ['Bash', 'PowerShell'].includes(tool) && digest.state === 'complete'
    && typeof command === 'string' && command.trim() && Buffer.byteLength(command) <= 8192 && !unsafe.test(command)) {
    return { ...description, reason, command, canApprove: true }
  }
  const query = (digest.fields as { query?: unknown } | undefined)?.query
  if (tool === 'WebSearch' && kind === 'network' && digest.state === 'complete' && typeof query === 'string'
    && query.trim() && Buffer.byteLength(query) <= 8192 && !unsafe.test(query)) {
    return { ...description, reason, target: query, canApprove: true }
  }
  return { ...description, reason, canApprove: false }
}

export type RuleScope = 'session' | 'workspace'

interface RuleOffer {
  id: string
  revision: number
  preview: string
  scopes: RuleScope[]
}

export function readRuleOffer(value: unknown): RuleOffer | undefined {
  if (!value || typeof value !== 'object') return
  const rec = value as Record<string, unknown>
  if (rec.v !== 1 || typeof rec.offer_id !== 'string' || !/^[a-f0-9-]{36}$/i.test(rec.offer_id)
    || typeof rec.revision !== 'number' || !Number.isSafeInteger(rec.revision) || rec.revision < 0
    || typeof rec.preview !== 'string' || rec.preview.length > 256 || !Array.isArray(rec.scopes)) return
  const scopes = rec.scopes.filter((scope): scope is RuleScope => scope === 'session' || scope === 'workspace')
  if (scopes.length) return { id: rec.offer_id, preview: rec.preview, revision: rec.revision, scopes: [...new Set(scopes)] }
}

export type RuleResult = { state: 'committed' } | { state: 'failed'; error: string }
export interface PendingRule {
  offer: RuleOffer
  choose(scope: RuleScope): Promise<RuleResult> | undefined
}
