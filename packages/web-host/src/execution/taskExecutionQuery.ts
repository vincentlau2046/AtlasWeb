/**
 * taskExecutionQuery — `atlas tasks executions get/list` 宿主查询适配器
 * （W-0144 CE2 卡 3；schema v1 §5 形制钉 (a)：宿主消费经 CLI 代调——**禁直读
 * 记录文件、禁自推导列键**（键推导单源在引擎 resolveProjectConfigKey，宿主
 * 只传 --cwd）；tasks list D6 rc 纪律同族）。
 *
 * 实勘锚（2026-12-23 eng170 真件——docs/2026-12-23-w0144-ce2-shikan-0170.md
 * 姊妹篇注记）：
 * - get found = `{v:1, execution:{…snake_case…}}` exit 0；get 缺席 =
 *   `{v:1, error:"not_found"}` **exit 0**（schema §5 rc1 stderr 字母与真件
 *   stdout JSON 形分立——实勘形为准，not_found = 分立态非异常）。
 * - list = `{v:1, executions:[…]}` created_at 升序；未信任 cfg =
 *   `{v:1, error:"scope_denied"}` rc0（**F4 仲裁订正 @a3bcafb**：trust 门在
 *   executions 查询面在场——error 字段先判授权态分立；空数组 = trusted 无
 *   记录自然形，禁承载未信任态）。
 * - 记录形 = snake_case 逻辑形（v/execution_id/task_id/task_list_id/
 *   cwd_realpath/owner/status/turn_id/sequence/created_at/updated_at/result?）。
 *
 * 安全面：argv 数组零 shell（分立旗标族）；exec seam 注入（盒态纪律禁
 * ambient CLI）；记录形校验 fail-closed 零部分采信（owner ≠ execution_id
 * = CAS 绑定违 → unavailable——planArm 校验族同源纪律）。
 */
import { spawnSync } from 'node:child_process'

/** schema §4 执行记录投影（snake_case → camelCase；result 仅终态后出现）。 */
export interface TaskExecutionRecordView {
  executionId: string
  taskId: string
  taskListId: string
  cwdRealpath: string
  owner: string
  status: 'running' | 'completed' | 'failed'
  turnId: string
  sequence: number
  createdAt: string
  updatedAt: string
  result?: { finalStatus: 'completed' | 'failed'; revisionAfter: number }
}

export type TaskExecutionQueryResult =
  | { state: 'found'; record: TaskExecutionRecordView }
  | { state: 'not_found' }
  | { state: 'scope_denied' }
  | { state: 'unavailable' }

export type TaskExecutionListResult =
  | { state: 'ready'; records: TaskExecutionRecordView[] }
  | { state: 'scope_denied' }
  | { state: 'unavailable' }

const EXECUTION_STATUSES = new Set(['running', 'completed', 'failed'])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export interface ExecLike {
  (args: readonly string[]): { stdout: string; stderr: string; code: number }
}

function nodeExec(cli: string, cwd: string): ExecLike {
  return (args: readonly string[]) => {
    // 同步形（taskListProbe 同族——真体一次性探针，spawnSync 参数数组零 shell）。
    const r = spawnSync(cli, args, { cwd, encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 })
    return { stdout: r.stdout ?? '', stderr: r.stderr ?? '', code: r.status ?? -1 }
  }
}

function str(v: unknown): v is string {
  return typeof v === 'string'
}

/** 记录形校验（fail-closed 零部分采信——必出键闭集 + status 闭集 + owner ≡
 *  execution_id（CAS 绑定）+ sequence 非负安全整数 + iso 形时戳）。 */
function recordView(raw: unknown): TaskExecutionRecordView | null {
  if (typeof raw !== 'object' || raw === null) return null
  const j = raw as Record<string, unknown>
  if (j.v !== 1) return null
  if (!str(j.execution_id) || !UUID_RE.test(j.execution_id)) return null
  if (!str(j.task_id) || j.task_id.length === 0 || j.task_id.length > 64) return null
  if (!str(j.task_list_id) || j.task_list_id.length === 0) return null
  if (!str(j.cwd_realpath) || j.cwd_realpath.length === 0) return null
  if (!str(j.owner) || j.owner !== j.execution_id) return null
  if (!str(j.status) || !EXECUTION_STATUSES.has(j.status)) return null
  if (!str(j.turn_id) || !UUID_RE.test(j.turn_id)) return null
  if (!Number.isSafeInteger(j.sequence) || (j.sequence as number) < 0) return null
  if (!str(j.created_at) || !str(j.updated_at)) return null
  const rec: TaskExecutionRecordView = {
    executionId: j.execution_id,
    taskId: j.task_id,
    taskListId: j.task_list_id,
    cwdRealpath: j.cwd_realpath,
    owner: j.owner,
    status: j.status as TaskExecutionRecordView['status'],
    turnId: j.turn_id,
    sequence: j.sequence as number,
    createdAt: j.created_at,
    updatedAt: j.updated_at,
  }
  if (j.result !== undefined) {
    if (typeof j.result !== 'object' || j.result === null) return null
    const r = j.result as Record<string, unknown>
    if (!str(r.final_status) || (r.final_status !== 'completed' && r.final_status !== 'failed')) return null
    if (!Number.isSafeInteger(r.revision_after) || (r.revision_after as number) < 0) return null
    rec.result = { finalStatus: r.final_status, revisionAfter: r.revision_after as number }
  }
  return rec
}

function parseEnvelope(stdout: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(stdout) as unknown
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    const j = parsed as Record<string, unknown>
    return j.v === 1 ? j : null
  } catch {
    return null
  }
}

/** get 代调（§5：`tasks executions get <execution_id> --json --version-contract 1 --cwd <dir>`）。 */
export function queryTaskExecution(
  cli: string,
  cwd: string,
  executionId: string,
  exec: ExecLike = nodeExec(cli, cwd),
): TaskExecutionQueryResult {
  if (!UUID_RE.test(executionId)) return { state: 'unavailable' }
  const r = exec(['tasks', 'executions', 'get', executionId, '--json', '--version-contract', '1', '--cwd', cwd])
  if (r.code !== 0) return { state: 'unavailable' }
  const j = parseEnvelope(r.stdout)
  if (j === null) return { state: 'unavailable' }
  if (j.error === 'scope_denied') return { state: 'scope_denied' } // 仲裁订正（F4 独立探针矩阵）：trust 门在查询面在场——error 先判，授权态分立
  if (j.error === 'not_found') return { state: 'not_found' }
  const record = recordView(j.execution)
  return record !== null ? { state: 'found', record } : { state: 'unavailable' }
}

/** list 代调（§5：`tasks executions list --json --version-contract 1 --cwd <dir>`）。
 *  单条违形 → 整体 unavailable（零部分采信）。 */
export function listTaskExecutions(
  cli: string,
  cwd: string,
  exec: ExecLike = nodeExec(cli, cwd),
): TaskExecutionListResult {
  const r = exec(['tasks', 'executions', 'list', '--json', '--version-contract', '1', '--cwd', cwd])
  if (r.code !== 0) return { state: 'unavailable' }
  const j = parseEnvelope(r.stdout)
  if (j === null) return { state: 'unavailable' }
  if (j.error === 'scope_denied') return { state: 'scope_denied' } // 仲裁订正（F4 独立探针矩阵）：未信任 = error 形非空数组——空数组 = trusted 无记录自然形
  if (!Array.isArray(j.executions)) return { state: 'unavailable' }
  const records: TaskExecutionRecordView[] = []
  for (const raw of j.executions) {
    const rec = recordView(raw)
    if (rec === null) return { state: 'unavailable' }
    records.push(rec)
  }
  return { state: 'ready', records }
}
