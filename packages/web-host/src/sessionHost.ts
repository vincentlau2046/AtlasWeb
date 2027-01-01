/**
 * AtlasWeb host session service (G1 skeleton).
 *
 * Wraps the upstream-published narrow readonly runtime
 * (`@atlaswork/atlascode/web-session-runtime`) behind an explicit,
 * fail-closed configuration seam:
 *
 * - scopes are always injected explicitly (scopeId ↔ storageDir mapping);
 *   there is NO default HOME fallback and no product-directory probing;
 * - lifecycle delegates to the runtime (start / close-idempotent /
 *   post-close reject); the host never restarts a closed runtime epoch;
 * - engine is optional: absent → upstream default carrier
 *   (`createDefaultReadonlySessionRuntime`, S0-R2 form A, 0.1.117+);
 *   explicit injection stays available for tests/replacement — AtlasWeb
 *   never hand-copies engine internals.
 *
 * Zero side effects at import: no fs reads beyond what Node module loading
 * itself requires, no env reads, no timers, no sockets.
 */
import {
  createDefaultReadonlySessionRuntime,
  createReadonlySessionRuntime,
  type ReadonlySessionEngine,
  type ReadonlySessionLimits,
  type ReadonlySessionRuntime,
  type ReadonlySessionScopes,
} from '@atlaswork/atlascode/web-session-runtime'
import {
  createGroup,
  deleteGroup,
  readDeletedSessionIds,
  readArchivedSessions,
  writeArchivedSession,
  readGroups,
  readPins,
  readTitleOverrides,
  renameGroup,
  setSessionGroup,
  writeDeletedSessionIds,
  writePin,
  writeTitleOverride,
} from './sessionSidecar.ts'
import { querySessionModel, type SessionModelQueryOptions } from './sessionModelQuery'

/** W-USE-2 T2：sidecar 错误面（host 预验 fail-closed；路由按 code 分态）。 */
function sidecarError(code: 'scopeDenied' | 'invalidRequest', message: string): Error {
  const error = new Error(message)
  ;(error as { code?: string }).code = code
  return error
}

export interface SessionHostOptions {
  productId: string
  scopes: ReadonlySessionScopes
  /** 可选：显式 engine 注入（上游注入缝）。缺省 = 上游默认载体（0.1.117+）。 */
  engine?: ReadonlySessionEngine
  limits?: ReadonlySessionLimits
  /** 测试注入缝：覆盖底层 runtime（生产路径恒用上游 published factory）。 */
  runtimeOverride?: ReadonlySessionRuntime
  /** W-0139 卡 2：G2 会话持久态只读投影消费臂配置（capabilities --session-id）。 */
  sessionModel?: Omit<SessionModelQueryOptions, 'sessionId'>
}

export interface SessionHost {
  readonly epoch: string
  readonly limits: ReadonlySessionRuntime['limits']
  start(): Promise<void>
  listSessions(request: { scopeId: string }, signal?: AbortSignal): ReturnType<ReadonlySessionRuntime['listSessions']>
  // F6-PAGE S2：可选分页键加性扩面（键在场语义——host 不注入默认值，
  // 无分页参时 request 零分页键；值域 clamp 是 carrier 域）。
  replaySession(request: { scopeId: string; sessionId: string; pageSize?: number; pageToken?: string }, signal?: AbortSignal): ReturnType<ReadonlySessionRuntime['replaySession']>
  followSession(request: { scopeId: string; sessionId: string; resumeCursor?: string }, signal?: AbortSignal): ReturnType<ReadonlySessionRuntime['followSession']>
  searchSessions(request: { scopeId: string; query: string }, signal?: AbortSignal): ReturnType<ReadonlySessionRuntime['searchSessions']>
  // W-USE-2 T2（S2/S3）：会话删除（tombstone sidecar）+ 重命名（titles
  // override sidecar）——引擎转录零触碰（数据主权 + --resume 兼容）；已删
  // id 的 replay/follow 仍可达（数据在，仅列表隐）。
  deleteSession(request: { scopeId: string; sessionId: string }): Promise<void>
  renameSession(request: { scopeId: string; sessionId: string; title: string }): Promise<void>
  /** W-0139 卡 2：G2 会话持久态只读投影（capabilities --session-id 委派；
   *  query 只读红线 = 引擎侧担保；跨域并入 session_not_found rc0 形）。 */
  sessionModel(request: { scopeId: string; sessionId: string }): Promise<import('./sessionModelQuery').SessionModelQueryResult>
  // W-SIDE-1 T1（工单 docs/2026-12-06-sidebar-pin-group-ticket.md §2）：侧栏
  // pin/group 状态投影 + 置顶写。pin/group 落 .atlasweb/ sidecar（引擎转录
  // 零触碰——§0-7 判例）；投影过滤以「当前可见会话集」为权威（外域/陈旧 id
  // 剥除零泄漏；空组仍返回——管理面可见，T2 并入 groups）。
  sidebarState(request: { scopeId: string }): Promise<{
    archives?: string[]
    pins: Array<{ sessionId: string; pinnedAt: string }>
    groups: Array<{ groupId: string; title: string; members: string[] }>
  }>
  archiveSession(request: { scopeId: string; sessionId: string; archived: boolean }): Promise<void>
  pinSession(request: { scopeId: string; sessionId: string; pinned: boolean }): Promise<void>
  // W-SIDE-1 T2：分组面（groups.json sidecar，工单 §2 钉）。单归属强执；
  // deleteGroup 缺组幂等零错（v1.1 必改 1）；帽 fail-closed（groups ≤ 50 /
  // 每组 members ≤ 200 / 标题 1-40 码点 → invalidRequest，路由映射 400）。
  createSessionGroup(request: { scopeId: string; title: string }): Promise<{ groupId: string }>
  renameSessionGroup(request: { scopeId: string; groupId: string; title: string }): Promise<void>
  deleteSessionGroup(request: { scopeId: string; groupId: string }): Promise<void>
  setSessionGroup(request: { scopeId: string; sessionId: string; groupId: string | null }): Promise<void>
  close(): Promise<void>
}

function validateScopes(scopes: ReadonlySessionScopes | undefined): ReadonlySessionScopes {
  if (!scopes || scopes.length === 0) {
    throw new Error('scopes must be explicitly injected; no default HOME fallback')
  }
  const seen = new Set<string>()
  for (const scope of scopes) {
    if (!scope.scopeId) {
      throw new Error('scope entry missing scopeId')
    }
    if (!scope.storageDir || !scope.storageDir.startsWith('/')) {
      throw new Error(`scope "${scope.scopeId}" storageDir must be an absolute path`)
    }
    if (seen.has(scope.scopeId)) {
      throw new Error(`duplicate scopeId "${scope.scopeId}"`)
    }
    seen.add(scope.scopeId)
  }
  return scopes
}

export function createSessionHost(options: SessionHostOptions): SessionHost {
  if (!options.productId) {
    throw new Error('productId is required')
  }
  const scopes = validateScopes(options.scopes)
  if (options.engine && typeof options.engine.loadTranscriptFull !== 'function') {
    throw new Error('injected engine must expose loadTranscriptFull')
  }

  // 0.1.117+：engine 真体随上游 bundle（S0-R2 形 A）——缺省走默认载体；
  // 显式注入缝保留给测试/替换。AtlasWeb 永不手抄 engine 内部。
  const runtime: ReadonlySessionRuntime = options.runtimeOverride ?? (options.engine
    ? createReadonlySessionRuntime({
        productId: options.productId,
        scopes,
        engine: options.engine,
        limits: options.limits,
      })
    : createDefaultReadonlySessionRuntime({
        productId: options.productId,
        scopes,
        limits: options.limits,
      }))

  // W-USE-2 T2：scopeId → 目录映射（sidecar 读写定位；映射面 = validateScopes
  // 产物，零二次探测）。
  const scopeDirs = new Map(scopes.map(scope => [scope.scopeId, scope.storageDir]))

  // W-USE-2 T2：list/search 投影后处理——tombstone 过滤（两面同裁）+ 标题
  // override（仅 list 行形有 title 域；search snippet 行零触碰）。
  // sidecar 零面（无删无改题）时零拷贝直返（热路径零额外分配）。
  const deletedIds = (scopeId: string): Set<string> | null => {
    const dir = scopeDirs.get(scopeId)
    if (dir === undefined) return null
    const deleted = readDeletedSessionIds(dir)
    return deleted.size > 0 ? deleted : null
  }
  const filterDeleted = <T extends { sessionId: string }>(scopeId: string, rows: T[]): T[] => {
    const deleted = deletedIds(scopeId)
    return deleted === null ? rows : rows.filter(row => !deleted.has(row.sessionId))
  }
  const withTitleOverrides = (scopeId: string, rows: Awaited<ReturnType<ReadonlySessionRuntime['listSessions']>>['sessions']): Awaited<ReturnType<ReadonlySessionRuntime['listSessions']>>['sessions'] => {
    const dir = scopeDirs.get(scopeId)
    if (dir === undefined) return rows
    const titles = readTitleOverrides(dir)
    if (titles.size === 0) return rows
    return rows.map(row => {
      const title = titles.get(row.sessionId)
      return title !== undefined ? { ...row, title } : row
    })
  }

  // 生命周期状态机（fail-closed，无双态竞态）：
  // - closed 是同步终态：一旦置位，任何 start 完成回调不得翻回 started；
  // - start 序列化：并发 start 共享同一个底层 start() promise；
  // - close 在启动在途时等待该 promise，再关底层 runtime（关终胜出）。
  let closed = false
  let started = false
  let pendingStart: Promise<void> | null = null

  const doStart = (): Promise<void> => {
    if (closed) return Promise.reject(new Error('closed'))
    if (started) return Promise.resolve()
    if (!pendingStart) {
      pendingStart = (async () => {
        await runtime.start()
        if (closed) {
          // 启动完成前已被 close：终态不被启动回调翻回 started；
          // 底层由 close 的等待路径负责关闭。
          return
        }
        started = true
      })().finally(() => {
        // 挂起标记随结算清空：失败且未 closed 时允许重试。
        pendingStart = null
      })
    }
    return pendingStart
  }

  return {
    epoch: runtime.epoch,
    limits: runtime.limits,
    async start(): Promise<void> {
      await doStart()
    },
    async listSessions(request, signal) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const result = await runtime.listSessions(request, signal)
      const filtered = withTitleOverrides(request.scopeId, filterDeleted(request.scopeId, result.sessions))
      return filtered === result.sessions ? result : { ...result, sessions: filtered }
    },
    async replaySession(request, signal) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      // W-USE-2 T2：已删 id 零拦截——数据在，仅列表隐（replay/follow 可达面）。
      return runtime.replaySession(request, signal)
    },
    async followSession(request, signal) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      return runtime.followSession(request, signal)
    },
    async searchSessions(request, signal) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const result = await runtime.searchSessions(request, signal)
      const results = filterDeleted(request.scopeId, result.results)
      return results === result.results ? result : { ...result, results }
    },
    async deleteSession(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      if (request.sessionId.length === 0) throw sidecarError('invalidRequest', 'sessionId must be non-empty')
      // tombstone 面：引擎转录零触碰（.atlasweb/ 命名空间内写）。
      writeDeletedSessionIds(dir, [request.sessionId])
      writeArchivedSession(dir, request.sessionId, false)
      // W-SIDE-1 T1：写时级联清 pin（幂等——未 pin id no-op；读时剥除为
      // 第二道保险，见 sidebarState）。
      writePin(dir, request.sessionId, false)
      // W-SIDE-1 T2：写时级联清 group membership（单归属 → 至多一组；
      // null 移出幂等——重复 delete 重放零错；读时剥除为第二道双保险）。
      setSessionGroup(dir, request.sessionId, null)
    },
    async renameSession(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      if (request.sessionId.length === 0) throw sidecarError('invalidRequest', 'sessionId must be non-empty')
      const title = request.title.trim()
      if ([...title].length < 1 || [...title].length > 200) {
        throw sidecarError('invalidRequest', 'title must be 1-200 code points')
      }
      // titles override 面：custom-title JSONL 行零触碰（v1.1 必改 1）。
      writeTitleOverride(dir, request.sessionId, title)
    },
    async sessionModel(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      // G2 消费臂委派（W-0139 卡 2 + 修形 F4 裁 A）：uuid 预验/工作区定位
      // （cwd 作用域语义）/spawn/rc0 分态全在 querySessionModel。env 域 =
      // 宿主进程 env（HOME/ATLAS_CONFIG_DIR 贯通——定位与引擎同 cfg 域）。
      return querySessionModel({
        sessionId: request.sessionId,
        cliPath: options.sessionModel?.cliPath,
        spawn: options.sessionModel?.spawn,
        timeoutMs: options.sessionModel?.timeoutMs,
        configDir: options.sessionModel?.configDir,
      })
    },
    async sidebarState(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      // 可见集 = 当前可见会话行 id 集（runtime 全量 list + tombstone 过滤，
      // 与 listSessions 投影同链）——pins/groups 引用的外域/陈旧 id 读时
      // 剥除（零泄漏零渲染，工单 §2 投影过滤钉）；空组 T2 并入（管理面可见）。
      const result = await runtime.listSessions({ scopeId: request.scopeId }, undefined)
      const visible = new Set(filterDeleted(request.scopeId, result.sessions).map(row => row.sessionId))
      const pins = [...readPins(dir).entries()]
        .filter(([sessionId]) => visible.has(sessionId))
        .map(([sessionId, pinnedAt]) => ({ sessionId, pinnedAt }))
      // W-SIDE-1 T2：groups 投影——members 外域/陈旧 id 读时剥除（零泄漏零
      // 渲染）；空组保留（管理面可见——删空组是用户显式动作，非投影职责）；
      // 数组序 = 创建序 = 展示序（sidecar 读面原样）。
      const groups = readGroups(dir).map(group => ({
        ...group,
        members: group.members.filter(member => visible.has(member)),
      }))
      const archives = [...readArchivedSessions(dir)].filter(id => visible.has(id))
      return { pins, groups, ...(archives.length ? { archives } : {}) }
    },
    async archiveSession(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      const result = await runtime.listSessions({ scopeId: request.scopeId })
      if (!filterDeleted(request.scopeId, result.sessions).some(row => row.sessionId === request.sessionId)) {
        throw sidecarError('invalidRequest', 'session unavailable')
      }
      writeArchivedSession(dir, request.sessionId, request.archived)
    },
    async pinSession(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      if (request.sessionId.length === 0) throw sidecarError('invalidRequest', 'sessionId must be non-empty')
      // pin 写面（帽 500 fail-closed 由 sidecar 抛 invalidRequest，路由映射 400）。
      writePin(dir, request.sessionId, request.pinned)
    },
    async createSessionGroup(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      // trim 归 host（renameSession 先例）；码点界/帽 fail-closed 由 sidecar
      // 抛 invalidRequest（路由映射 400）。
      return createGroup(dir, request.title.trim())
    },
    async renameSessionGroup(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      renameGroup(dir, request.groupId, request.title.trim()) // 缺组 → invalidRequest
    },
    async deleteSessionGroup(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      deleteGroup(dir, request.groupId) // 缺组幂等零错（v1.1 必改 1）
    },
    async setSessionGroup(request) {
      if (closed) throw new Error('closed')
      if (!started) throw new Error('not started')
      const dir = scopeDirs.get(request.scopeId)
      if (dir === undefined) throw sidecarError('scopeDenied', 'scope denied')
      if (request.sessionId.length === 0) throw sidecarError('invalidRequest', 'sessionId must be non-empty')
      setSessionGroup(dir, request.sessionId, request.groupId)
    },
    async close(): Promise<void> {
      if (closed) return
      closed = true // 同步终态占位：随后到达的 start 一律拒 closed
      if (pendingStart) {
        await pendingStart.catch(() => {})
        pendingStart = null
      }
      started = false
      await runtime.close()
    },
  }
}
