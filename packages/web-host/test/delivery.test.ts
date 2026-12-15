import { expect, test } from 'bun:test'
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readDelivery } from '../src/execution/delivery'

test('delivery pairs successful edits and actual test exit codes within the session workspace', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'delivery-'))
  const foreign = await mkdtemp(join(tmpdir(), 'delivery-'))
  try {
    await writeFile(join(workspace, 'add.cjs'), 'a+b')
    await writeFile(join(foreign, 'other.cjs'), 'data')
    await symlink(join(foreign, 'other.cjs'), join(workspace, 'link.cjs'))
    const pair = (id: string, name: string, input: object, content: string, extra = {}) => [
      { type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] }, ...extra },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] }, ...extra },
    ]
    const edit = (path: string, success = true, extra = {}) =>
      pair(path, 'Edit', { file_path: path, old_string: 'a-b', new_string: 'a+b' },
        success ? `The file ${path} has been updated successfully.` : 'Edit denied', extra)
    const bash = (id: string, command: string, content: string, extra = {}) => pair(id, 'Bash', { command }, content, extra)
    const rows = [
      ...bash('red', 'node --test add.test.cjs', '[exit code: 1]\nraw failure'),
      ...edit('add.cjs', false),
      ...edit('add.cjs'),
      ...edit('link.cjs'),
      ...edit('add.cjs', true, { isSidechain: true }),
      ...bash('green', 'node --test add.test.cjs', '[exit code: 0]\nraw output'),
      ...bash('foreign', 'npm test', '[exit code: 3]', { cwd: foreign }),
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'unresolved', name: 'Read', input: { file_path: 'secret.txt' } }] } },
      ...bash('compound', 'npm test; echo ignored', '[exit code: 0]'),
    ]
    const transcript = rows.map(row => JSON.stringify({ cwd: workspace, sessionId: 'sample', ...row })).join('\n')
    await writeFile(join(workspace, 'sample.jsonl'), transcript + '\n{"partial":')
    expect(await readDelivery(workspace, workspace, 'sample')).toEqual({
      edits: [{ path: 'add.cjs', before: 'a-b', after: 'a+b', truncated: false }],
      checks: [{ command: 'node --test add.test.cjs', exitCode: 1 }, { command: 'node --test add.test.cjs', exitCode: 0 }],
      tools: [
        { name: 'Bash', outcome: 'reported' },
        { name: 'Edit', outcome: 'reported' },
        { name: 'Edit', outcome: 'reported' },
        { name: 'Bash', outcome: 'reported' },
        { name: 'Read', outcome: 'unknown' },
        { name: 'Bash', outcome: 'reported' },
      ],
      limited: false,
    })
    await expect(readDelivery(workspace, join(foreign, '..'), 'sample')).rejects.toThrow('does not belong')
  } finally {
    await rm(workspace, { recursive: true, force: true })
    await rm(foreign, { recursive: true, force: true })
  }
})
