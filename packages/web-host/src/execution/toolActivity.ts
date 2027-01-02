import { observeDirectAgentActivity, type AgentControlWriter } from './directAgentActivity'
import { deliveryPath } from './turnDiff'

type Scope = { workspaceId: string; sessionId: string; turnId: string }
type Binding = Scope & { runId: string }
const categories = ['read', 'search', 'list', 'write', 'edit', 'shell', 'agent'] as const
type Category = typeof categories[number]
type Status = 'requested' | 'started' | 'succeeded' | 'failed' | 'not_started' | 'deferred' | 'unknown'
type ToolActivity = { id: string; category: Category; status: Status; agentId?: string; path?: string; file?: true }
const transitions: Partial<Record<Status, readonly Status[]>> = {
  requested: ['started', 'not_started', 'deferred'], started: ['succeeded', 'failed'],
}
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const directAgentId = (id: string) => id.startsWith('agent-') && uuid.test(id.slice(6))

function publicPath(value: unknown, category: Category) {
  if (category === 'shell' || category === 'agent' || typeof value !== 'string' || value.length > 160) return
  const safeSegments = value.split('/').every(part => /^[a-z0-9][a-z0-9_.-]{0,63}$/i.test(part))
  if (!safeSegments || /secret|credential|password|passwd|passphrase|token|api[-_.]?key|access[-_.]?key|private[-_.]?key|auth|cookie|session|keychain|\.(env|pem|key|pfx|p12)(\.|$)/i.test(value)) return
  return value
}

export function createToolActivityStore() {
  const scopeKey = ({ workspaceId, sessionId }: Omit<Scope, 'turnId'>) => JSON.stringify([workspaceId, sessionId])
  const observed = new Map<string, { turnId: string; tools: Map<string, ToolActivity>; agents?: ReturnType<typeof observeDirectAgentActivity> }>()
  return {
    clear(scope: Scope) {
      observed.delete(scopeKey(scope))
    },
    read(workspaceId: string, sessionId: string) {
      const activity = observed.get(scopeKey({ workspaceId, sessionId }))
      if (activity) return { turnId: activity.turnId, tools: [...activity.tools.values()], ...(activity.agents && { agents: activity.agents.snapshot() }) }
    },
    stop(scope: Scope, request: { agentId: string; requestId: string }) {
      const activity = observed.get(scopeKey(scope))
      return activity?.turnId === scope.turnId ? activity.agents?.stop(request) ?? 'turn_settled' : 'turn_settled'
    },
    connect(scope: Scope, binding: Binding, observeAgents = false, write?: AgentControlWriter) {
      const key = scopeKey(scope)
      const agents = observeAgents ? observeDirectAgentActivity(binding, write) : undefined
      const turn = { turnId: scope.turnId, tools: new Map<string, ToolActivity>(), agents }
      observed.set(key, turn)
      if (observed.size > 128) observed.delete(observed.keys().next().value!)
      let closed = false
      let sequence = 0
      return {
        read(line: string) {
          agents?.read(line)
          if (closed || !line.includes('"tool_activity"')) return
          let row
          try { row = JSON.parse(line) } catch { return }
          if (row?.type !== 'system' || row.subtype !== 'tool_activity' || row.v !== 1 ||
              row.workspace_id !== binding.workspaceId || row.session_id !== binding.sessionId ||
              row.turn_id !== binding.turnId || row.run_id !== binding.runId ||
              typeof row.activity_id !== 'string' || !uuid.test(row.activity_id) ||
              !Number.isSafeInteger(row.sequence) || row.sequence <= sequence ||
              !categories.includes(row.category)) return

          let agentId: string | undefined
          if (row.actor === 'direct_agent' && typeof row.agent_id === 'string' && directAgentId(row.agent_id)) agentId = row.agent_id
          else if (row.actor !== 'main' || row.agent_id !== undefined) return
          const previous = turn.tools.get(row.activity_id)
          if (!previous) {
            if (row.status !== 'requested' || turn.tools.size >= 256) return
          } else if (previous.category !== row.category || previous.agentId !== agentId ||
              !transitions[previous.status]?.includes(row.status)) return

          const path = row.status === 'started' ? publicPath(row.path, row.category) : previous?.path
          const file = path && ['read', 'edit', 'write'].includes(row.category) && deliveryPath(path)
          turn.tools.set(row.activity_id, { id: row.activity_id, category: row.category, status: row.status,
            ...(agentId && { agentId }), ...(path && { path }), ...(file && { file: true }) })
          sequence = row.sequence
        },
        close() {
          agents?.close()
          closed = true
          for (const [id, row] of turn.tools) {
            if (row.status === 'requested' || row.status === 'started') turn.tools.set(id, { ...row, status: 'unknown' })
          }
        },
      }
    },
  }
}
