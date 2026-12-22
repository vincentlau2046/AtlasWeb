import { execFile } from 'node:child_process'
import { checkCli } from './cliHealth'

export const taskSessionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function supportsTaskAndApprovalWire(version?: string) {
  const parts = version?.match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!parts) return false
  const [, major, minor, patch] = parts.map(Number)
  return major! > 0 || minor! > 1 || (minor === 1 && patch! >= 155)
}

/** W-0140 卡 1：AC-06 答案通道版本门（--ask-channel flag 自 0.1.162 起——
 *  cliHealth supportsModelContract 同族形；旧引擎零 flag 零炸降级兼容）。 */
export function supportsAskChannel(version?: string) {
  const parts = version?.match(/^(\d+)\.(\d+)\.(\d+)$/)
  if (!parts) return false
  const [, major, minor, patch] = parts.map(Number)
  return major! > 0 || minor! > 1 || (minor === 1 && patch! >= 162)
}

export async function readTaskSnapshot(cli: string, cwd: string, sessionId: string) {
  if (!taskSessionId.test(sessionId)) return { state: 'unavailable' } as const
  const health = await checkCli(cli)
  if (health.state !== 'ready' || !supportsTaskAndApprovalWire(health.version)) {
    return { state: 'unsupported' } as const
  }
  return new Promise<{ state: 'ready'; snapshot: unknown } | { state: 'unavailable' }>(resolve => {
    execFile(cli, ['tasks', 'snapshot', '--session-id', sessionId, '--json', '--schema-version', '1'],
      { cwd, env: { ...process.env }, maxBuffer: 1024 * 1024 + 1024, timeout: 5000, killSignal: 'SIGKILL' }, (error, output) => {
        if (!error) {
          try {
            const snapshot = JSON.parse(output)
            if (snapshot.schemaVersion === 1 && !Object.hasOwn(snapshot, 'error')
              && snapshot.sessionId === sessionId && snapshot.mode === 'private' && Array.isArray(snapshot.tasks)) {
              const { schemaVersion, sessionId, revision, mode, tasks } = snapshot
              resolve({ state: 'ready', snapshot: {
                schemaVersion, sessionId, revision, mode,
                tasks: tasks.map(({ id, subject, status, owner, blockedBy }: Record<string, unknown>) =>
                  ({ id, subject, status, owner, blockedBy })),
              } })
              return
            }
          } catch { /* Invalid wire response. */ }
        }
        resolve({ state: 'unavailable' })
      }).stdin?.end()
  })
}
