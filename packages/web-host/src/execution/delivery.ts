import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { deliveryPath, readDeliveryTurns } from './turnDiff'

type Change = { path: string; before: string; after: string; truncated: boolean }
type Check = { command: string; exitCode: number }
const toolNames = new Set(['Agent', 'Read', 'Write', 'Edit', 'MultiEdit', 'Bash', 'Glob', 'Grep', 'WebSearch', 'WebFetch'])
type ToolRecord = { name: string; outcome: 'reported' | 'error' | 'unknown' }
const testCommand = /^(?:node --test|bun test|npm test|pnpm test|yarn test|pytest|python3? -m pytest|go test|cargo test|npx (?:vitest run|jest))(?: [\w./-]+)*$/

type TranscriptBlock = {
  type?: unknown; id?: unknown; name?: unknown; input?: unknown; tool_use_id?: unknown; is_error?: unknown; content?: unknown
}
type TranscriptRow = { type: string; uuid?: unknown; toolUseResult?: unknown; message: { content: Array<TranscriptBlock | null> } }
type ConversationTool = { id: string; name: string; outcome: ToolRecord['outcome']; path?: string; file?: true
  searchFiles?: { paths: string[]; partial?: true }; outputAvailable?: true; readLines?: { first: number; last: number } }
type ConversationActivity = { messageId: string; tools: ConversationTool[] }
const fileTools = new Set(['Read', 'Write', 'Edit', 'MultiEdit'])
const searchTools = new Set(['Grep', 'Glob'])

function observedPath(root: string, input: unknown): string | undefined {
  if (typeof input !== 'string' || input.length > 512 || /[\\:*?"<>|\x00-\x1f]/.test(input)) return
  const path = relative(root, resolve(root, input)).split(sep).join('/')
  if (!path || /[\p{Cc}\p{Cf}]/u.test(path) || path.split('/').some(part => part.startsWith('.'))) return
  if (/credential|secret|password|(?:^|[._/-])(?:env|token|private[_-]?key)(?:[._/-]|$)/i.test(path)) return
  return path
}

function readLineRange(root: string, path: string, value: unknown): ConversationTool['readLines'] {
  const result = value as { type?: string; file?: { filePath?: string; startLine: number; numLines: number; totalLines: number } } | undefined
  if (result?.type !== 'text' || !result.file || observedPath(root, result.file.filePath) !== path) return
  const { startLine: first, numLines, totalLines } = result.file
  if (!Number.isSafeInteger(first) || first < 1 || !Number.isSafeInteger(numLines) || numLines < 1 ||
      !Number.isSafeInteger(totalLines) || first > totalLines || numLines > totalLines - first + 1) return
  if (first === 1 && numLines === totalLines) return
  return { first, last: first + numLines - 1 }
}

function readSearchFiles(root: string, tool: ConversationTool, value: unknown): ConversationTool['searchFiles'] {
  const result = value as { mode?: unknown; filenames?: unknown; numFiles?: number; truncated?: unknown
    appliedLimit?: number; appliedOffset?: number } | undefined
  if (!result || !Array.isArray(result.filenames) || typeof result.numFiles !== 'number' ||
      !Number.isSafeInteger(result.numFiles) || result.numFiles < result.filenames.length) return
  if (tool.name === 'Grep' && result.mode !== undefined && result.mode !== 'files_with_matches') return
  if (tool.name === 'Glob' && (result.mode !== undefined || typeof result.truncated !== 'boolean')) return

  const { appliedLimit = 0, appliedOffset = 0 } = result
  const candidates = result.filenames.slice(0, 128)
  const paths = new Set<string>()
  let partial = result.truncated === true || result.numFiles > candidates.length ||
    (Number.isSafeInteger(appliedLimit) && appliedLimit > 0) ||
    (Number.isSafeInteger(appliedOffset) && appliedOffset > 0)
  for (const name of candidates) {
    const path = observedPath(root, name)
    if (!path || /[\p{Cc}\p{Cf}]/u.test(path) || !deliveryPath(path) ||
        (tool.path && path !== tool.path && !path.startsWith(tool.path + '/'))) {
      partial = true
      continue
    }
    if (paths.has(path)) continue
    if (paths.size === 8) { partial = true; break }
    paths.add(path)
  }
  return { paths: [...paths], ...(partial && { partial: true }) }
}

function commandOutput(value: unknown) {
  if (!value || typeof value !== 'object') return
  const result = value as { stdout?: unknown; stderr?: unknown; exitCode?: unknown; interrupted?: unknown }
  if (typeof result.stdout !== 'string' && typeof result.stderr !== 'string') return
  const stdout = typeof result.stdout === 'string' ? result.stdout : ''
  const stderr = typeof result.stderr === 'string' ? result.stderr : ''
  const limit = 8192
  const exitCode = typeof result.exitCode === 'number' && Number.isSafeInteger(result.exitCode) &&
    result.exitCode >= 0 && result.exitCode <= 999 ? result.exitCode : undefined
  return { stdout: stdout.slice(0, limit), stderr: stderr.slice(0, limit), exitCode,
    interrupted: result.interrupted === true, truncated: stdout.length > limit || stderr.length > limit }
}

export async function readCommandOutput(storage: string, workspace: string, sessionId: string, messageId: string, toolId: string) {
  const { rows } = await readTranscript(storage, workspace, sessionId)
  let matched = false
  for (const row of rows) {
    if (row.type === 'assistant' && row.message.content.some(block => block?.type === 'tool_use' && block.id === toolId)) {
      if (matched) return
      matched = row.uuid === messageId && row.message.content.some(block =>
        block?.type === 'tool_use' && block.name === 'Bash' && block.id === toolId)
    }
    if (matched && row.type === 'user' && row.message.content.length === 1 &&
        row.message.content[0]?.type === 'tool_result' && row.message.content[0].tool_use_id === toolId) {
      return commandOutput(row.toolUseResult)
    }
  }
}

export async function readConversationActivity(storage: string, workspace: string, id: string) {
  const { root, rows, limited: oversized } = await readTranscript(storage, workspace, id)
  const messages: ConversationActivity[] = []
  const calls = new Map<string, ConversationTool>()
  let limited = oversized
  for (const row of rows) {
    if (row.type === 'assistant' && typeof row.uuid === 'string' && /^[\w-]{1,128}$/.test(row.uuid)) {
      const tools: ConversationTool[] = []
      for (const block of row.message.content) {
        if (block?.type !== 'tool_use' || typeof block.id !== 'string' || block.id.length > 128 ||
            typeof block.name !== 'string' || !toolNames.has(block.name) || calls.has(block.id)) continue
        const input = block.input as { file_path?: unknown; path?: unknown } | undefined
        const path = observedPath(root, fileTools.has(block.name) ? input?.file_path
          : searchTools.has(block.name) ? input?.path : undefined)
        const file = path && fileTools.has(block.name) && deliveryPath(path)
        if (tools.length >= 16) { limited = true; break }
        const tool: ConversationTool = { id: block.id, name: block.name, outcome: 'unknown',
          ...(path && { path }), ...(file && { file: true }) }
        tools.push(tool)
        calls.set(tool.id, tool)
      }
      if (tools.length > 0) messages.push({ messageId: row.uuid, tools })
      if (messages.length > 200) {
        for (const tool of messages.shift()!.tools) calls.delete(tool.id)
        limited = true
      }
    } else if (row.type === 'user') {
      for (const block of row.message.content) {
        if (block?.type !== 'tool_result' || typeof block.tool_use_id !== 'string') continue
        const tool = calls.get(block.tool_use_id)
        if (!tool || tool.outcome !== 'unknown') continue
        tool.outcome = block.is_error === true ? 'error' : 'reported'
        if (row.message.content.length !== 1) continue
        if (tool.outcome === 'reported' && searchTools.has(tool.name)) {
          tool.searchFiles = readSearchFiles(root, tool, row.toolUseResult)
        }
        if (tool.outcome === 'reported' && tool.name === 'Read' && tool.path) {
          tool.readLines = readLineRange(root, tool.path, row.toolUseResult)
        }
        if (tool.name === 'Bash' && commandOutput(row.toolUseResult)) tool.outputAvailable = true
      }
    }
  }
  return { messages, limited }
}

async function readTranscript(storage: string, workspace: string, id: string) {
  if (!/^[a-zA-Z0-9][\w.-]{0,127}$/.test(id)) throw new Error('invalid session')
  const root = await realpath(workspace)
  const workspacePaths = new Set([root, resolve(workspace)])
  const file = await open(join(storage, id + '.jsonl'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let matchesWorkspace = false
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw new Error('invalid transcript')
    if (stat.size > 16 * 1024 * 1024) return { root, rows: [], limited: true }
    if (stat.size === 0) throw new Error('empty transcript')
    const transcript = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < transcript.length) {
      const { bytesRead } = await file.read(transcript, offset, transcript.length - offset, offset)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    const rows: TranscriptRow[] = []
    for (const line of transcript.toString('utf8', 0, offset).split('\n')) {
      let row
      try { row = JSON.parse(line) } catch { continue }
      if (row?.sessionId !== id || row.isSidechain || !workspacePaths.has(row.cwd)) continue
      matchesWorkspace = true
      if (!Array.isArray(row.message?.content)) continue
      rows.push(row)
    }
    if (!matchesWorkspace) throw new Error('transcript does not belong to workspace')
    return { root, rows, limited: false }
  } finally { await file.close() }
}

export async function readDelivery(storage: string, workspace: string, id: string, executionInstance?: string) {
  const { root, rows, limited: oversized } = await readTranscript(storage, workspace, id)
  const interruptions = { questions: 0, plans: 0 }
  const edits: Change[] = []
  const checks: Check[] = []
  const tools = new Map<string, ToolRecord>()
  const uses = new Map<string, TranscriptBlock>()
  if (oversized) return { edits, checks, tools: [], limited: true }
  let limited = false
  for (const row of rows) {
    for (const block of row.message.content) {
      if (row.type === 'assistant' && block?.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string') {
        if (toolNames.has(block.name) && !tools.has(block.id)) {
          tools.set(block.id, { name: block.name, outcome: 'unknown' })
          if (tools.size > 30) {
            tools.delete(tools.keys().next().value!)
            limited = true
          }
        }
        if (['Edit', 'Bash', 'AskUserQuestion', 'ExitPlanMode'].includes(block.name)) uses.set(block.id, block)
        continue
      }
      if (row.type !== 'user' || block?.type !== 'tool_result' || typeof block.tool_use_id !== 'string') continue
      const tool = tools.get(block.tool_use_id)
      if (tool) tool.outcome = block.is_error === true ? 'error' : 'reported'
      const use = uses.get(block.tool_use_id)
      uses.delete(block.tool_use_id)
      if (!use || typeof block.content !== 'string') continue
      if (use.name === 'AskUserQuestion' || use.name === 'ExitPlanMode') {
        if (block.is_error && use.name === 'AskUserQuestion' && block.content.includes('ask stream closed before answer')) interruptions.questions++
        if (block.is_error && use.name === 'ExitPlanMode' && block.content.includes('You are not in plan mode')) interruptions.plans++
        continue
      }
      const input = use.input as Record<string, unknown> | undefined
      if (use.name === 'Bash') {
        const command = input?.command
        const code = /^\[exit code: (\d{1,3})\](?:\r?\n|$)/.exec(block.content)
        if (typeof command === 'string' && command.length <= 240 && testCommand.test(command) && code) {
          if (Number(code[1]) === 0 && block.is_error) continue
          checks.push({ command, exitCode: Number(code[1]) })
          if (checks.length > 20) { limited = true; checks.shift() }
        }
        continue
      }
      const { file_path: target, old_string: before, new_string: after } = input ?? {}
      if (typeof target !== 'string' || typeof before !== 'string' || typeof after !== 'string') continue
      if (block.is_error || block.content !== `The file ${target} has been updated successfully.`) continue
      const path = relative(root, resolve(root, target))
      if (!deliveryPath(path)) continue
      const actual = await realpath(join(root, path)).catch(() => null)
      if (actual !== join(root, path)) continue
      edits.push({ path, before: before.slice(0, 4096), after: after.slice(0, 4096), truncated: before.length > 4096 || after.length > 4096 })
      if (edits.length > 20) { limited = true; edits.shift() }
    }
  }
  const turns = readDeliveryTurns(storage, root, id, executionInstance)
  return { edits, checks, ...(interruptions.questions || interruptions.plans ? { interruptions } : {}), ...(tools.size ? { tools: [...tools.values()] } : {}), limited, ...(turns.length ? { turns } : {}) }
}
