import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { deliveryPath, readDeliveryTurns } from './turnDiff'

type Change = { path: string; before: string; after: string; truncated: boolean }
type Check = { command: string; exitCode: number }
const toolNames = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'Bash', 'Glob', 'Grep', 'WebSearch', 'WebFetch'])
type ToolRecord = { name: string; outcome: 'reported' | 'error' | 'unknown' }
const testCommand = /^(?:node --test|bun test|npm test|pnpm test|yarn test|pytest|python3? -m pytest|go test|cargo test|npx (?:vitest run|jest))(?: [\w./-]+)*$/

export async function readDelivery(storage: string, workspace: string, id: string, executionInstance?: string) {
  if (!/^[a-zA-Z0-9][\w.-]{0,127}$/.test(id)) throw new Error('invalid session')
  const root = await realpath(workspace)
  const workspacePaths = new Set([root, resolve(workspace)])
  const file = await open(join(storage, id + '.jsonl'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const interruptions = { questions: 0, plans: 0 }
  const edits: Change[] = []
  const checks: Check[] = []
  const tools = new Map<string, ToolRecord>()
  const uses = new Map<string, Record<string, unknown>>()
  let limited = false
  let matchesWorkspace = false
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw new Error('invalid transcript')
    if (stat.size > 16 * 1024 * 1024) return { edits, checks, tools: [], limited: true }
    if (stat.size === 0) throw new Error('empty transcript')
    const transcript = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < transcript.length) {
      const { bytesRead } = await file.read(transcript, offset, transcript.length - offset, offset)
      if (bytesRead === 0) break
      offset += bytesRead
    }
    for (const line of transcript.toString('utf8', 0, offset).split('\n')) {
      let row
      try { row = JSON.parse(line) } catch { continue }
      if (row?.sessionId !== id || row.isSidechain || !workspacePaths.has(row.cwd)) continue
      matchesWorkspace = true
      if (!Array.isArray(row.message?.content)) continue
      for (const block of row.message.content) {
        if (row.type === 'assistant' && block?.type === 'tool_use' && typeof block.id === 'string') {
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
        if (row.type !== 'user' || block?.type !== 'tool_result') continue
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
    if (!matchesWorkspace) throw new Error('transcript does not belong to workspace')
    const turns = readDeliveryTurns(storage, root, id, executionInstance)
    return { edits, checks, ...(interruptions.questions || interruptions.plans ? { interruptions } : {}), ...(tools.size ? { tools: [...tools.values()] } : {}), limited, ...(turns.length ? { turns } : {}) }
  } finally { await file.close() }
}
