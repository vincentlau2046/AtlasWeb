import { createHash } from 'node:crypto'

type TurnScope = { workspaceId: string; sessionId: string; turnId: string }
type EngineScope = TurnScope & { runId: string }
type Request = TurnScope & { requestId: string; text: string }
type State = 'queued' | 'accepted' | 'applied' | 'rejected' | 'not_applied' | 'unknown'
type Receipt = { state: State; reason?: string }
type Entry = Receipt & { fingerprint: string }

const fingerprint = (text: string) => createHash('sha256').update(text).digest('hex')
export const maxSteeringTextBytes = 16 * 1024

export function createTurnSteering() {
  const idFor = (bind: TurnScope) => JSON.stringify([bind.workspaceId, bind.sessionId, bind.turnId])
  const active = new Map<string, (request: Request) => Receipt>()
  const receipts = new Map<string, Map<string, Entry>>()

  function read(scope: TurnScope, requestId?: string) {
    const id = idFor(scope)
    const entry = requestId ? receipts.get(id)?.get(requestId) : undefined
    return { ready: active.has(id), ...(entry && { state: entry.state, reason: entry.reason }) }
  }

  function send(request: Request): Receipt {
    const id = idFor(request)
    const found = receipts.get(id)?.get(request.requestId)
    if (found) return found.fingerprint === fingerprint(request.text) ? { state: found.state, reason: found.reason }
      : { state: 'rejected', reason: 'id_conflict' }
    return active.get(id)?.(request) ?? { state: 'rejected', reason: 'turn_settled' }
  }

  function connect(scope: TurnScope, engine: EngineScope, write: (line: string, onFailure: () => void) => void) {
    const id = idFor(scope)
    const entries = new Map<string, Entry>()
    let closed = false
    function dispatch(request: Request): Receipt {
      if (entries.size >= 128) return { state: 'rejected', reason: 'queue_full' }
      const entry: Entry = { state: 'queued', fingerprint: fingerprint(request.text) }
      entries.set(request.requestId, entry)
      const line = JSON.stringify({
        type: 'turn_steer', v: 1, workspace_id: engine.workspaceId, session_id: engine.sessionId,
        turn_id: engine.turnId, run_id: engine.runId, steer_id: request.requestId, text: request.text,
      })
      const onFailure = () => {
        if (entry.state === 'queued' || entry.state === 'accepted') entry.state = 'unknown'
      }
      try { write(line + '\n', onFailure) } catch { onFailure() }
      return { state: entry.state }
    }

    return {
      handleLine(line: string) {
        if (!line.includes('"turn_steer_')) return false
        let frame
        try { frame = JSON.parse(line) } catch { return false }
        if (closed || frame?.type !== 'system' || frame.v !== 1 ||
            frame.workspace_id !== engine.workspaceId || frame.session_id !== engine.sessionId ||
            frame.turn_id !== engine.turnId || frame.run_id !== engine.runId) return false
        if (frame.subtype === 'turn_steer_ready') {
          active.set(id, dispatch)
          receipts.set(id, entries)
          if (receipts.size > 128) {
            const old = [...receipts.keys()].find(key => !active.has(key))
            if (old) receipts.delete(old)
          }
          return true
        }
        if (frame.subtype !== 'turn_steer_receipt') return false
        const entry = entries.get(frame.steer_id)
        if (!entry || (entry.state !== 'queued' && entry.state !== 'accepted' && entry.state !== 'unknown')) return true
        if (frame.status === 'accepted' || frame.status === 'applied' ||
            frame.status === 'rejected' || frame.status === 'not_applied') {
          entry.state = frame.status
          entry.reason = typeof frame.reason === 'string' && /^[a-z_]{1,48}$/.test(frame.reason) ? frame.reason : undefined
        }
        return true
      },
      close() {
        closed = true
        if (active.get(id) === dispatch) active.delete(id)
        for (const entry of entries.values()) {
          if (entry.state === 'queued' || entry.state === 'accepted') entry.state = 'unknown'
        }
      },
    }
  }

  return { connect, read, send }
}
