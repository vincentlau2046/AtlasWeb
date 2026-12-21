export type ApprovalReason = 'ordinary_ask' | 'explicit_ask' | 'safety_check' | 'unknown'

export interface ApprovalPreview {
  command?: string
  target?: string
  offer?: { preview: string; scopes: RuleScope[] }
  purpose?: string
  /** W4-S1：B 卡触发原因四值（engine 0.1.157 wire；缺席 = 未报告面）。 */
  reason?: ApprovalReason
  canApprove: boolean
}

export function readApprovalPreview(tool: string, kind: unknown, digest: Record<string, unknown>, purpose: unknown, reason?: ApprovalReason): ApprovalPreview {
  const unsafe = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\u00ad]/
  const description = typeof purpose === 'string' && Buffer.byteLength(purpose) <= 256
    && !unsafe.test(purpose) && !/[\n\t]/.test(purpose) ? { purpose } : {}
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
