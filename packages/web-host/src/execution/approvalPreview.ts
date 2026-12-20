export interface ApprovalPreview {
  command?: string
  purpose?: string
  canApprove: boolean
}

export function readApprovalPreview(tool: string, kind: unknown, digest: Record<string, unknown>, purpose: unknown): ApprovalPreview {
  const unsafe = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\u00ad]/
  const description = typeof purpose === 'string' && Buffer.byteLength(purpose) <= 256
    && !unsafe.test(purpose) && !/[\n\t]/.test(purpose) ? { purpose } : {}
  const command = (digest.fields as { command?: unknown } | undefined)?.command
  if (kind === 'command' && ['Bash', 'PowerShell'].includes(tool) && digest.state === 'complete'
    && typeof command === 'string' && command.trim() && Buffer.byteLength(command) <= 8192 && !unsafe.test(command)) {
    return { ...description, command, canApprove: true }
  }
  return { ...description, canApprove: false }
}
