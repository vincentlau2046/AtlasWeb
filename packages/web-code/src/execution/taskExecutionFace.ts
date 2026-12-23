/**
 * taskExecutionFace — launch 失败显文映射（W-0144 CE2 卡 3；409→显文落位）。
 *
 * 正典镜像：宿主 packages/web-host/src/execution/taskExecution.ts
 * launchFailureText 同表——reason 封闭枚举 = schema v1 §2 冻结面（双向注记
 * 互指；枚举变化 = schema 版本协商事件，禁静默漂移）。
 *
 * runner 分立错误形 = `taskExecutionLaunchFailed:<reason>`（+ 可选 ` (detail)`
 * 后缀——blocked 依赖清单透传）；trust 前置分立 = `taskExecutionTrustRequired`。
 * fail-closed：非分立 message / 未知 reason → null（走通用显文族）。
 */
const FACES: Record<string, string> = {
  revision_conflict: '任务已被其他操作更新（CAS 冲突），请刷新后重试',
  already_claimed: '任务正由其他执行持有，暂不能启动',
  already_resolved: '任务已完成，无需执行',
  blocked: '任务存在未完成的前置依赖，暂不能启动',
  task_not_found: '任务不存在或已被删除',
}

const REASONS = new Set(Object.keys(FACES))

const LAUNCH_PREFIX = 'taskExecutionLaunchFailed:'

/** turn.failed message → 分立显文（非分立形 → null 零改写）。 */
export function launchFailedFace(message: string | undefined): string | null {
  if (message === undefined) return null
  if (message === 'taskExecutionTrustRequired') return '工作区尚未授信（trust），请先在信任对话框授信后重试'
  if (!message.startsWith(LAUNCH_PREFIX)) return null
  const rest = message.slice(LAUNCH_PREFIX.length)
  const reason = rest.split(' ')[0] ?? ''
  if (!REASONS.has(reason)) return null
  const detail = rest.slice(reason.length).replace(/^\s*\(|\)\s*$/g, '')
  const base = FACES[reason]!
  return detail !== '' ? `${base}（${detail}）` : base
}
