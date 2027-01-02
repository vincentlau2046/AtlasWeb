import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { readSidecarJson, writeSidecarJson } from '../sessionSidecar'

export type AskEngineReceipt = 'consumed' | 'eof' | 'channelError' | 'cancelled' | 'unconfirmed'

function cliQuery(cli: string, cwd: string, args: string[], maxBuffer = 16 * 1024) {
  return new Promise<Record<string, unknown> | undefined>(resolve => {
    execFile(cli, args,
      { cwd, timeout: 5000, killSignal: 'SIGKILL', maxBuffer }, (error, stdout) => {
        if (!error) {
          try { resolve(JSON.parse(stdout)); return } catch { /* Unrecognized CLI. */ }
        }
        resolve(undefined)
      }).stdin?.end()
  })
}

export async function queryTurnEvidenceCapabilities(cli: string, cwd: string) {
  const data = await cliQuery(cli, cwd, ['turns', 'capabilities', '--json'])
  if (data?.v !== 1) return
  return {
    diagnostic: data.ask_diagnostic === 1,
    end: data.ask_end === 1,
    consumed: data.ask_consumed === 1,
    record: data.turn_record === 1,
    ...(data.turn_activity_history === 1 && data.user_message_id === 1 && data.turn_record === 1 ? { activityHistory: true } : {}),
    ...(data.agent_approval_preview === 1 && data.turn_record === 1 ? { agentPreview: true } : {}),
    ...(data.direct_agent_control === 1 && data.turn_record === 1 ? { directAgents: true } : {}),
    ...(data.turn_text_delta === 1 && data.turn_record === 1 ? { textDelta: true } : {}),
    ...(data.tool_activity === 1 && data.turn_record === 1 ? { toolActivity: true } : {}),
    ...(data.turn_steer === 1 && data.turn_record === 1 ? { steer: true } : {}),
  }
}

export async function supportsHistoryNodeFork(cli: string, cwd: string): Promise<boolean> {
  const data = await cliQuery(cli, cwd, ['sessions', 'capabilities', '--json'])
  return data?.v === 1 && data.history_node_fork === 1
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function bindTurnEvidence(
  capabilities: Awaited<ReturnType<typeof queryTurnEvidenceCapabilities>>,
  workspaceId: string | undefined,
  sessionId: string | undefined,
  turnId: string = randomUUID(),
) {
  if (!workspaceId || !sessionId || !capabilities || !Object.values(capabilities).some(Boolean)) return
  if (!uuid.test(sessionId) || !uuid.test(turnId)) return
  const runId = randomUUID()
  const agentPreview = capabilities.agentPreview === true && capabilities.record
  const directAgents = capabilities.directAgents === true && capabilities.record
  const textDelta = capabilities.textDelta === true && capabilities.record
  const toolActivity = capabilities.toolActivity === true && capabilities.record
  const args = [
    '--web-turn-id', turnId, '--web-run-id', runId,
    ...(capabilities.diagnostic ? ['--ask-diagnostic-version', '1'] : []),
    ...(capabilities.end ? ['--ask-end-version', '1'] : []),
    ...(capabilities.consumed ? ['--ask-consumed-version', '1'] : []),
    ...(capabilities.record ? ['--turn-record-version', '1'] : []),
    ...(agentPreview ? ['--agent-approval-preview-version', '1'] : []),
    ...(directAgents ? ['--direct-agent-control-version', '1'] : []),
    ...(textDelta ? ['--turn-text-delta-version', '1'] : []),
    ...(toolActivity ? ['--tool-activity-version', '1'] : []),
    ...(capabilities.steer && capabilities.record ? ['--turn-steer-version', '1'] : []),
  ]
  let sequence = 0
  let textSequence = 0
  return {
    args,
    toolActivity,
    directAgents,
    agentPreview,
    textDelta,
    steer: capabilities.steer === true && capabilities.record,
    consumed: capabilities.consumed,
    reportsAskState: capabilities.end || capabilities.consumed,
    binding: capabilities.record ? { workspaceId, sessionId, turnId, runId } : undefined,
    readTextDelta(line: string): string | undefined {
      if (!textDelta || !line.includes('"turn_text_delta"')) return
      let event
      try { event = JSON.parse(line) } catch { return }
      if (event?.type !== 'system' || event.subtype !== 'turn_text_delta' || event.v !== 1 ||
          event.workspace_id !== workspaceId || event.session_id !== sessionId ||
          event.turn_id !== turnId || event.run_id !== runId || event.sequence !== textSequence + 1 ||
          typeof event.text !== 'string' || event.text.length === 0) return
      textSequence = event.sequence
      return event.text
    },
    readAsk(line: string, accept: (askId: string, state: AskEngineReceipt) => boolean): boolean {
      if (!line.includes('"ask_user_settled"')) return false
      let event
      try { event = JSON.parse(line) } catch { return false }
      if (event?.type !== 'system' || event.subtype !== 'ask_user_settled' || event.v !== 1 ||
          event.workspace_id !== workspaceId || event.session_id !== sessionId ||
          event.turn_id !== turnId || event.run_id !== runId || typeof event.ask_id !== 'string' ||
          !event.ask_id || !Number.isSafeInteger(event.sequence) || event.sequence <= sequence) return false
      let state: AskEngineReceipt
      if (capabilities.consumed && event.status === 'answered' && event.reason === 'answer_consumed') state = 'consumed'
      else if (capabilities.end && event.status === 'closed' && event.reason === 'stdin_eof') state = 'eof'
      else if (capabilities.end && event.status === 'failed' && event.reason === 'channel_error') state = 'channelError'
      else return false
      if (accept(event.ask_id, state)) sequence = event.sequence
      return true
    },
  }
}

type TurnBinding = { workspaceId: string; sessionId: string; turnId: string; runId: string }
type StoredBinding = TurnBinding & { kernelTurnId?: string; instance?: string }
type TurnEvidenceState = 'completed' | 'failed' | 'unknown'

function bindingFile(cwd: string, sessionId: string) {
  const key = createHash('sha256').update(JSON.stringify([realpathSync(cwd), sessionId])).digest('hex')
  return 'engine-turn-' + key + '.json'
}

export function saveTurnBinding(storage: string, cwd: string, binding: StoredBinding) {
  try {
    writeSidecarJson(storage, bindingFile(cwd, binding.sessionId), binding)
  } catch {
    console.warn('AtlasWeb could not save the engine turn binding')
  }
}

export async function readTurnEvidence(cli: string, cwd: string, storage: string, sessionId: string, instance?: string) {
  let binding: Partial<StoredBinding> | null
  try { binding = readSidecarJson(storage, bindingFile(cwd, sessionId)) as Partial<StoredBinding> | null } catch { return }
  if (!binding || binding.sessionId !== sessionId || !uuid.test(sessionId) ||
      typeof binding.workspaceId !== 'string' || typeof binding.turnId !== 'string' ||
      !uuid.test(binding.turnId) || typeof binding.runId !== 'string' || !uuid.test(binding.runId)) return
  const data = await cliQuery(cli, cwd, ['turns', 'get', '--session-id', sessionId, '--turn-id', binding.turnId,
    '--run-id', binding.runId, '--json', '--version-contract', '1'])
  let state: TurnEvidenceState = 'unknown'
  if (data?.v === 1 && data.terminal === true && data.workspace_id === binding.workspaceId &&
      data.session_id === sessionId && data.turn_id === binding.turnId && data.run_id === binding.runId &&
      (data.status === 'completed' || data.status === 'failed')) state = data.status
  const turnId = instance && binding.instance === instance ? binding.kernelTurnId : undefined
  return { state, turnId }
}


const archivedAgentStatus = new Set(['completed', 'failed', 'cancelled', 'unknown'])

export async function queryTurnAgentHistory(cli: string, cwd: string, workspaceId: string,
  sessionId: string, userMessageId: string) {
  if (!uuid.test(sessionId) || !uuid.test(userMessageId)) return
  const data = await cliQuery(cli, cwd, ['turns', 'activity', '--json', '--version-contract', '1',
    '--session-id', sessionId, '--user-message-id', userMessageId], 256 * 1024)
  if (data?.v !== 1 || data.workspace_id !== workspaceId || data.session_id !== sessionId ||
      data.user_message_id !== userMessageId) return
  if (data.status === 'unavailable') return { agents: [] }
  if (data.status !== 'available' || typeof data.turn_id !== 'string' || !uuid.test(data.turn_id) ||
      typeof data.run_id !== 'string' || !uuid.test(data.run_id) || !Array.isArray(data.agents)) return
  const ids = new Set<string>()
  const agents = data.agents.slice(0, 128).flatMap(agent => {
    if (!agent || typeof agent.agent_id !== 'string' || !agent.agent_id.startsWith('agent-') ||
        !uuid.test(agent.agent_id.slice(6)) || ids.has(agent.agent_id) ||
        typeof agent.name !== 'string' || !archivedAgentStatus.has(agent.status)) return []
    ids.add(agent.agent_id)
    return [{ id: agent.agent_id, name: agent.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 160), status: agent.status as string }]
  })
  return { agents }
}
