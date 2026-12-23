/**
 * taskWriteProbe — `atlas tasks create/update` 宿主任务写适配器（W-0142 卡 1
 * W42b；SDD docs/2026-12-23-01x-task.md 接口提案镜像 + CT1 对表钉形）。
 *
 * 安全面（工单契约钉形）：
 * - argv 数组 + `--flag=值` 单参数形，**禁 shell 拼接**（spawn 零 shell——
 *   命令行参数对本机其他进程可见 → UI 勿填秘密显文 + argv 零入日志）。
 * - body 白名单闭集（未知键/类型违/超帽 → invalid_request **零外呼**——宿主
 *   前置拒绝不启动写 CLI）；create 禁传 status、禁自选 ID；update patch 非空
 *   闭集、未确认清空语义禁清空（不传 null/默认空串）。
 * - expectedRevision = 打开表单当时**项目列表** revision（非负安全整数 0 合法
 *   ——**禁取会话摘要 revision**，D1 双义禁混族沿袭）。
 * - realpath 锚（CT0 symlink 别名入站列分歧标准规避——传 realpath 后 cwd；
 *   发起前重校验目录在位：消失/非目录 → unavailable **未发起**分立）。
 * - 非阻塞子进程（spawn）：超时 SIGKILL + 输出帽 + 退出清理；spawn ENOENT =
 *   未发起（unavailable）；超时/断管/rc1/rc0 违形 = 已发起结果未知
 *   （outcome_unknown）——SDD：启动后超时、断管、违形不能视作未写。
 * - rc 分态映射（CT1 对表 + D6 族）：rc0 业务错先识别 error 再判成功
 *   （scope_denied 信任门 / revision_conflict+current_revision / invalid_request
 *   / task_not_found / hook_rejected / storage_error 分族——CT-06 撤销/坏配置
 *   分族实测锚）；rc2 参数失败 → invalid_request；成功形单形（create
 *   status=pending / update result=updated——no-op 同形真件实锚）。
 */
import { spawn } from 'node:child_process'
import { realpathSync, statSync } from 'node:fs'

export type TaskWriteCode =
  | 'invalid_request' | 'scope_denied' | 'task_not_found' | 'revision_conflict'
  | 'hook_rejected' | 'storage_error' | 'unavailable' | 'outcome_unknown'

export type TaskWriteResult =
  | { state: 'accepted'; taskId: string; revision: number }
  | { state: 'error'; code: TaskWriteCode; currentRevision?: number }

/** 宿主帽（SDD：沿用宿主体积限制并测边界，超限明确拒绝；subject 帽与面板
 *  label 同源 512——W41 projectTasksFor 契约）。 */
const SUBJECT_MAX = 512
const DESCRIPTION_MAX = 4096
const OWNER_MAX = 128
const ID_MAX = 64
const BLOCKEDBY_MAX = 64
const ARG_TOTAL_MAX = 64 * 1024
const STATUS_CLOSED = new Set(['pending', 'in_progress', 'completed'])

export interface CreateTaskInput {
  expectedRevision: number
  subject: string
  description?: string
  owner?: string
  blockedBy?: string[]
}

export interface UpdateTaskInput {
  expectedRevision: number
  taskId: string
  patch: { subject?: string; description?: string; owner?: string; status?: string }
}

interface SpawnRecordLike { stdout: string; stderr: string; code: number; timedOut?: boolean; spawnError?: boolean; spawned?: boolean }
export interface TaskWriteSpawn {
  (args: readonly string[], cwd: string): Promise<SpawnRecordLike>
}

const VALID_CODES = new Set<string>(['scope_denied', 'invalid_request', 'task_not_found', 'revision_conflict', 'hook_rejected', 'storage_error'])

function str(v: unknown): v is string { return typeof v === 'string' }

function textOk(v: unknown, max: number): boolean {
  return str(v) && v.length >= 1 && v.length <= max && !v.includes('\0')
}

function revOk(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
}

/** body 白名单闭集判别：恰含允许键集（零未知键）。 */
function keysClosed(rec: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(rec).every(k => allowed.includes(k))
}

/** 发起前重校验：realpath + 目录在位（CT0 锚 + symlink 换目标收口）。
 *  消失/非目录 → null（调用面 unavailable——未发起分立）。 */
function resolveDir(dir: string): string | null {
  try {
    const rp = realpathSync(dir)
    if (!statSync(rp).isDirectory()) return null
    return rp
  } catch {
    return null
  }
}

function buildCreateArgs(rp: string, input: CreateTaskInput): string[] {
  const args = ['tasks', 'create', '--json', '--version-contract', '1', '--cwd', rp, '--expected-revision', String(input.expectedRevision), `--subject=${input.subject}`]
  if (input.description !== undefined) args.push(`--description=${input.description}`)
  if (input.owner !== undefined) args.push(`--owner=${input.owner}`)
  const seen = new Set<string>()
  for (const id of input.blockedBy ?? []) {
    if (!seen.has(id)) { seen.add(id); args.push(`--blocked-by=${id}`) } // 去重保序（UI 多选去重宿主兜底）
  }
  return args
}

function buildUpdateArgs(rp: string, input: UpdateTaskInput): string[] {
  const args = ['tasks', 'update', '--json', '--version-contract', '1', '--cwd', rp, '--expected-revision', String(input.expectedRevision), `--task-id=${input.taskId}`]
  if (input.patch.subject !== undefined) args.push(`--subject=${input.patch.subject}`)
  if (input.patch.description !== undefined) args.push(`--description=${input.patch.description}`)
  if (input.patch.owner !== undefined) args.push(`--owner=${input.patch.owner}`)
  if (input.patch.status !== undefined) args.push(`--status=${input.patch.status}`)
  return args
}

/** rc0 回执判别（成功形单形逐字 + 业务错先识别再判成功）。spawnError 仅限
 *  **spawn 前失败**（ENOENT 族）= 未发起 → unavailable 分立；spawn 后 error
 *  （kill 失败族等）= 已发起 → outcome_unknown（安全审查 #1——禁漂移为未发
 *  起，CT-03 同名重复建面）。成功形逐字（安全审查 #2——SDD「创建 pending 或
 *  更新 result=updated 均匹配」）：create 必 status==='pending'；update 必
 *  result==='updated' ∧ task_id 与请求一致；其余 rc0 形一律 outcome_unknown。 */
function mapReceipt(out: { stdout: string; code: number; timedOut?: boolean; spawnError?: boolean; spawned?: boolean }, verb: 'create' | 'update', expectedTaskId: string | null): TaskWriteResult {
  if (out.spawnError === true && out.spawned !== true) return { state: 'error', code: 'unavailable' }
  if (out.timedOut === true) return { state: 'error', code: 'outcome_unknown' }
  if (out.code === 2) return { state: 'error', code: 'invalid_request' } // rc2 参数失败（禁用不兼容动作）
  if (out.code !== 0) return { state: 'error', code: 'outcome_unknown' } // rc1 内部异常/断管 = 已发起未知
  let parsed: unknown
  try {
    const last = out.stdout.trim().split('\n').pop() ?? ''
    parsed = JSON.parse(last)
  } catch {
    return { state: 'error', code: 'outcome_unknown' } // rc0 违形 = 已发起结果未知
  }
  if (typeof parsed !== 'object' || parsed === null) return { state: 'error', code: 'outcome_unknown' }
  const rec = parsed as Record<string, unknown>
  if (rec.error !== undefined) {
    if (!str(rec.error) || !VALID_CODES.has(rec.error)) return { state: 'error', code: 'outcome_unknown' } // 未知错码 fail-closed
    const result: TaskWriteResult = { state: 'error', code: rec.error as TaskWriteCode }
    if (rec.error === 'revision_conflict' && revOk(rec.current_revision)) {
      result.currentRevision = rec.current_revision as number // 可带已验 currentRevision（409 三值显文）
    }
    return result
  }
  if (rec.v !== 1 || !textOk(rec.task_id, ID_MAX) || !revOk(rec.revision)) {
    return { state: 'error', code: 'outcome_unknown' }
  }
  // 成功形逐字（SDD 响应契约）：create pending / update result=updated ∧ ID 一致。
  if (verb === 'create' && rec.status !== 'pending') return { state: 'error', code: 'outcome_unknown' }
  if (verb === 'update' && (rec.result !== 'updated' || (expectedTaskId !== null && rec.task_id !== expectedTaskId))) {
    return { state: 'error', code: 'outcome_unknown' }
  }
  return { state: 'accepted', taskId: rec.task_id as string, revision: rec.revision as number }
}

function totalArgsLen(args: readonly string[]): number {
  return args.reduce((n, a) => n + a.length, 0)
}

async function runWrite(
  cli: string,
  dir: string,
  build: (rp: string) => string[] | null,
  seams: { spawn?: TaskWriteSpawn } | undefined,
  verb: 'create' | 'update',
  expectedTaskId: string | null,
): Promise<TaskWriteResult> {
  const rp = resolveDir(dir)
  if (rp === null) return { state: 'error', code: 'unavailable' } // 未发起分立
  const args = build(rp)
  if (args === null) return { state: 'error', code: 'invalid_request' }
  if (totalArgsLen(args) > ARG_TOTAL_MAX) return { state: 'error', code: 'invalid_request' } // 超帽明确拒绝
  const rec = seams?.spawn
    ? await seams.spawn(args, rp)
    : await nodeSpawn(cli, rp)(args, rp)
  return mapReceipt({ stdout: rec.stdout, stderr: rec.stderr, code: rec.code, timedOut: rec.timedOut, spawnError: rec.spawnError, spawned: rec.spawned }, verb, expectedTaskId)
}

export async function createTask(
  cli: string,
  dir: string,
  input: CreateTaskInput,
  seams: { spawn?: TaskWriteSpawn } = {},
): Promise<TaskWriteResult> {
  return runWrite(cli, dir, rp => {
    if (typeof input !== 'object' || input === null) return null
    const rec = input as unknown as Record<string, unknown>
    // workspaceId = 路由消费键（宿主绑定项目根零涉——适配器忽略；闭集允许
    // 键含之，其余未知键仍拒）。
    if (!keysClosed(rec, ['expectedRevision', 'subject', 'description', 'owner', 'blockedBy', 'workspaceId'])) return null
    if (!revOk(rec.expectedRevision)) return null
    if (!textOk(rec.subject, SUBJECT_MAX)) return null
    if (rec.description !== undefined && !textOk(rec.description, DESCRIPTION_MAX)) return null
    if (rec.owner !== undefined && !textOk(rec.owner, OWNER_MAX)) return null
    if (rec.blockedBy !== undefined) {
      if (!Array.isArray(rec.blockedBy) || (rec.blockedBy as unknown[]).length > BLOCKEDBY_MAX) return null
      if (!(rec.blockedBy as unknown[]).every(id => textOk(id, ID_MAX))) return null
    }
    return buildCreateArgs(rp, input)
  }, seams, 'create', null)
}

export async function updateTask(
  cli: string,
  dir: string,
  input: UpdateTaskInput,
  seams: { spawn?: TaskWriteSpawn } = {},
): Promise<TaskWriteResult> {
  return runWrite(cli, dir, rp => {
    if (typeof input !== 'object' || input === null) return null
    const rec = input as unknown as Record<string, unknown>
    if (!keysClosed(rec, ['expectedRevision', 'taskId', 'patch', 'workspaceId'])) return null
    if (!revOk(rec.expectedRevision)) return null
    if (!textOk(rec.taskId, ID_MAX)) return null
    const patch = rec.patch
    if (typeof patch !== 'object' || patch === null) return null
    const p = patch as Record<string, unknown>
    if (!keysClosed(p, ['subject', 'description', 'owner', 'status'])) return null
    if (Object.keys(p).length === 0) return null // patch 非空
    if (p.status !== undefined && (!str(p.status) || !STATUS_CLOSED.has(p.status))) return null // 闭集
    if (p.subject !== undefined && !textOk(p.subject, SUBJECT_MAX)) return null
    if (p.description !== undefined && !textOk(p.description, DESCRIPTION_MAX)) return null
    if (p.owner !== undefined && !textOk(p.owner, OWNER_MAX)) return null
    return buildUpdateArgs(rp, input as UpdateTaskInput)
  }, seams, 'update', str((input as unknown as Record<string, unknown>)?.taskId) ? (input as unknown as { taskId: string }).taskId : null)
}

/** 非阻塞子进程真体：超时 SIGKILL + 输出帽 + 退出清理；spawn ENOENT =
 *  未发起（spawnError 形——调用面 unavailable）；超时 = 已发起未知。 */
const OUT_CAP = 256 * 1024
const DEFAULT_TIMEOUT_MS = 10_000

function nodeSpawn(cli: string, cwd: string, timeoutMs = DEFAULT_TIMEOUT_MS): TaskWriteSpawn {
  return (args, spawnCwd) => new Promise(resolve => {
    let out = ''
    let err = ''
    let timedOut = false
    let settled = false
    let spawned = false // 安全审查 #1：spawn 事件后 error = 已发起（禁漂移为未发起）
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(cli, args as string[], { cwd: spawnCwd, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch {
      resolve({ stdout: '', stderr: '', code: -1, spawnError: true })
      return
    }
    const finish = (code: number, spawnError = false): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ stdout: out.slice(0, OUT_CAP), stderr: err.slice(0, 2048), code, timedOut, spawnError: spawnError && !spawned })
    }
    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill('SIGKILL') } catch { /* kill 失败 = 已发起（post-spawn error → outcome_unknown 形） */ }
    }, timeoutMs)
    child.stdout?.on('data', (c: Buffer) => {
      out += String(c)
      if (out.length > OUT_CAP) { try { child.kill('SIGKILL') } catch { /* 已发起 */ } }
    })
    child.stderr?.on('data', (c: Buffer) => {
      err += String(c)
      if (err.length > OUT_CAP) { try { child.kill('SIGKILL') } catch { /* 已发起 */ } }
    })
    child.on('spawn', () => { spawned = true })
    child.on('error', () => finish(-1, true)) // pre-spawn → spawnError（unavailable）；post-spawn → spawned 抑制（outcome_unknown）
    child.on('close', code => finish(timedOut ? -1 : (code ?? -1)))
  })
}
