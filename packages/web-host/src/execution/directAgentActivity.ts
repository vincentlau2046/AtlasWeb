type Binding = { workspaceId: string; sessionId: string; turnId: string; runId: string }
type Status = 'running' | 'stopping' | 'completed' | 'failed' | 'cancelled' | 'unknown'
type Agent = { id: string; name: string; status: Status }

const agentId = /^agent-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const active = (status: Status) => status === 'running' || status === 'stopping'
const statuses = new Set(['running', 'stopping', 'completed', 'failed', 'cancelled'])

export function observeDirectAgentActivity(binding: Binding) {
  const agents = new Map<string, Agent>()
  let closed = false
  let sequence = 0
  return {
    snapshot: () => [...agents.values()],
    read(line: string) {
      if (closed || !line.includes('"direct_agent_event"')) return
      let frame
      try { frame = JSON.parse(line) } catch { return }
      if (frame?.type !== 'system' || frame.subtype !== 'direct_agent_event' || frame.v !== 1 ||
          frame.workspace_id !== binding.workspaceId || frame.session_id !== binding.sessionId ||
          frame.turn_id !== binding.turnId || frame.run_id !== binding.runId ||
          frame.parent_agent_id !== null || typeof frame.agent_id !== 'string' || !agentId.test(frame.agent_id) ||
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
