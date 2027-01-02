import { expect, test } from 'bun:test'
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCommandOutput, readConversationActivity, readDelivery } from '../src/execution/delivery'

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

test('历史提问关闭和计划失效只返回分类计数', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'delivery-errors-'))
  try {
    const rows = ['AskUserQuestion', 'ExitPlanMode'].flatMap((name, index) => [
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: name, name, input: { text: 'sensitive' } }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: name, is_error: true,
        content: index ? 'You are not in plan mode' : 'permission denied: ask stream closed before answer' }] } },
    ])
    await writeFile(join(workspace, 's.jsonl'), rows.map(r => JSON.stringify({ ...r, sessionId: 's', cwd: workspace })).join('\n'))
    const result = await readDelivery(workspace, workspace, 's')
    expect(result.interruptions).toEqual({ questions: 1, plans: 1 })
    expect(JSON.stringify(result)).not.toContain('sensitive')
  } finally { await rm(workspace, { recursive: true, force: true }) }
})

test('conversation activity pairs tool receipts with the exact public message and omits inputs and results', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'conversation-activity-'))
  try {
    const read = (id: string, path: string) => ({ type: 'tool_use', id, name: 'Read', input: { file_path: path } })
    const rows = [
      { uuid: 'm1', type: 'assistant', message: { content: [
        { type: 'thinking', thinking: 'INTERNAL-CANARY' },
        read('read', join(workspace, 'notes', 'brief.md')),
        read('outside', '../other/other.md'),
        read('hidden', '.env'),
        { type: 'tool_use', id: 'search', name: 'Grep', input: { path: 'notes', pattern: 'QUERY-CANARY' } },
      ] } },
      { uuid: 'm2', type: 'assistant', message: { content: [
        { type: 'tool_use', id: 'command', name: 'Bash', input: { command: 'COMMAND-CANARY' } },
      ] } },
      { uuid: 'child', type: 'assistant', isSidechain: true, message: { content: [read('child', 'child.md')] } },
      { uuid: 'other', type: 'assistant', cwd: '/other', message: { content: [read('other', 'other.md')] } },
      { uuid: 'ret', type: 'user', message: { content: [
        { type: 'tool_result', tool_use_id: 'read', content: 'RESULT-CANARY' },
        { type: 'tool_result', tool_use_id: 'search', is_error: true },
      ] } },
    ]
    await writeFile(join(workspace, 's.jsonl'), rows.map(row => JSON.stringify({ sessionId: 's', cwd: workspace, ...row })).join('\n'))
    expect(await readConversationActivity(workspace, workspace, 's')).toEqual({
      limited: false,
      messages: [
        { messageId: 'm1', tools: [
          { id: 'read', name: 'Read', outcome: 'reported', path: 'notes/brief.md', file: true },
          { id: 'outside', name: 'Read', outcome: 'unknown' },
          { id: 'hidden', name: 'Read', outcome: 'unknown' },
          { id: 'search', name: 'Grep', outcome: 'error', path: 'notes' },
        ] },
        { messageId: 'm2', tools: [{ id: 'command', name: 'Bash', outcome: 'unknown' }] },
      ],
    })
  } finally { await rm(workspace, { recursive: true, force: true }) }
})


test('search previews stay in scope and command output is fetched only for its exact archived call', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'conversation-evidence-'))
  const tool = (id: string, name: string, input: object) =>
    ({ type: 'tool_use', id, name, input })
  const result = (id: string, toolUseResult: object) => ({
    uuid: id + '-result', type: 'user', toolUseResult,
    message: { content: [{ type: 'tool_result', tool_use_id: id }] },
  })
  const rows = [
    { uuid: 'turn-call', type: 'assistant', message: { content: [
      tool('search', 'Grep', { path: 'notes' }), tool('cmd', 'Bash', { command: 'printf omitted' }),
    ] } },
    result('search', { mode: 'files_with_matches', numFiles: 4,
      filenames: ['notes/good.md', 'notes/.env', 'other.md', '../private.md'] }),
    result('cmd', { stdout: 'RESULT-CANARY'.repeat(1000), stderr: '', exitCode: 0, interrupted: false }),
  ]
  try {
    await writeFile(join(workspace, 's.jsonl'), rows.map(row =>
      JSON.stringify({ sessionId: 's', cwd: workspace, ...row })).join('\n'))
    const snapshot = await readConversationActivity(workspace, workspace, 's')
    expect(snapshot.messages[0].tools[0].searchFiles).toEqual({ paths: ['notes/good.md'], partial: true })
    expect(snapshot.messages[0].tools[1].outputAvailable).toBe(true)
    expect(JSON.stringify(snapshot)).not.toContain('RESULT-CANARY')
    expect(await readCommandOutput(workspace, workspace, 's', 'wrong', 'cmd')).toBeUndefined()
    expect(await readCommandOutput(workspace, workspace, 's', 'turn-call', 'search')).toBeUndefined()
    const output = await readCommandOutput(workspace, workspace, 's', 'turn-call', 'cmd')
    expect(output?.stdout).toHaveLength(8192)
    expect(output?.truncated).toBe(true)
    expect(output?.exitCode).toBe(0)
  } finally { await rm(workspace, { recursive: true, force: true }) }
})
