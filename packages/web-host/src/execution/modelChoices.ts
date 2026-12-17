import { execFile } from 'node:child_process'
import { checkCli } from './cliHealth'

const refPattern = /^[A-Za-z0-9][A-Za-z0-9_.:@+/-]{0,255}$/
const sources = ['builtin', 'user', 'project', 'local', 'environment', 'policy']
const credentials = ['unverified', 'missing', 'invalid', 'verified']
const reasons = ['model_not_configured', 'unknown_model', 'policy_denied', 'workspace_untrusted', 'configuration_invalid']

export function supportsModelContract(version?: string) {
  if (!version) return false
  const [major, minor, patch] = version.split('.').map(Number)
  return major > 0 || minor > 1 || (minor === 1 && patch >= 149)
}

function resolution(value: any) {
  if (value?.status === 'resolved' && typeof value.ref === 'string' && refPattern.test(value.ref) && sources.includes(value.source)) {
    return { status: 'resolved' as const, ref: value.ref, source: value.source as string }
  }
  if (value?.status === 'unavailable' && reasons.includes(value.reasonCode)) {
    return { status: 'unavailable' as const, reasonCode: value.reasonCode as string }
  }
  throw new Error('Invalid resolution')
}

function choices(value: any) {
  if (!Array.isArray(value) || value.length > 1000) throw new Error('Invalid choices')
  return value.map(item => {
    if (typeof item?.ref !== 'string' || !refPattern.test(item.ref) || typeof item.displayName !== 'string' ||
      !sources.includes(item.source) || !credentials.includes(item.credentialStatus) ||
      (item.reasonCode !== null && !reasons.includes(item.reasonCode))) throw new Error('Invalid choice')
    return { ref: item.ref as string, displayName: item.displayName.slice(0, 256) as string,
      credentialStatus: item.credentialStatus as string, selectable: item.reasonCode === null }
  })
}

export async function queryModels(command: string, cwd: string, ref?: string) {
  const health = await checkCli(command)
  if (health.state !== 'ready') return { state: 'failed' as const }
  if (!supportsModelContract(health.version)) return { state: 'legacy' as const }
  if (ref !== undefined && !refPattern.test(ref)) return { state: 'invalid' as const }
  return new Promise<{
    state: 'ready'; effectiveDefault: ReturnType<typeof resolution>; choices: ReturnType<typeof choices>; requested?: ReturnType<typeof resolution>
  } | { state: 'failed' }>(resolve => {
    const args = ['models', 'resolve', '--json', '--schema-version', '1', ...(ref ? ['--ref', ref] : [])]
    execFile(command, args, { cwd, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 }, (error, stdout) => {
      try {
        if (error) throw error
        const value = JSON.parse(stdout)
        if (value.schemaVersion !== 1 || Boolean(ref) !== Object.hasOwn(value, 'requested')) throw new Error('Invalid protocol')
        resolve({ state: 'ready', effectiveDefault: resolution(value.effectiveDefault), choices: choices(value.choices),
          ...(ref ? { requested: resolution(value.requested) } : {}) })
      } catch { resolve({ state: 'failed' }) }
    }).stdin?.end()
  })
}

export function observedModels(value: unknown): string[] {
  const meta = value as { schemaVersion?: unknown; observedRefs?: unknown } | null
  if (meta?.schemaVersion !== 1 || !Array.isArray(meta.observedRefs)) return []
  return [...new Set(meta.observedRefs.filter((ref): ref is string => typeof ref === 'string' && refPattern.test(ref)))].slice(0, 20)
}
