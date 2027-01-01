/**
 * taskListProbe — `atlas tasks list` 项目列读探针（W-0141 卡 1；P40-6 判定单
 * @d609bb45 契约镜像，taskSnapshot 同族形）。
 *
 * --cwd 目录来源（review 随行注记）= 面板当前工作区（canonical git-root 归一，
 * 与写面 resolveProjectConfigKey 同源）；cwd 作用域安全理据 = W0139 卡 2
 * （capabilities/tasks 按 cwd 派生作用域 = 工作区隔离防探针——--cwd 必须本属
 * 工作区防跨库探）。
 *
 * 回执白名单钉死（P40-6 必改 1 落文形）：{v, revision, tasks:[{task_id, subject,
 * status, owner, description, blocks, blockedBy}]}——顶层单 revision（项目列级
 * 写事件计数器；per-task revision 禁形）；status 闭集出集判别（预注 2a）；virgin
 * revision=0 单形（预注 3）。违形一律 fail-closed unavailable（禁部分采信）。
 */
import { spawnSync } from 'node:child_process'

export type TaskListEntry = {
  task_id: string
  subject: string
  status: 'pending' | 'in_progress' | 'completed'
  owner?: string | null
  description?: string | null
  blocks: string[]
  blockedBy: string[]
}

export type TaskListResult =
  | { state: 'ready'; revision: number; tasks: TaskListEntry[] }
  | { state: 'scope_denied' }
  | { state: 'unavailable' }

const STATUSES = new Set(['pending', 'in_progress', 'completed'])

interface ExecLike {
  (args: readonly string[]): { stdout: string; stderr: string; code: number }
}

function nodeExec(cli: string, cwd: string): ExecLike {
  return (args: readonly string[]) => {
    // 同步形（单测 seam 注入零外呼；真体一次性探针——spawnSync 参数数组零 shell）。
    const r = spawnSync(cli, args, { cwd, encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 })
    return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? -1 }
  }
}

function isTask(v: unknown): v is TaskListEntry {
  if (typeof v !== 'object' || v === null) return false
  const rec = v as Record<string, unknown>
  // 键闭集（P40-6 白名单钉死语义 = 允许键宇宙 7 键）：必出核 {task_id, subject,
  // status, blocks, blockedBy}（真件恒出形——0.1.168 活体实锚 + CT0 实证）；
  // owner/description 选出键（空值省略形——真件空 owner/description 零键出，
  // 在场即 string|null 类型闸）。未知键/缺必出键/类型违 → 整回执不可用。
  const keys = Object.keys(rec).sort()
  for (const k of keys) {
    if (!['blockedBy', 'blocks', 'description', 'owner', 'status', 'subject', 'task_id'].includes(k)) return false
  }
  if (!('task_id' in rec) || !('subject' in rec) || !('status' in rec) || !('blocks' in rec) || !('blockedBy' in rec)) return false
  if (typeof rec.task_id !== 'string' || rec.task_id.length === 0) return false
  if (typeof rec.subject !== 'string' || rec.subject.length === 0) return false
  if (typeof rec.status !== 'string' || !STATUSES.has(rec.status)) return false // 预注 2a 闭集
  if (rec.owner !== undefined && rec.owner !== null && typeof rec.owner !== 'string') return false
  if (rec.description !== undefined && rec.description !== null && typeof rec.description !== 'string') return false
  if (!Array.isArray(rec.blocks) || !rec.blocks.every(b => typeof b === 'string')) return false
  if (!Array.isArray(rec.blockedBy) || !rec.blockedBy.every(b => typeof b === 'string')) return false
  return true
}

export async function readTaskList(
  cli: string,
  cwd: string,
  seams: { exec?: ExecLike } = {},
): Promise<TaskListResult> {
  const exec = seams.exec ?? nodeExec(cli, cwd)
  const out = exec(['tasks', 'list', '--json', '--version-contract', '1', '--cwd', cwd])
  // D6 rc 形：rc0 恰一行 JSON（snapshot/error 同形）；rc2/rc1 非零退 → unavailable。
  if (out.code !== 0) return { state: 'unavailable' }
  let parsed: unknown
  try {
    parsed = JSON.parse(out.stdout.trim())
  } catch {
    return { state: 'unavailable' }
  }
  if (typeof parsed !== 'object' || parsed === null) return { state: 'unavailable' }
  const rec = parsed as Record<string, unknown>
  // scope_denied rc0 业务拒绝闭集（trust 同门——未信任工作区）。
  if (rec.error === 'scope_denied') return { state: 'scope_denied' }
  if (rec.error !== undefined) return { state: 'unavailable' }
  // 白名单钉死（键闭集 + 类型逐项；必改 1：顶层单 revision，per-task 禁形）。
  const keys = Object.keys(rec).sort()
  if (keys.join(',') !== 'revision,tasks,v') return { state: 'unavailable' }
  if (rec.v !== 1) return { state: 'unavailable' }
  if (!Number.isInteger(rec.revision) || (rec.revision as number) < 0) return { state: 'unavailable' }
  if (!Array.isArray(rec.tasks)) return { state: 'unavailable' }
  if (!rec.tasks.every(isTask)) return { state: 'unavailable' }
  return { state: 'ready', revision: rec.revision as number, tasks: rec.tasks as TaskListEntry[] }
}
