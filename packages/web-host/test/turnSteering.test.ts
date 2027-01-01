import { expect, test } from 'bun:test'
import { createTurnSteering } from '../src/execution/turnSteering'

const bind = { workspaceId: 'project', sessionId: 'thread', turnId: 'turn-1' }
const engine = { workspaceId: 'workspace-hash', sessionId: 'thread', turnId: 'engine-turn', runId: 'engine-run' }
const frame = { type: 'system', v: 1, workspace_id: engine.workspaceId, session_id: engine.sessionId,
  turn_id: engine.turnId, run_id: engine.runId }
const request = { ...bind, requestId: 'request-1', text: '请核对配置' }

test('steer only writes to the matching ready run, once per request id', () => {
  const bridge = createTurnSteering()
  const writes: string[] = []
  const run = bridge.connect(bind, engine, line => writes.push(line))
  expect(bridge.read(bind).ready).toBe(false)
  expect(bridge.send(request)).toEqual({ state: 'rejected', reason: 'turn_settled' })
  expect(run.handleLine(JSON.stringify({ ...frame, subtype: 'turn_steer_ready', workspace_id: 'other' }))).toBe(false)
  expect(bridge.read(bind).ready).toBe(false)
  expect(run.handleLine(JSON.stringify({ ...frame, subtype: 'turn_steer_ready' }))).toBe(true)
  expect(bridge.send({ ...request, turnId: 'other' }).state).toBe('rejected')
  expect(bridge.send(request).state).toBe('queued')
  expect(bridge.send(request).state).toBe('queued')
  expect(bridge.send({ ...request, text: '不同文本' }).reason).toBe('id_conflict')
  expect(writes.map(line => JSON.parse(line))).toEqual([{
    type: 'turn_steer', v: 1, workspace_id: engine.workspaceId, session_id: engine.sessionId,
    turn_id: engine.turnId, run_id: engine.runId, steer_id: request.requestId, text: request.text,
  }])
  const receipt = { ...frame, subtype: 'turn_steer_receipt', steer_id: request.requestId }
  run.handleLine(JSON.stringify({ ...receipt, run_id: 'other-run', status: 'applied' }))
  expect(bridge.read(bind, request.requestId).state).toBe('queued')
  run.handleLine(JSON.stringify({ ...receipt, status: 'accepted' }))
  expect(bridge.read(bind, request.requestId).state).toBe('accepted')
  run.handleLine(JSON.stringify({ ...receipt, status: 'applied' }))
  run.close()
  expect(bridge.read(bind, request.requestId)).toMatchObject({ ready: false, state: 'applied' })
  expect(bridge.send({ ...request, requestId: 'request-2' }).state).toBe('rejected')
})

test('an exiting process cannot supply a fabricated receipt', () => {
  const bridge = createTurnSteering()
  const run = bridge.connect(bind, engine, () => {})
  run.handleLine(JSON.stringify({ ...frame, subtype: 'turn_steer_ready' }))
  expect(bridge.send(request).state).toBe('queued')
  run.close()
  expect(bridge.read(bind, request.requestId)).toMatchObject({ ready: false, state: 'unknown' })
})
