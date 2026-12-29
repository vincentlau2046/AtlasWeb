import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readDeliveryTurns, readTurns, withTurnDiff } from '../src/execution/turnDiff'
import type { ExecutionTurnRunner } from '../src/execution/upstream'

for (const git of [true, false]) {
  test('turn diff preserves dirty baseline and all hunks, git=' + git, async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), 'turn-')))
    const root = join(dir, 'ws')
    const write = (name: string, data: string) => writeFile(join(root, name), data)
    const runGit = (...args: string[]) => execFileSync('git', args, { cwd: root })
    try {
      await mkdir(root)
      await write('remove.txt', 'gone\n')
      await write('dirty.ts', 'staged\n')
      await write('other.txt', 'previous')
      await write('.gitignore', 'ignored.txt\n')
      if (git) {
        runGit('init', '-q')
        runGit('add', '.')
      }
      const middle = 'unchanged\n'.repeat(30)
      await write('dirty.ts', 'prior\n' + middle + 'end\n')
      await write('other.txt', 'untouched')
      const runner = withTurnDiff(async () => {
        await write('dirty.ts', 'first\n' + middle + 'last\n')
        await write('新 文件.txt', 'added\n')
        await rm(join(root, 'remove.txt'))
        await write('password.txt', 'excluded')
        await write('.env.txt', 'excluded')
        await symlink(join(root, 'other.txt'), join(root, 'link.txt'))
        if (git) await write('ignored.txt', 'ignored')
        return 'completed'
      }, dir, () => root, 'first-instance')
      const deps = { bind: { workspaceId: 'w', sessionId: 's', turnId: 'turn-1' }, signal: new AbortController().signal } as Parameters<ExecutionTurnRunner>[0]
      expect(await runner(deps)).toBe('completed')
      const report = readTurns(dir, root, 's')[0]!
      expect(report.turnId).toBe('turn-1')
      expect(report.changes.map(change => change.kind).sort()).toEqual(['added', 'deleted', 'modified'])
      const patch = report.changes.find(change => change.kind === 'modified')!.patch!
      expect(patch.match(/^@@/gm)).toHaveLength(2)
      expect(patch).toContain('-prior')
      expect(patch).not.toContain('staged')
      expect(report.changes.find(change => change.kind === 'deleted')?.patch).toContain('-gone')
      expect(report.changes.find(change => change.kind === 'added')?.patch).toContain('+added')
      expect(readTurns(dir, dir, 's')).toEqual([])
      expect(readTurns(dir, root, 'other')).toEqual([])
      if (git) expect(runGit('show', ':dirty.ts').toString()).toBe('staged\n')
      const next = withTurnDiff(async () => {
        await write('other.txt', 'x'.repeat(1024 * 1024 + 1))
        return 'completed'
      }, dir, () => root, 'second-instance')
      await next(deps)
      const history = readTurns(dir, root, 's')
      expect(history).toHaveLength(2)
      expect(history.map(turn => turn.turnId)).toEqual(['turn-1', 'turn-1'])
      const delivery = readDeliveryTurns(dir, root, 's', 'second-instance')
      expect(delivery[0]).toMatchObject({ turnId: 'turn-1' })
      expect(delivery[1]).not.toHaveProperty('turnId')
      expect(delivery[0]).not.toHaveProperty('executionInstance')
      expect(history[0]?.changes).toEqual([])
      expect(history[0]?.limited).toBe(true)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
}

test('only explicit, bounded, workspace-relative lists become delivery expectations', async () => {
  const { requestedFiles } = await import('../src/execution/turnDiff')
  expect(requestedFiles('同意\n交付文件：penguin-dash/index.html、penguin-dash/README.md'))
    .toEqual(['penguin-dash/index.html', 'penguin-dash/README.md'])
  for (const bad of ['../outside.ts', 'token.txt', '/etc/file.md', 'a\\b.ts', '.env', 'a.md,../b.md']) {
    expect(requestedFiles('交付文件：' + bad)).toEqual([])
  }
  expect(requestedFiles('讨论 example.ts')).toEqual([])
})
