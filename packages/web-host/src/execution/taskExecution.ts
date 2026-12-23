/**
 * taskExecution — CE2 宿主域 launch 臂纯函数面（W-0144 卡 1）。
 *
 * 契约源：docs/2026-12-23-ce2-task-execution-schema-v1.md（§1 argv 冻结 +
 * §2 绑定即认领 + reason 封闭枚举）+ binding doc §二宿主腿分工
 * （execution_id/turn_id 宿主生成 + launch 臂构造 + 409→launch 失败显文）。
 * 实勘锚：docs/2026-12-23-w0144-ce2-shikan-0170.md（AC-1 argv 逐字样本 +
 * claim 语义五值定谳：not_found→CAS→owner→status→blocked；同 execution_id
 * 重claim 合法——宿主 reason→显文映射正典据此）。
 *
 * 安全面：
 * - argv 分立旗标族（每旗标/值独立元素，禁 shell 串接——spawn argv 纪律族；
 *   实勘 §3.1：宿主落地须 npm install 布局禁裸解包——引擎 tasks storage
 *   懒 require deps）。
 * - reason 封闭枚举 fail-closed：未知 reason ≠ launch 失败（走普通 issue
 *   面，零误判分立）。
 * - trust 门前置（F4 裁定③）：launch 臂 preflight `permissions trust status`
 *   ——非 trusted = 分立显文零 spawn（禁静默失败）；普通回合零开销（probe
 *   仅 taskExecutionFor 命中时调用）。
 */
import { spawn } from 'node:child_process'

export const TASK_EXECUTION_VERSION = 1

/** schema §2 封闭枚举：launch 失败 reason（= ClaimTaskResult reason ∪ CAS）。 */
export type LaunchReason =
  | 'revision_conflict'
  | 'already_claimed'
  | 'already_resolved'
  | 'blocked'
  | 'task_not_found'

const LAUNCH_REASONS: ReadonlySet<string> = new Set([
  'revision_conflict', 'already_claimed', 'already_resolved', 'blocked', 'task_not_found',
])

/** trust 门前置三态（unknown = spawn 败/坏形——fail-closed 同 untrusted 臂）。 */
export type TrustProbeResult = 'trusted' | 'untrusted' | 'unknown'

/** CE2 绑定意图（宿主命令层指定——options.taskExecutionFor 触发面读形）。 */
export interface TaskExecutionBinding {
  taskId: string
  expectedRevision: number
}

/** launch 登记面（卡 2 三元组核对消费基座）：kernel turnId ↔ CE2 双 id 关联。
 *  kernel turnId 形 = `turn-<n>`（引擎 kernel 计数器——非 uuid），CE2 argv
 *  turn_id = uuid 八段形（案 A fail-closed），两者经本登记关联。 */
export interface TaskExecutionLaunchRecord {
  workspaceId: string
  sessionId: string
  kernelTurnId: string
  executionId: string
  turnId: string
  taskId: string
  expectedRevision: number
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function uuidOk(v: string): boolean {
  return UUID_RE.test(v)
}

/** §1 argv 冻结形：五旗标分立族（原子发射——宿主侧同现同缺保证）。
 *  任一输入畸形 = throw（五旗标不可拆分——部分在场 = 引擎 usage 拒 exit 2）。 */
export function taskExecutionLaunchArgs(input: {
  taskId: string
  expectedRevision: number
  executionId: string
  turnId: string
}): string[] {
  if (typeof input.taskId !== 'string' || input.taskId.length === 0 || input.taskId.length > 64) {
    throw new Error('taskExecutionLaunchArgs: invalid taskId')
  }
  if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) {
    throw new Error('taskExecutionLaunchArgs: invalid expectedRevision')
  }
  if (!uuidOk(input.executionId)) {
    throw new Error('taskExecutionLaunchArgs: invalid executionId (uuid eight-segment hex required)')
  }
  if (!uuidOk(input.turnId)) {
    throw new Error('taskExecutionLaunchArgs: invalid turnId (uuid eight-segment hex required)')
  }
  return [
    '--task-execution-version', String(TASK_EXECUTION_VERSION),
    '--task-execution-id', input.executionId,
    '--task-execution-task-id', input.taskId,
    '--task-execution-expected-revision', String(input.expectedRevision),
    '--task-execution-turn-id', input.turnId,
  ]
}

/** §2 钉 b：stderr 单行 `task execution launch failed: <reason>` 判别。
 *  reason ∈ 封闭枚举才返回；未知/缺行/行首不齐 = null（fail-closed——零误判
 *  分立，普通 issue 路径承接）。 */
export function parseLaunchFailure(stderr: string): LaunchReason | null {
  for (const raw of stderr.split('\n')) {
    const line = raw.trimEnd()
    if (!line.startsWith('task execution launch failed:')) continue
    const reason = line.slice('task execution launch failed:'.length).trim()
    if (reason !== '' && LAUNCH_REASONS.has(reason)) return reason as LaunchReason
    return null
  }
  return null
}

/** launch 失败 stderr 余文（blocked 依赖清单透传基座——detail 不吞）。 */
export function launchFailureDetail(stderr: string): string {
  return stderr
    .split('\n')
    .filter(l => !l.startsWith('task execution launch failed:'))
    .join('\n')
    .trim()
}

/** runner 分立错误形（裸标识串 throw 先例——permissionModeUnavailable 同族；
 *  消费端按前缀映射显文）。 */
export function launchFailureError(reason: LaunchReason, stderr: string): Error {
  const detail = launchFailureDetail(stderr)
  return new Error(`taskExecutionLaunchFailed:${reason}${detail !== '' ? ` (${detail})` : ''}`)
}

/** reason→显文映射正典（F4 封闭枚举表 + 实勘 claim 语义定谳）。 */
export function launchFailureText(reason: LaunchReason | 'trust_required'): string {
  switch (reason) {
    case 'revision_conflict':
      return '任务已被其他操作更新（CAS 冲突），请刷新后重试'
    case 'already_claimed':
      return '任务正由其他执行持有，暂不能启动'
    case 'already_resolved':
      return '任务已完成，无需执行'
    case 'blocked':
      return '任务存在未完成的前置依赖，暂不能启动'
    case 'task_not_found':
      return '任务不存在或已被删除'
    case 'trust_required':
      return '工作区尚未授信（trust），请先在信任对话框授信后重试'
  }
}

// ---------------------------------------------------------------------------
// 卡 2：事件族消费（schema §3——解析形 fail-closed + 三元组投影校验）
// ---------------------------------------------------------------------------

/** §3.1 task_execution 回合事件投影（五字段钉形；drain 附字段不投影）。 */
export interface TaskExecutionEventView {
  executionId: string
  turnId: string
  sequence: number
  status: 'running' | 'completed' | 'failed'
}

/** §3.2 task_execution_result 终态回执投影（四字段——AC-7；final_status =
 *  执行终态非任务状态、revision_after = 观测值非联动值）。 */
export interface TaskExecutionResultView {
  executionId: string
  taskId: string
  finalStatus: 'completed' | 'failed'
  revisionAfter: number
}

const TE_STATUSES: ReadonlySet<string> = new Set(['running', 'completed', 'failed'])
const TER_STATUSES: ReadonlySet<string> = new Set(['completed', 'failed'])

function tryParse(line: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(line) as unknown
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

function str(v: unknown): v is string {
  return typeof v === 'string'
}

/** §3.1 解析形（fail-closed 全形校验——缺字段/status 越界/v≠1/subtype 错/
 *  非 JSON = null 零采信）。 */
export function streamJsonTaskExecution(line: string): TaskExecutionEventView | null {
  const j = tryParse(line)
  if (j === null) return null
  if (j.type !== 'system' || j.subtype !== 'task_execution' || j.v !== 1) return null
  if (!str(j.execution_id) || !uuidOk(j.execution_id)) return null
  if (!str(j.turn_id) || !uuidOk(j.turn_id)) return null
  if (!Number.isSafeInteger(j.sequence) || (j.sequence as number) < 1) return null
  if (!str(j.status) || !TE_STATUSES.has(j.status)) return null
  return {
    executionId: j.execution_id,
    turnId: j.turn_id,
    sequence: j.sequence as number,
    status: j.status as TaskExecutionEventView['status'],
  }
}

/** §3.2 解析形（四字段 fail-closed——final_status 二值闭集 + revision_after
 *  非负安全整数）。 */
export function streamJsonTaskExecutionResult(line: string): TaskExecutionResultView | null {
  const j = tryParse(line)
  if (j === null) return null
  if (j.type !== 'system' || j.subtype !== 'task_execution_result' || j.v !== 1) return null
  if (!str(j.execution_id) || !uuidOk(j.execution_id)) return null
  if (!str(j.task_id) || j.task_id.length === 0 || j.task_id.length > 64) return null
  if (!str(j.final_status) || !TER_STATUSES.has(j.final_status)) return null
  if (!Number.isSafeInteger(j.revision_after) || (j.revision_after as number) < 0) return null
  return {
    executionId: j.execution_id,
    taskId: j.task_id,
    finalStatus: j.final_status as TaskExecutionResultView['finalStatus'],
    revisionAfter: j.revision_after as number,
  }
}

/** AC-4 三元比对（零部分采信——事件在场字段逐一比对预派值；在场集空 =
 *  不可核 → false）。task_execution 事件形 = {executionId, turnId} 双比对；
 *  result 事件形 = {executionId, taskId}（+可选 turnId）。 */
export function triadMatches(
  record: Pick<TaskExecutionLaunchRecord, 'executionId' | 'turnId' | 'taskId'>,
  observed: { executionId?: string; turnId?: string; taskId?: string },
): boolean {
  let seen = 0
  if (observed.executionId !== undefined) {
    seen += 1
    if (observed.executionId !== record.executionId) return false
  }
  if (observed.turnId !== undefined) {
    seen += 1
    if (observed.turnId !== record.turnId) return false
  }
  if (observed.taskId !== undefined) {
    seen += 1
    if (observed.taskId !== record.taskId) return false
  }
  return seen > 0
}

/** AC-4 mismatch 审计显文（事件丢弃 + 显文——投影侧零部分采信）。 */
export function triadMismatchText(): string {
  return '任务执行事件三元组校验失败（execution/turn/task 与宿主预派值不一致），事件已丢弃'
}

/** 事件投影面（runner pump 分派 → 组合根/UI 消费——卡 3 执行面关联基座）。
 *  rejected 形 = fail-closed 审计投影（零部分采信面零进正常投影）。 */
export type TaskExecutionEventProjection =
  | ({ kind: 'task_execution' } & TaskExecutionEventView)
  | ({ kind: 'task_execution_result' } & TaskExecutionResultView)
  | { kind: 'rejected'; reason: 'mismatch' | 'duplicate' | 'unbound' }

/** trust status CLI 代调真体解析形（spawn 注入测——禁依赖 ambient CLI）。
 *  argv 形：`permissions trust status --json --version-contract 1 --cwd <dir>`
 *  （实勘 §3.4：workspace_id 按 cwd 派生自 status 面；宿主只读 effective 判定，
 *  grant = 用户信任对话框面——宿主零静默改用户信任态）。 */
export function probeWorkspaceTrust(
  cliPath: string,
  cwd: string,
  run: (args: readonly string[]) => Promise<{ stdout: string; stderr: string; code: number | null }> = async (args) => {
    const child = spawn(cliPath, [...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    child.stdout?.on('data', c => { stdout += String(c) })
    let stderr = ''
    child.stderr?.on('data', c => { stderr += String(c) })
    const code = await new Promise<number | null>(resolve => {
      const t = setTimeout(() => { child.kill('SIGKILL'); resolve(null) }, 10_000)
      child.on('close', c => { clearTimeout(t); resolve(c) })
      child.on('error', () => { clearTimeout(t); resolve(null) })
    })
    return { stdout, stderr, code }
  },
): Promise<TrustProbeResult> {
  return (async () => {
    const r = await run(['permissions', 'trust', 'status', '--json', '--version-contract', '1', '--cwd', cwd])
    if (r.code !== 0) return 'unknown'
    try {
      const parsed = JSON.parse(r.stdout) as { effective?: unknown }
      return parsed.effective === true ? 'trusted' : parsed.effective === false ? 'untrusted' : 'unknown'
    } catch {
      return 'unknown'
    }
  })()
}
