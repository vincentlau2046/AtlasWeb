// W1 目录选择与信任（04 工单 v1.3 W1 卡）——选择引用暂存 + A 契约 trust 命令消费。
//
// **sample-contract 形**（review 结构性条件；引擎 0.1.156 无 trust 命令面，A 卡
// 0.1.157 落地后对照真引擎重录转 real-form，0.1.38 gate 面必须 real-form——F4
// 会签裁定 2026-12-21）：stdin JSON 结构化输入 {workspace_id, expected_revision,
// operation_id}；成功 {v, workspace_id, revision, direct, effective}；业务失败
// stdout JSON {error:{code}}（revision_conflict 等）；exit 2/1 与坏 wire 一律
// trust_unavailable/trust_error（零伪造写入）。
//
// 脱敏红线（工单 §6 / A⑥）：本模块零日志——调用方审计面仅记决策形 +
// operationId + revision 数字，inherited_from 与绝对路径禁入日志/分享/导出/诊断。
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'

export interface TrustStatus {
  trustAvailable: true
  workspaceId: string
  revision: number
  direct: boolean
  inherited: boolean
  inheritedFrom?: string
  effective: boolean
  allowedActions: string[]
}
export interface TrustUnavailable { trustAvailable: false; version?: string; reason: string }
export type TrustRead = TrustStatus | TrustUnavailable
export type TrustWriteOk = { ok: true; workspaceId: string; revision: number; result: 'granted' | 'revoked' }
export type TrustWriteResult = TrustWriteOk | { ok: false; error: 'revision_conflict' | 'workspace_mismatch' | 'trust_unavailable' | 'trust_error' }

export interface TrustCli {
  version(): Promise<string | undefined>
  status(cwd: string): Promise<TrustRead>
  grant(cwd: string, input: { workspaceId: string; expectedRevision: number; operationId: string }): Promise<TrustWriteResult>
  revoke(cwd: string, input: { workspaceId: string; expectedRevision: number; operationId: string }): Promise<TrustWriteResult>
}

/** W1 信任面（launchCli 装配：stash 恒在——纯宿主态；cli 缺接口 = 降级显文）。 */
export interface TrustSurface {
  stash: TrustSelections
  cli: TrustCli
}

/** A 契约 status 解析（**real-form @A 卡 fcb45dcf**：成功形 TrustStatusSuccess；
 *  读失败 = {v, error} 业务形 rc0（裁决③ 禁 effective/direct）→ reason = error
 *  码；CLI 死/坏 wire → unavailable。零伪造。）。 */
export function parseTrustStatus(data: unknown): TrustRead {
  if (typeof data !== 'object' || data === null) return { trustAvailable: false, reason: 'unavailable' }
  const d = data as Record<string, unknown>
  if (d.v === 1 && typeof d.error === 'string' && /^[a-z_]{1,40}$/.test(d.error)) {
    return { trustAvailable: false, reason: d.error }
  }
  if (d.v !== 1 || typeof d.workspace_id !== 'string' || typeof d.revision !== 'number' ||
      typeof d.direct !== 'boolean' || typeof d.inherited !== 'boolean' || typeof d.effective !== 'boolean' ||
      !Array.isArray(d.allowed_actions)) return { trustAvailable: false, reason: 'unavailable' }
  return {
    trustAvailable: true, workspaceId: d.workspace_id, revision: d.revision, direct: d.direct, inherited: d.inherited,
    ...(typeof d.inherited_from === 'string' ? { inheritedFrom: d.inherited_from } : {}),
    effective: d.effective, allowedActions: d.allowed_actions.filter((a): a is string => typeof a === 'string'),
  }
}

/** A 契约写回执解析（**real-form @A 卡 fcb45dcf handler 逐字**）：成功 =
 *  {v, workspace_id, revision, result:'granted'|'revoked', operation_id}（裁决①
 *  回执 echo；**无 direct/effective 字段**——显示态由回执后 status 回读取）；
 *  revision_conflict = {v, error:'revision_conflict', current_revision}；
 *  workspace_mismatch（A-T07 防换目录撞写）/invalid_request/storage_error =
 *  trust_error 族 fail-closed；CLI 死 = trust_unavailable。 */
export function parseTrustWrite(data: unknown): TrustWriteResult {
  if (typeof data !== 'object' || data === null) return { ok: false, error: 'trust_unavailable' }
  const d = data as Record<string, unknown>
  if (d.v === 1 && typeof d.workspace_id === 'string' && typeof d.revision === 'number' &&
      (d.result === 'granted' || d.result === 'revoked')) {
    return { ok: true, workspaceId: d.workspace_id, revision: d.revision, result: d.result }
  }
  if (d.v === 1 && d.error === 'revision_conflict') return { ok: false, error: 'revision_conflict' }
  if (d.v === 1 && d.error === 'workspace_mismatch') return { ok: false, error: 'workspace_mismatch' }
  return { ok: false, error: 'trust_error' }
}

/** trust CLI 命令（**real-form**：写输入 = argv flags --workspace-id/
 *  --expected-revision/--operation-id（A 卡 handler parseTrustArgs 形；cwd 经
 *  spawn cwd = 写键缺省面）。stdout JSON 优先于退出码（业务 error JSON rc0 形
 *  不论 exit 皆入解析）；坏 wire/非零退零 JSON = undefined（trust_unavailable
 *  语义，零伪造）。 */
export function trustCliCommand(cli: string, cwd: string, args: string[]): Promise<unknown> {
  return new Promise(resolve => {
    execFile(cli, ['permissions', 'trust', ...args, '--json', '--version-contract', '1'],
      { cwd, env: { ...process.env }, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 },
      (error, stdout) => {
        void error
        let parsed: unknown = undefined
        if (typeof stdout === 'string' && stdout.length > 0) {
          try { parsed = JSON.parse(stdout) } catch { /* 坏 wire = undefined。 */ }
        }
        resolve(parsed)
      })
  })
}

/** 真 CLI 适配（cliPath 宿主面；测试注入假 TrustCli）。写输入 = argv flags
 *  （real-form：--workspace-id/--expected-revision/--operation-id）。 */
export function createTrustCli(cli: string, versionProbe?: () => Promise<string | undefined>): TrustCli {
  return {
    async version() { return versionProbe?.() },
    async status(cwd) {
      const read = parseTrustStatus(await trustCliCommand(cli, cwd, ['status']))
      if (read.trustAvailable) return read
      // 降级显文 = 实际版本非未知（预注册 DEG 面「trustAvailable=false 版本显
      // 文」）：探针失败/缺席 → version 缺省（face 落「未知版本」容忍形）。
      let version: string | undefined
      try { version = await versionProbe?.() } catch { version = undefined }
      return version !== undefined ? { ...read, version } : read
    },
    async grant(cwd, input) {
      return parseTrustWrite(await trustCliCommand(cli, cwd, ['grant',
        '--workspace-id', input.workspaceId, '--expected-revision', String(input.expectedRevision), '--operation-id', input.operationId]))
    },
    async revoke(cwd, input) {
      return parseTrustWrite(await trustCliCommand(cli, cwd, ['revoke',
        '--workspace-id', input.workspaceId, '--expected-revision', String(input.expectedRevision), '--operation-id', input.operationId]))
    },
  }
}

interface DirIdentity { dev: number; ino: number }

/** 目录身份捕获（安全复审核 2/3：realpath 单判有 TOCTOU 缝——暂存时钉 dev+ino，
 *  每次消费前重比：链接换目标/同路径替换/删除皆身份失配 → selection_expired）。 */
function identityOf(dir: string): DirIdentity | undefined {
  try {
    const stat = statSync(dir)
    return { dev: stat.dev, ino: stat.ino }
  } catch { return undefined }
}

interface StashEntry {
  dir: string
  identity: DirIdentity
  source: string
  actor: string
  createdAt: number
  consumedBy?: string
  memo?: { operationId: string; response: unknown }
  inFlight?: Promise<{ ok: boolean; value?: { response: unknown; consumed: boolean } }>
}

/** 选择引用暂存（W1 §1）：短期（TTL 自暂存起算）、单次（成功消费；失败不消费）、
 *  绑定签发者与来源、绑定目录身份（dev+ino）；同 operationId 重试 = memo 重放
 *  （重复确认/重试零二次执行，review 条件 2）；并发同 ref = 单次执行共享。 */
export class TrustSelections {
  private entries = new Map<string, StashEntry>()

  constructor(private opts: { ttlMs?: number; now?: () => number } = {}) {}

  private expired(entry: StashEntry): boolean {
    return entry.createdAt + (this.opts.ttlMs ?? 5 * 60_000) < (this.opts.now ?? Date.now)()
  }

  stash(dir: string, source: string, actor: string): { ref: string; candidate: string } {
    const identity = identityOf(dir)
    if (identity === undefined) throw new Error('candidate directory unavailable')
    const ref = randomUUID()
    this.entries.set(ref, { dir, identity, source, actor, createdAt: (this.opts.now ?? Date.now)() })
    return { ref, candidate: dir }
  }

  /** 非消费读（对话框 status 展示；过期/异者/目录身份失配 = selection_expired）。 */
  view(ref: string, actor: string): { dir: string } | { error: 'selection_expired' } {
    const entry = this.entries.get(ref)
    if (!entry || entry.actor !== actor || this.expired(entry)) return { error: 'selection_expired' }
    const current = identityOf(entry.dir)
    if (current === undefined || current.dev !== entry.identity.dev || current.ino !== entry.identity.ino) {
      return { error: 'selection_expired' }
    }
    return { dir: entry.dir }
  }

  /** 引用受控执行：validate（不消费，含目录身份重比）→ 并发共享 → exec 成功
   *  才消费 + memo；exec 抛错 = 不消费（ref 保持可再用——「写失败允许改选仅
   *  打开」路径）。 */
  async run<T>(ref: string, actor: string, operationId: string,
    exec: (dir: string) => Promise<{ response: T; consumed: boolean }>): Promise<
      { consumed: true; response: T; replayed?: true } | { consumed: false; response: T } | { error: 'selection_expired' } | { error: 'exec_failed' }
    > {
    const entry = this.entries.get(ref)
    if (!entry || entry.actor !== actor || this.expired(entry)) return { error: 'selection_expired' }
    const current = identityOf(entry.dir)
    if (current === undefined || current.dev !== entry.identity.dev || current.ino !== entry.identity.ino) {
      return { error: 'selection_expired' }
    }
    if (entry.memo && entry.memo.operationId === operationId) {
      return { consumed: true, response: entry.memo.response as T, replayed: true }
    }
    if (entry.consumedBy !== undefined && entry.consumedBy !== operationId) return { error: 'selection_expired' }
    if (entry.inFlight) {
      const outcome = await entry.inFlight
      if (!outcome.ok || outcome.value === undefined) return { error: 'exec_failed' }
      return { consumed: outcome.value.consumed, response: outcome.value.response as T }
    }
    const inFlight = (async () => {
      try {
        const value = await exec(entry.dir)
        if (value.consumed) {
          entry.consumedBy = operationId
          entry.memo = { operationId, response: value.response }
        }
        return { ok: true, value: { response: value.response as unknown, consumed: value.consumed } }
      } catch {
        return { ok: false, value: undefined }
      }
    })()
    entry.inFlight = inFlight
    const outcome = await inFlight
    entry.inFlight = undefined
    if (!outcome.ok || outcome.value === undefined) return { error: 'exec_failed' }
    return { consumed: outcome.value.consumed, response: outcome.value.response as T }
  }
}

export interface ConfirmDeps {
  stash: TrustSelections
  cli: TrustCli
  /** 打开面：IPC 监督（projectActions）回裸 URL 字符串；{url} 形 = 既有 mock
   *  契约——confirmTrustOpen 归一为 {url}（对话框导航消费面）。 */
  switchProject: (dir: string) => Promise<string | { url: string }>
}

export interface ConfirmInput {
  ref: string
  actor: string
  decision: 'openOnly' | 'trustAndOpen'
  operationId: string
  /** 页面永不传路径（review 裁示 3b）——入参如有 path 一律忽略（断言面）。 */
  path?: unknown
}

/** IPC 裸 URL 字符串 → {url}（对话框 value.open?.url 消费形；字符串原样穿传 =
 *  零导航静默——run2 T02-a e2e 实勘）。 */
function asOpen(open: string | { url: string }): { url: string } {
  return typeof open === 'string' ? { url: open } : open
}

export type ConfirmResult = {
  trust?: { ok: true; workspaceId: string; revision: number; direct: boolean; effective: boolean } | { error: 'revision_conflict'; escalated: true } | { error: 'workspace_mismatch' } | { error: 'trust_unavailable'; version?: string } | { error: 'trust_error' }
  open: { url: string } | { error: 'not_opened' }
}

/** 确认流（W1 §1/§3）：信任写与打开分列反馈；目录身份重核在暂存层先行（失配 =
 *  selection_expired → 重选）；写失败不自动切换（ref 保持可改选仅打开）；
 *  revision_conflict 恰一轮重读再写（同 operationId），再冲突 = 上浮用户
 *  （escalated）；cwd 一律来自暂存引用（页面路径忽略）。 */
export async function confirmTrustOpen(deps: ConfirmDeps, input: ConfirmInput): Promise<ConfirmResult> {
  const outcome = await deps.stash.run(input.ref, input.actor, input.operationId, async dir => {
    if (input.decision === 'openOnly') {
      return { response: { trust: undefined, open: asOpen(await deps.switchProject(dir)) }, consumed: true }
    }
    const status = await deps.cli.status(dir)
    if (!status.trustAvailable) {
      return {
        response: { trust: { error: 'trust_unavailable', ...(status.version !== undefined ? { version: status.version } : {}) }, open: { error: 'not_opened' } },
        consumed: false,
      }
    }
    const grant = await grantWithOneReread(deps.cli, dir, status, input.operationId)
    if (!grant.ok) {
      return {
        response: {
          trust: grant.error === 'revision_conflict' ? { error: 'revision_conflict', escalated: true } : { error: grant.error },
          open: { error: 'not_opened' },
        },
        consumed: false,
      }
    }
    // 回执后真实配置根回读（工单 §3「成功后按执行进程真实配置根回读」）——
    // 显示态来源（A 卡写回执无 direct/effective 字段——裁决③族）。
    const after = await deps.cli.status(dir)
    if (!after.trustAvailable) {
      return { response: { trust: { error: 'trust_error' }, open: { error: 'not_opened' } }, consumed: false }
    }
    const open = asOpen(await deps.switchProject(dir))
    return {
      response: {
        trust: { ok: true, workspaceId: after.workspaceId, revision: after.revision, direct: after.direct, effective: after.effective },
        open,
      },
      consumed: true,
    }
  })
  if ('error' in outcome) throw new Error(`trust selection ${outcome.error}`)
  return outcome.response as ConfirmResult
}

/** grant + revision_conflict 恰一轮重读再写（同 operationId——CLI 幂等零二次变
 *  更）+ **workspace_id 恒等判**（安全复审核 TOCTOU 协议闭：status→grant ms 窗
 *  内目录被换 = CLI 按真实 cwd 归并键应答 → 与 status 键失配 → trust_error
 *  fail-closed。残窗记档：Node spawn 无 by-fd chdir，handle-relative 全闭合 =
 *  A 卡 CLI 契约项（workspace_id 绑定已在契约内）；长窗（pick→confirm）由
 *  dev+ino 身份重比闭。 */
async function grantWithOneReread(cli: TrustCli, dir: string, status: TrustStatus, operationId: string): Promise<TrustWriteResult> {
  const first = await cli.grant(dir, { workspaceId: status.workspaceId, expectedRevision: status.revision, operationId })
  if (!first.ok && first.error !== 'revision_conflict') return first
  if (first.ok && first.workspaceId !== status.workspaceId) return { ok: false, error: 'trust_error' }
  if (first.ok) return first
  const reread = await cli.status(dir)
  if (!reread.trustAvailable || reread.workspaceId !== status.workspaceId) return { ok: false, error: 'trust_error' }
  const second = await cli.grant(dir, { workspaceId: reread.workspaceId, expectedRevision: reread.revision, operationId })
  if (second.ok && second.workspaceId !== status.workspaceId) return { ok: false, error: 'trust_error' }
  return second
}
