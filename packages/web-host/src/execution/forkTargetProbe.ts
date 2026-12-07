/**
 * W-MAINT-1 T3（工单 v1.3 @d6ad29f §2 T3）：forkFrom workspace 域化探针纯叶。
 *
 * 背景（§0#13 v1.3 勘正 + §0#19 平铺扫描定谳）：引擎转录布局 = projects 根
 * 下 sanitizePath(workspacePath) 叶、`<sessionId>.jsonl` 平铺单层；scope
 * 'main' storageDir = 叶形（live runbook + 树形双证），leaf 为唯一可行 scope
 * 形（listSessionFiles readdir 无递归）。W-DLV-1 时代的 store-membership
 * 判据（listSessions some()）= scope 叶全局可见零 ws 域界——本探针按请求
 * workspace 域判：transcript 须落在 sanitize(该 ws) 叶内。
 *
 * 契约（工单 v1.3 §2 T3 逐字）：
 * - probe：tombstone 否判前置（审计必改 1 裁定 (a)：DELETE = sidecar
 *   「从列表移除」+「UI 列表 = 派生源权威」在案契约——纯 fs 存在性判会令
 *   已删会话 fork 静默 400→200 翻面）→ candidates [realpathSync 实形,
 *   原始串] 依序试 existsSync(join(storageRoot, sanitize(candidate),
 *   `<sessionId>.jsonl`))（引擎 boot cwd = spawn cwd 的 realpath 形 §0#11/13；
 *   raw 兜底零害）。
 * - sanitize = 引擎 shared/path.ts 逐字重实现：非 alnum→'-'；≤200 替换形
 *   原样；>200 → 截 200 + '-' + hash（hash 输入 = 原始串 name）。哈希分支
 *   bun→Bun.hash / node→djb2-base36（与引擎同运行时同形）；**win32
 *   lowercase 分支不随迁**——该分支实居引擎 paths.ts getProjectDir:43
 *   （0.1.67 C-3，sanitize 之前施）非 sanitizePath 本体；POSIX-only 既设。
 *   运行时向量（审计建议 1）：发布引擎 = node 形（>200 cwd prod 契约仅
 *   node 支持声明）；dev harness 经 bun 引擎 ∧ cwd >200 → Bun.hash 目录名
 *   → 探针 miss → 400（fail-closed 方向无损）。
 * - fail-closed 全向：realpath 抛 / 任何异常 → false（= 400）。误杀方向 =
 *   合法 fork 拒（400 可见即时），非放行。
 * - 耦合账（工单级登记）：探针耦合引擎布局（姊妹仓自有面）；布局变更 →
 *   探针 miss → fork 全 400（故障显形即时）。kernel seam（ListSessionsRequest
 *   域过滤）登记 backlog 非 0.1.15。
 */
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'

/** 引擎 MAX_SANITIZED_LENGTH（shared/path.ts:76 逐字）。 */
const MAX_SANITIZED_LENGTH = 200

/**
 * djb2 字符串哈希 → base36（引擎 shared/hash.ts 逐字重实现——有符号 32 位
 * 截断形；fixture 钉见 forkTargetProbe.test.ts：'hello'→'1n1e4y' 等）。
 */
export function djb2Hash(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return hash
}

/** 引擎 simpleHash 逐字（Math.abs + base36——sanitizePath node 兜底分支消费形）。 */
export function djb2Base36(str: string): string {
  return Math.abs(djb2Hash(str)).toString(36)
}

/**
 * 引擎 sanitizePath 逐字重实现（host 侧；shared/path.ts:89-99 同形）：
 * 非 alnum → '-'；替换形 ≤200 原样；>200 → 截 200 + '-' + hash（Bun 在 =
 * Bun.hash(原始串).toString(36)，否则 djb2Base36(原始串)）。
 */
export function sanitizeWorkspacePath(name: string): string {
  const sanitized = name.replace(/[^a-zA-Z0-9]/g, '-')
  if (sanitized.length <= MAX_SANITIZED_LENGTH) {
    return sanitized
  }
  const hash =
    typeof Bun !== 'undefined' ? Bun.hash(name).toString(36) : djb2Base36(name)
  return `${sanitized.slice(0, MAX_SANITIZED_LENGTH)}-${hash}`
}

/**
 * 域判探针（纯叶）：sessionId 的 transcript 是否落在本 workspace 域叶内
 * （tombstone 否判前置）。deletedIds 由组合点经 readDeletedSessionIds 取
 * （读取异常 → 组合点 fail-closed false，空集语义禁）。
 */
export function probe(input: {
  storageRoot: string
  workspaceDir: string
  sessionId: string
  deletedIds: ReadonlySet<string>
}): boolean {
  try {
    if (input.deletedIds.has(input.sessionId)) return false
    let real: string
    try {
      real = realpathSync(input.workspaceDir)
    } catch {
      return false // realpath 抛 → false（fail-closed 全向）
    }
    for (const candidate of [real, input.workspaceDir]) {
      if (existsSync(join(input.storageRoot, sanitizeWorkspacePath(candidate), `${input.sessionId}.jsonl`))) {
        return true
      }
    }
    return false
  } catch {
    return false
  }
}
