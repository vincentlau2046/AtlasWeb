import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { createToolActivityStore } from '../src/execution/toolActivity'
import { bindTurnEvidence } from '../src/execution/webTurnEvidence'

test('only opts in to public tool activity with versioned turn records', () => {
  const caps = { diagnostic: false, end: false, consumed: false, record: true, toolActivity: true }
  const session = randomUUID()
  expect(bindTurnEvidence(caps, 'workspace', session)?.args).toContain('--tool-activity-version')
  expect(bindTurnEvidence({ ...caps, record: false }, 'workspace', session)?.args).not.toContain('--tool-activity-version')
  expect(bindTurnEvidence({ ...caps, toolActivity: false }, 'workspace', session)?.args).not.toContain('--tool-activity-version')
})

test('requires exact engine binding and valid transitions for public tool and child activity', () => {
  const store = createToolActivityStore()
  const scope = { workspaceId: 'web-project', sessionId: randomUUID(), turnId: 'turn-web' }
  const binding = { workspaceId: 'engine-project', sessionId: scope.sessionId, turnId: randomUUID(), runId: randomUUID() }
  const stream = store.connect(scope, binding)
  const read = randomUUID()
  const write = randomUUID()
  const search = randomUUID()
  const agentId = 'agent-' + randomUUID()
  let sequence = 0
  function frame(id: string, status: string, extra = {}) {
    stream.read(JSON.stringify({ type: 'system', subtype: 'tool_activity', v: 1,
      workspace_id: binding.workspaceId, session_id: binding.sessionId, turn_id: binding.turnId, run_id: binding.runId,
      sequence: ++sequence, actor: 'main', category: 'read', activity_id: id, status, ...extra }))
  }
  frame(read, 'started', { path: 'brief.md' })
  frame(read, 'requested', { path: 'brief.md', reasoning: 'INTERNAL-CANARY' })
  expect(store.read(scope.workspaceId, scope.sessionId)?.tools).toEqual([{ id: read, category: 'read', status: 'requested' }])
  frame(read, 'started', { path: 'notes/brief.md', run_id: randomUUID() })
  frame(read, 'started', { path: 'notes/brief.md' })
  frame(read, 'succeeded')
  frame(read, 'failed')
  frame(write, 'requested', { category: 'write' })
  frame(write, 'started', { category: 'write', path: 'notes/secret.md' })
  frame(write, 'failed', { category: 'write' })
  const child = { actor: 'direct_agent', agent_id: agentId, category: 'search' }
  frame(search, 'requested', child)
  frame(search, 'started', { ...child, path: '../outside' })
  frame(search, 'failed', { ...child, agent_id: 'agent-' + randomUUID() })
  frame(search, 'failed', { ...child, sequence: 1 })
  stream.close()
  frame(search, 'failed', child)
  expect(store.read(scope.workspaceId, scope.sessionId)).toEqual({ turnId: scope.turnId, tools: [
    { id: read, category: 'read', status: 'succeeded', path: 'notes/brief.md', file: true },
    { id: write, category: 'write', status: 'failed' },
    { id: search, category: 'search', status: 'unknown', agentId },
  ] })
  expect(store.read('another-workspace', scope.sessionId)).toBeUndefined()
  expect(store.read(scope.workspaceId, binding.turnId)).toBeUndefined()
  store.clear(scope)
  expect(store.read(scope.workspaceId, scope.sessionId)).toBeUndefined()
})

test('scoped direct agents show distinct terminal and unconfirmed states', () => {
  const store = createToolActivityStore()
  const scope = { workspaceId: 'local', sessionId: randomUUID(), turnId: randomUUID() }
  const binding = { ...scope, runId: randomUUID() }
  const activity = store.connect(scope, binding, true)
  const agents = Array.from({ length: 4 }, () => 'agent-' + randomUUID())
  function event(index: number, status: string, sequence: number, runId = binding.runId) {
    activity.read(JSON.stringify({
      type: 'system', subtype: 'direct_agent_event', v: 1,
      workspace_id: binding.workspaceId, session_id: binding.sessionId,
      turn_id: binding.turnId, run_id: runId, parent_agent_id: null,
      agent_id: agents[index], name: 'Agent ' + index, status, sequence,
    }))
  }
  agents.forEach((_, index) => event(index, 'running', index + 1))
  event(0, 'completed', 5)
  event(1, 'failed', 6)
  event(2, 'cancelled', 7)
  event(3, 'completed', 8, randomUUID())
  event(0, 'running', 9)
  activity.close()
  expect(store.read(scope.workspaceId, scope.sessionId)?.agents?.map(agent => agent.status))
    .toEqual(['completed', 'failed', 'cancelled', 'unknown'])
})

test('direct stop writes once for the active scoped request and waits for the engine terminal event', () => {
  const store = createToolActivityStore()
  const scope = { workspaceId: 'local', sessionId: randomUUID(), turnId: randomUUID() }
  const runId = randomUUID()
  const writes: string[] = []
  const activity = store.connect(scope, { ...scope, runId }, true, line => { writes.push(line) })
  const frame = { type: 'system', v: 1, workspace_id: scope.workspaceId, session_id: scope.sessionId,
    turn_id: scope.turnId, run_id: runId }
  const agentId = 'agent-' + randomUUID()
  const requestId = randomUUID()
  const read = (fields: object) => activity.read(JSON.stringify({ ...frame, ...fields }))
  const event = { subtype: 'direct_agent_event', parent_agent_id: null, name: 'Scoped agent', agent_id: agentId }
  read({ subtype: 'direct_agents_ready', scope: 'direct_background' })
  read({ ...event, status: 'running', sequence: 1 })
  expect(store.stop({ ...scope, turnId: randomUUID() }, { agentId, requestId })).toBe('turn_settled')
  expect(store.stop(scope, { agentId, requestId })).toBe('submitted')
  expect(store.stop(scope, { agentId, requestId })).toBe('submitted')
  expect(store.stop(scope, { agentId, requestId: randomUUID() })).toBe('in_flight')
  expect(writes).toHaveLength(1)
  expect(JSON.parse(writes[0])).toMatchObject({ run_id: runId, request_id: requestId, agent_id: agentId })
  read({ subtype: 'direct_agent_receipt', action: 'stop', request_id: requestId, agent_id: agentId, status: 'accepted' })
  expect(store.read(scope.workspaceId, scope.sessionId)?.agents?.[0]).toMatchObject({ status: 'running', canStop: false })
  read({ ...event, status: 'cancelled', sequence: 2 })
  expect(store.read(scope.workspaceId, scope.sessionId)?.agents?.[0]).toMatchObject({ status: 'cancelled', canStop: false })
})
