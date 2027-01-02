type Binding = { workspaceId: string; sessionId: string; turnId: string; runId: string }
type Status = 'running' | 'stopping' | 'completed' | 'failed' | 'cancelled' | 'unknown'
type Agent = { id: string; name: string; status: Status }

export const directAgentId = /^agent-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const active = (status: Status) => status === 'running' || status === 'stopping'
const statuses = new Set(['running', 'stopping', 'completed', 'failed', 'cancelled'])

type StopRequest = { agentId: string; requestId: string }
export type AgentControlWriter = (line: string, failed: () => void) => void

export function observeDirectAgentActivity(binding: Binding, write?: AgentControlWriter) {
  const agents = new Map<string, Agent>()
  const stops = new Map<string, StopRequest & { state: string }>()
  const pending = (id: string) => [...stops.values()].some(row =>
    row.agentId === id && ['submitted', 'accepted', 'already_stopping'].includes(row.state))
  let ready = false
  let closed = false
  let sequence = 0
  return {
    snapshot: () => [...agents.values()].map(agent => ({
      ...agent, canStop: Boolean(write && ready && !closed && agent.status === 'running' && !pending(agent.id)),
    })),
    stop(request: StopRequest) {
      const previous = stops.get(request.requestId)
      if (previous) return previous.agentId === request.agentId ? previous.state : 'id_conflict'
      if (closed || !ready || !write) return 'turn_settled'
      if (agents.get(request.agentId)?.status !== 'running') return 'not_running'
      if (pending(request.agentId)) return 'in_flight'
      if (stops.size >= 128) return 'request_limit'
      const receipt = { ...request, state: 'submitted' }
      stops.set(request.requestId, receipt)
      const line = JSON.stringify({
        type: 'direct_agent_control', v: 1, action: 'stop',
        workspace_id: binding.workspaceId, session_id: binding.sessionId, turn_id: binding.turnId, run_id: binding.runId,
        request_id: request.requestId, agent_id: request.agentId,
      })
      const failed = () => { if (receipt.state === 'submitted') receipt.state = 'unknown' }
      try { write(line + '\n', failed) } catch { failed() }
      return receipt.state
    },
    read(line: string) {
      if (closed || !line.includes('"direct_agent')) return
      let frame
      try { frame = JSON.parse(line) } catch { return }
      if (frame?.type !== 'system' || frame.v !== 1 || frame.workspace_id !== binding.workspaceId ||
          frame.session_id !== binding.sessionId || frame.turn_id !== binding.turnId || frame.run_id !== binding.runId) return
      if (frame.subtype === 'direct_agents_ready' && frame.scope === 'direct_background') {
        ready = true
        return
      }
      if (frame.subtype === 'direct_agent_receipt' && frame.action === 'stop') {
        const receipt = stops.get(frame.request_id)
        if (receipt && frame.agent_id === receipt.agentId && typeof frame.status === 'string' &&
            /^(accepted|already_stopping|already_settled|not_found|request_limit|id_conflict|invalid_request|out_of_scope)$/.test(frame.status)) {
          receipt.state = frame.status
        }
        return
      }
      if (frame.subtype !== 'direct_agent_event' || frame.parent_agent_id !== null ||
          typeof frame.agent_id !== 'string' || !directAgentId.test(frame.agent_id) ||
          typeof frame.name !== 'string' || !statuses.has(frame.status) ||
          !Number.isSafeInteger(frame.sequence) || frame.sequence <= sequence) return
      const prior = agents.get(frame.agent_id)
      if (prior ? !active(prior.status) : agents.size >= 64) return
      agents.set(frame.agent_id, { id: frame.agent_id, name: frame.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 160), status: frame.status })
      sequence = frame.sequence
    },
    close() {
      closed = true
      for (const [id, agent] of agents) {
        if (active(agent.status)) agents.set(id, { ...agent, status: 'unknown' })
      }
    },
  }
}
