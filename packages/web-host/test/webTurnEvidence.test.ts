import { expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readTurnEvidence, saveTurnBinding } from '../src/execution/webTurnEvidence'

test('reads terminal evidence across host instances only from the bound workspace and run', async () => {
  const storage = await mkdtemp(join(tmpdir(), 'atlasweb-turn-evidence-'))
  try {
    const cwd = join(storage, 'workspace')
    const other = join(storage, 'other')
    await mkdir(cwd)
    await mkdir(other)
    const cli = join(storage, 'atlas')
    const binding = { workspaceId: 'engine-workspace', sessionId: randomUUID(), turnId: randomUUID(), runId: randomUUID() }
    const args = ['turns', 'get', '--session-id', binding.sessionId, '--turn-id', binding.turnId,
      '--run-id', binding.runId, '--json', '--version-contract', '1']
    const wire = { v: 1, workspace_id: binding.workspaceId, session_id: binding.sessionId,
      turn_id: binding.turnId, run_id: binding.runId, status: 'completed', terminal: true }
    const emit = (event: typeof wire) => writeFile(cli, [
      '#!' + process.execPath,
      `if (JSON.stringify(process.argv.slice(2)) !== ${JSON.stringify(JSON.stringify(args))}) process.exit(2)`,
      `console.log(${JSON.stringify(JSON.stringify(event))})`,
    ].join('\n'), { mode: 0o700 })
    saveTurnBinding(storage, cwd, { ...binding, instance: 'old-host', kernelTurnId: 'turn-1' })
    await emit(wire)
    expect(await readTurnEvidence(cli, cwd, storage, binding.sessionId, 'old-host')).toEqual({ state: 'completed', turnId: 'turn-1' })
    expect(await readTurnEvidence(cli, cwd, storage, binding.sessionId, 'new-host')).toEqual({ state: 'completed', turnId: undefined })
    expect(await readTurnEvidence(cli, other, storage, binding.sessionId)).toBeUndefined()
    await emit({ ...wire, run_id: randomUUID() })
    expect((await readTurnEvidence(cli, cwd, storage, binding.sessionId))?.state).toBe('unknown')
    await emit({ ...wire, status: 'failed' })
    expect((await readTurnEvidence(cli, cwd, storage, binding.sessionId))?.state).toBe('failed')
  } finally {
    await rm(storage, { recursive: true, force: true })
  }
})
