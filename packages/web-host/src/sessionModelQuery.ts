/**
 * W-0139 卡 2：G2 会话持久态只读投影消费臂（0.1.159 起，工单 v0.3 改订形）。
 *
 * 消费面 = `permissions capabilities --json --version-contract 1 --session-id <uuid>`
 * additive `session` 块——session.model 透传零改写（披露门在引擎侧 resolveModelConfigQuery
 * 同源；P-T01 判据 = 投影为历史事实非 resume 期预测，禁猜测填充）。
 *
 * **rc0 wire 实读形（0.1.161 发布件活体探针 @隔离 HOME，非声明）**：
 * - session_not_found / invalid_request / read_failed = JSON error 字段 + exit 0
 *   （rc0 业务形；跨域并入 session_not_found——防存在性探针，零 scope_denied）。
 * - rc2 语法形 / rc1 内部形 = 非零退 → unavailable（fail-closed）。
 *
 * ListSessionsResult 行形无 model 字段（0.1.158↔0.1.161 逐字同实读）——本臂 =
 * G2 face 消费（F4 裁定③：列表 v1 不列 model，详情投影为主）。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import type { SpawnSeam } from './execution/upstream'

export type SessionModelResolution =
  | { status: 'resolved'; ref: string; source: string }
  | { status: 'unavailable'; reasonCode: string }

export type SessionModelQueryResult =
  | { state: 'ready'; model: SessionModelResolution | null; session: Record<string, unknown> | null }
  | { state: 'session_not_found' }
  | { state: 'invalidRequest' }
  | { state: 'readFailed' }
  | { state: 'unavailable' }

export interface SessionModelQueryOptions {
  /** CLI bin（缺省 'atlas' = 已发布面；launchCli --cli-path 纵深防同源注入）。 */
  cliPath?: string
  sessionId: string
  /** spawn seam（单测注入；缺省 = node:child_process.spawn 真体——upstream 同 pattern）。 */
  spawn?: SpawnSeam
  timeoutMs?: number
  /** 子进程 env（缺省 process.env——HOME/ATLAS_CONFIG_DIR 透传 = 引擎读真实会话转录）。 */
  env?: NodeJS.ProcessEnv
  /**
   * W-0139 卡 2 修形（F4 裁 A）：会话所属工作区定位缝（单测注入；缺省 =
   * locateSessionProjectDir 真体）。引擎 capabilities 按 cwd 派生 projects
   * 作用域（工作区隔离防探针安全特性）——spawn cwd 必须 = 会话本属工作区
   * （转录首行 cwd 字段可逆锚）。
   */
  locate?: (sessionId: string) => Promise<string | null>
  /** 引擎 cfg 根（缺省 = env.ATLAS_CONFIG_DIR ?? ~/.atlas——与 spawn env 同域）。 */
  configDir?: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * W-0139 卡 2 修形（F4 裁 A 五条件）：会话本属工作区定位。
 *
 * 条件①只读有界：readdir 列 `<configDir>` 下 projects 各子目录顶层、文件名字面匹配
 * `<uuid>.jsonl`，uuid 先验形校验防路径注入。条件②fail-closed：miss /
 * 异常命中（≠1）/ 转录读败 / cwd 字段缺席 → null（调用侧 session_not_found
 * 同形，禁猜）；异常命中附加 warn 日志。转录首行 `cwd` 字段 = 编码目录名
 * 的可逆锚（工作区真路径）。
 */
export async function locateSessionProjectDir(options: { sessionId: string; configDir: string }): Promise<string | null> {
  const { sessionId, configDir } = options
  if (!UUID.test(sessionId)) return null
  let projects: string
  try {
    projects = join(configDir, 'projects')
    const dirs = readdirSync(projects, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
    const hits: Array<{ dir: string; cwd: string | null }> = []
    for (const dir of dirs) {
      const jsonl = join(projects, dir, `${sessionId}.jsonl`)
      try {
        readFileSync(jsonl) // 存在性探针（只读；首行消费见下）
      } catch { continue }
      let cwd: string | null = null
      try {
        const first = JSON.parse(readFileSync(jsonl, { encoding: 'utf8', flag: 'r' }).split('\n', 1)[0] ?? '{}') as { cwd?: unknown }
        if (typeof first.cwd === 'string' && first.cwd.length > 0) cwd = first.cwd
      } catch { cwd = null }
      hits.push({ dir, cwd })
    }
    if (hits.length !== 1) {
      if (hits.length > 1) console.warn(`[sessionModelQuery] session ${sessionId} located in ${hits.length} projects (expected 1) — fail-closed`)
      return null
    }
    const cwd = hits[0]!.cwd
    if (cwd === null) {
      console.warn(`[sessionModelQuery] session ${sessionId} transcript missing cwd field — fail-closed`)
      return null
    }
    return cwd
  } catch {
    return null
  }
}

export function querySessionModel(options: SessionModelQueryOptions): Promise<SessionModelQueryResult> {
  const sessionId = options.sessionId
  // 宿主预验 fail-closed（引擎侧 invalid_request 同判；零 spawn 成本防穿越形）。
  if (!UUID.test(sessionId)) return Promise.resolve({ state: 'invalidRequest' })
  const command = options.cliPath ?? 'atlas'
  const timeoutMs = options.timeoutMs ?? 5000
  const env = options.env ?? process.env
  const locate = options.locate
    ?? (async (id: string) => locateSessionProjectDir({
      sessionId: id,
      configDir: options.configDir ?? (env.ATLAS_CONFIG_DIR || join(env.HOME ?? homedir(), '.atlas')),
    }))
  return (async () => {
    // 条件③：spawn cwd = 会话本属工作区（定位真体/注入缝统一入口）；
    // miss = session_not_found 同形（零 spawn——条件②fail-closed 禁猜）。
    let cwd: string | null = null
    try { cwd = await locate(sessionId) } catch { cwd = null }
    if (cwd === null) return { state: 'session_not_found' as const }
    return new Promise<SessionModelQueryResult>(resolve => {
      let settled = false
      const done = (r: SessionModelQueryResult) => { if (!settled) { settled = true; resolve(r) } }
      let child: ReturnType<SpawnSeam>
      try {
        child = (options.spawn ?? (spawn as unknown as SpawnSeam))(command,
          ['permissions', 'capabilities', '--json', '--version-contract', '1', '--session-id', sessionId],
          { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
      } catch { done({ state: 'unavailable' }); return }
      const timer = setTimeout(() => { child.kill('SIGKILL'); done({ state: 'unavailable' }) }, timeoutMs)
      const chunks: Buffer[] = []
      let bytes = 0
      child.stdout?.on?.('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > 128 * 1024) { clearTimeout(timer); child.kill('SIGKILL'); done({ state: 'unavailable' }); return }
        chunks.push(chunk)
      })
      child.stdout?.on?.('error', () => {})
      child.stdin?.on?.('error', () => {})
      child.stdin?.end?.()
      child.on('error', () => { clearTimeout(timer); done({ state: 'unavailable' }) })
      child.on('close', code => {
        clearTimeout(timer)
        try {
          if (code !== 0) throw new Error('non-zero exit (rc2/rc1 形)')
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as
            { v?: number; error?: string; session?: Record<string, unknown> | null }
          if (parsed?.v !== 1) throw new Error('wire v mismatch')
          if (typeof parsed.error === 'string') {
            if (parsed.error === 'session_not_found') return done({ state: 'session_not_found' })
            if (parsed.error === 'invalid_request') return done({ state: 'invalidRequest' })
            if (parsed.error === 'read_failed') return done({ state: 'readFailed' })
            throw new Error('error 闭集外')
          }
          const session = parsed.session ?? null
          const model = (session as { model?: SessionModelResolution | null } | null)?.model ?? null
          return done({ state: 'ready', model, session })
        } catch { done({ state: 'unavailable' }) }
      })
    })
  })()
}
