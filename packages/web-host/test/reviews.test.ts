import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createReviewStore, readReviewFile, readReviewReceipt, sha256 } from '../src/execution/reviews'
import { readTurns, withTurnDiff } from '../src/execution/turnDiff'
import type { ExecutionTurnRunner } from '../src/execution/upstream'

test('reviews bind two notes to one snapshot and require explicit reselection after a revision', async () => {
  const storage = await realpath(await mkdtemp(join(tmpdir(), 'web-line-review-')))
  const root = join(storage, 'work')
  const file = join(root, 'sample.txt')
  const session = 'session-id'
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root })
  try {
    await mkdir(root)
    git('init', '-q')
    await writeFile(file, 'Before\nOther\n')
    git('add', '.')
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'base')
    const runner = withTurnDiff(async () => {
      await writeFile(file, 'First draft\nSecond draft\n')
      return 'completed'
    }, storage, () => root, 'host1')
    await runner({ bind: { workspaceId: 'main', sessionId: session, turnId: 'turn-1' },
      text: '', signal: new AbortController().signal } as Parameters<ExecutionTurnRunner>[0])
    const snapshotId = readTurns(storage, root, session)[0]!.snapshotId
    const store = createReviewStore(storage, 'host1')
    const selection = { path: 'sample.txt', snapshotId, side: 'current' }
    const one = await store.save(root, session, { ...selection, first: 1, last: 1, note: 'First fix' })
    const two = await store.save(root, session, { ...selection, first: 2, last: 2, note: 'Second fix' })
    expect(one.baseOid).toBe(git('rev-parse', 'HEAD').toString().trim())
    expect(one.excerpt).toBe('First draft')
    expect(one.excerptDigest).toBe(sha256('First draft'))
    expect(two.excerpt).toBe('Second draft')
    expect(store.list(root, 'unrelated')).toEqual([])
    const submission = await Promise.allSettled([store.reserve(root, session, one.id), store.reserve(root, session, one.id)])
    expect(submission.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(store.list(root, session).map(entry => entry.status)).toEqual(['submitted', 'ready'])

    await writeFile(file, 'First revised\nSecond draft\n')
    const after = sha256('First revised\nSecond draft\n')
    store.finish(root, session, one, 'changed', 'turn-2', after)
    await expect(store.reserve(root, session, two.id)).rejects.toThrow('staleReview')
    const source = await store.source(root, session, two.id)
    expect(source.lines).toEqual(['First revised', 'Second draft'])
    const renewed = await store.save(root, session, { ...selection, replaceId: two.id, version: source.version,
      baseOid: source.baseOid, first: 2, last: 2, note: two.note })
    expect(renewed.id).toBe(two.id)
    expect(renewed.expected).toBe(after)
    expect(renewed.snapshotId).not.toBe(two.snapshotId)
    expect(store.list(root, session).map(entry => [entry.status, entry.turnId])).toEqual([['changed', 'turn-2'], ['ready', undefined]])

    await store.reserve(root, session, two.id)
    expect(createReviewStore(storage, 'host2').list(root, session).find(entry => entry.id === two.id)?.status).toBe('unverified')
    const event = { type: 'system', subtype: 'review_receipt', v: 1, review_id: one.id, session_id: session,
      path: one.path, status: 'changed', before_sha256: one.expected, after_sha256: after }
    expect(readReviewReceipt(JSON.stringify(event), one, session)).toEqual({ status: 'changed', after })
    for (const altered of [{ review_id: two.id }, { session_id: 'other' }, { path: 'other.txt' },
      { before_sha256: after }, { after_sha256: one.expected }, { type: 'assistant' }]) {
      expect(readReviewReceipt(JSON.stringify({ ...event, ...altered }), one, session)).toBeUndefined()
    }
    await symlink(file, join(root, 'linked.txt'))
    expect(await readReviewFile(root, 'linked.txt')).toBeUndefined()
    expect(await readReviewFile(root, '../sample.txt')).toBeUndefined()
  } finally {
    await rm(storage, { recursive: true, force: true })
  }
})
