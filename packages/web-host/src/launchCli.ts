import { createProviderSettings } from './execution/providerSettings'
import { createMcpPanel } from './execution/mcpPanel'
import { createCliGateway } from './execution/cliGateway'
import { PermissionStateStore } from './execution/permissionState'
/**
 * Host 启动入口（E2E seam，裁定 ③）。
 *
 * 用法（bun 直跑 TS，零构建步）：
 *   bun packages/web-host/src/launchCli.ts \
 *     --port 0 \
 *     --secret <>=16B> \
 *     [--secret-file </path/to/0600-file>] \
 *     --scope main=/path/to/sessions [--scope work=/path2 ...] \
 *     [--static /path/to/atlasweb-dist] \
 *     [--host <ip|localhost>] \
 *     [--follow-slow-consumer-ms 30000]
 *
 * --host（W-USE-1 格 4）：绑定地址 + fence 允许 Host 集合扩展（{loopback
 * 族, 该精确值}——显式配置才扩，缺省 127.0.0.1 零变）。仅字面 IP/localhost
 * （非 IP 主机名拒收，防 DNS rebinding 面）；unspecified 地址（0.0.0.0/::
 * 及 IPv4-mapped 全零族——v6 经 WHATWG 序列化规范化后判定，非规范拼写
 * 长形/hex/dotted 同拦）拒收——bind 成功但 Host 头永不匹配 = 全 403 新死路，
 * 请指定具体 IP。IPv6 双形归一（[x] ≡ x）+ v6 规范压缩形归一（配置侧长形
 * 入、浏览器规范形比）。
 *
 * 安全显文：非 loopback 绑定 = HTTP 明文 bearer token/cookie 可经网络嗅探，
 * 生产建议 SSH 隧道或反代 TLS 终结（S0 loopback trust fence 扩展的随件告知）。
 *
 * --static：可选 UI 静态面（如 node_modules/@atlasharness/atlasweb/dist）
 * ——同源组装（UI + API 一端口一条命令，反代拼装缺口的收口形）。缺省 =
 * 纯 API host（行为零变化）。
 *
 * 就绪协议：stdout 恰一行 JSON `{"ready":true,"port":<n>,"token":"<launch-token>"}`
 * ——token 为单次 launch token，客户端经 GET /auth/redeem?token= 兑换
 * session cookie（父进程/E2E 零直造 cookie）。SIGTERM/SIGINT → 优雅关闭
 * （server.close + sessionHost.close）后退出 0。
 *
 * fail-closed：secret 缺失/过短、scope 缺失或格式错、storageDir 非绝对路径
 * → 非零退出，零部分启动。
 *
 * --secret-file（W-USE-1 格 2）：0600 + 内容 ≥16 的持久 secret 文件——
 * HMAC 签名密钥跨重启存活 = 已登录 cookie 跨重启（launch token 面不动：
 * 内存 Set 进程生命周期，重启必作废，新 token 经重启就绪行重取）。与
 * --secret 互斥；缺省即弃 randomBytes 形零变。
 */
import { createSessionHost, type SessionHost } from './sessionHost'
import { createLaunchAuth } from './auth'
import { createHttpHost } from './httpHost'
import { checkCli } from './execution/cliHealth'
import { readTaskList } from './execution/taskListProbe'
import { createTask, updateTask } from './execution/taskWriteProbe'
import { listTaskExecutions, queryTaskExecution } from './execution/taskExecutionQuery'
import { createTrustCli, TrustSelections, type TrustSurface } from './trustSelection'
import { controlFilePath, readControlFile, removeControlFile, writeControlFile } from './controlSidecar'
import { createExecutionUpstream } from './execution/upstream'
import { createWorkspaceAuthorizer } from './execution/workspaceAuth'
import { probe as probeForkTargetInDomain, sanitizeWorkspacePath } from './execution/forkTargetProbe'
import { readDeletedSessionIds } from './sessionSidecar'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync, unlinkSync } from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { isIP } from 'node:net'

interface CliArgs {
  port: number
  /** 可选：显式 secret（仅测试用——argv 经 /proc/cmdline 世界可读，CWE-214）。缺省 = 进程内 randomBytes(32) 即弃 secret。 */
  secret?: string
  /** 可选：--secret-file 路径（W-USE-1 格 2）；解析期读入 secretFileContent。 */
  secretFile?: string
  /** --secret-file 内容（parseArgs fail-closed 校验后置入；main 消费）。 */
  secretFileContent?: string
  scopes: Array<{ scopeId: string; storageDir: string }>
  followSlowConsumerMs?: number
  sessionTtlMs?: number
  /** 可选：UI 静态面目录（同源组装，httpHost.staticDir）。 */
  staticDir?: string
  /** 执行能力开关（B 附表 §1，默认 off——缺省零构造零路由）。 */
  execution: boolean
  /** 逐工作区授权绑定 id=dir（仅 --execution 下必填 ≥1）。 */
  workspaces: Array<{ workspaceId: string; dir: string }>
  /** actorId 真源（F2 fail-closed：--execution 下必填非空）。 */
  actorId?: string
  /** W-USE-1 格 4：--host 绑定地址（裸形；[x] 归一为 x）。缺省 127.0.0.1 零变。 */
  host?: string
  /** W-WEB-1 AW-T1 ③：引擎 CLI 路径（裸名 PATH 查找 | 绝对路径；透传 upstream）。 */
  cliPath?: string
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { port: 0, scopes: [], execution: false, workspaces: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a === '--port') args.port = Number(argv[++i] ?? '')
    else if (a === '--secret') args.secret = argv[++i] ?? ''
    else if (a === '--secret-file') args.secretFile = argv[++i] ?? ''
    else if (a === '--host') args.host = argv[++i] ?? ''
    else if (a === '--scope') {
      const spec = argv[++i] ?? ''
      const eq = spec.indexOf('=')
      if (eq <= 0) throw new Error(`--scope expects id=dir, got "${spec}"`)
      args.scopes.push({ scopeId: spec.slice(0, eq), storageDir: spec.slice(eq + 1) })
    } else if (a === '--follow-slow-consumer-ms') args.followSlowConsumerMs = Number(argv[++i] ?? '')
    else if (a === '--session-ttl-ms') args.sessionTtlMs = Number(argv[++i] ?? '')
    else if (a === '--static') args.staticDir = argv[++i] ?? ''
    else if (a === '--execution') args.execution = true
    else if (a === '--workspace') {
      const spec = argv[++i] ?? ''
      const eq = spec.indexOf('=')
      if (eq <= 0) throw new Error(`--workspace expects id=dir, got "${spec}"`)
      args.workspaces.push({ workspaceId: spec.slice(0, eq), dir: spec.slice(eq + 1) })
    } else if (a === '--actor-id') args.actorId = argv[++i] ?? ''
    else if (a === '--cli-path') args.cliPath = argv[++i] ?? ''
    else throw new Error(`unknown argument: ${a}`)
  }
  if (args.secret !== undefined && args.secret.length < 16) throw new Error('--secret (if given) must be >=16 bytes')
  // W-USE-1 格 2（②a 持久 secret 选项）：--secret-file = HMAC 签名密钥持久
  // 化（cookie 跨重启存活；token 面不动——auth.ts unredeemed 系内存 Set，
  // 进程生命周期绑定，重启必作废与 secret 持久无关）。fail-closed 家族：
  // 与 --secret 互斥 / 文件存在 + regular file / 0600 校验（CWE-214 同族：
  // secret 文件世界可读 = 持久化收益反转）/ 内容 ≥16（content.length<16 拒
  // ——≥16B 满足向自动成立，与 auth.ts:61 同判据防双错误面）。缺省即弃
  // randomBytes 形零变（未给本参时行为逐字同 0.1.4）。
  if (args.secret !== undefined && args.secretFile !== undefined) {
    throw new Error('--secret and --secret-file are mutually exclusive')
  }
  if (args.secretFile !== undefined) {
    if (!existsSync(args.secretFile)) {
      throw new Error(`--secret-file: file does not exist: ${args.secretFile}`)
    }
    const st = statSync(args.secretFile)
    if (!st.isFile()) {
      throw new Error(`--secret-file: not a regular file: ${args.secretFile}`)
    }
    if ((st.mode & 0o777) !== 0o600) {
      throw new Error(`--secret-file: must have 0600 permissions (got ${(st.mode & 0o777).toString(8).padStart(4, '0')}): ${args.secretFile}`)
    }
    const content = readFileSync(args.secretFile, 'utf8')
    if (content.length < 16) {
      throw new Error(`--secret-file: content must be >=16 bytes (got ${content.length} chars): ${args.secretFile}`)
    }
    args.secretFileContent = content
  }
  // W-USE-1 格 4：--host fail-closed 三则（校验先于 listen = 零部分启动）。
  // 仅字面 IP/localhost（非 IP 主机名拒收，防 DNS rebinding 面扩大）；
  // unspecified（0.0.0.0/::）拒收——bind 成功但 Host 头永不等于 0.0.0.0
  // → 全 403 新死路，可用性波不造新死路（报错提示「请指定具体 IP」）。
  if (args.host !== undefined) {
    if (args.host.startsWith('[') && args.host.endsWith(']')) {
      args.host = args.host.slice(1, -1) // IPv6 [x]/x 双形归一（bare 形）
    }
    if (args.host !== 'localhost' && isIP(args.host) === 0) {
      throw new Error(`--host: only a literal IP or localhost is allowed (got "${args.host}") — non-IP hostnames are rejected to prevent DNS rebinding`)
    }
    // v6 规范化（F4 审视发现 1 折入，V2 尾）：isIP 只验形不归一——长形全零
    // （0:0:0:0:0:0:0:0 ≠ '::'）与 IPv4-mapped 全零（::ffff:0.0.0.0 dotted /
    // 0:0:0:0:0:ffff:0:0 hex）等非规范拼写绕过字面 unspecified 判定 → bind
    // 全接口 + Host 头永不匹配 = 规则本要拦的新死路；长形合法 v6 与浏览器
    // Host 规范压缩形字面不等 = fence 全 403 死路。WHATWG 序列化取规范形
    // （实测：长形全零/::0.0.0.0 → '::'；::ffff:0.0.0.0 与 hex 形同坍缩
    // '::ffff:0:0'；2001:0db8:0005:: → '2001:db8:5::'），unspecified 判定与
    // fence 允许集比较均在规范形上。v4/localhost 不入此支（逐字零变）；
    // h 已验 isIP=6（hex/colon/dot 字符族，无 URL 元字符注入面）；isIP=6 形
    // 入 URL 不抛（抛出也是 fatal 非零退出，fail-closed 向）。
    if (isIP(args.host) === 6) {
      args.host = new URL(`http://[${args.host}]/`).hostname.replace(/^\[|\]$/g, '')
    }
    if (args.host === '0.0.0.0' || args.host === '::' || args.host === '::ffff:0:0') {
      throw new Error(`--host: unspecified address "${args.host}" can never match a Host header (bind would succeed but every request 403s) — 请指定具体 IP`)
    }
  }
  if (!Number.isInteger(args.port) || args.port < 0 || args.port > 65535) throw new Error('--port invalid')
  // W-WEB-1 AW-T1 ③ --cli-path 纵深防：含分隔符 ∧ 非绝对 = PATH 混淆/相对
  // 逃逸面（'foo/bar' 相对 cwd 解析随启动目录漂移）→ 硬错非零退。合法形 =
  // 裸名（PATH 查找，缺省 'atlas' 同族）或绝对路径（AC /webui spawn 面传
  // 引擎二进绝对路径，工单 §2 argv 契约）。
  if (args.cliPath !== undefined && args.cliPath.includes('/') && !args.cliPath.startsWith('/')) {
    throw new Error(`--cli-path: must be a bare command name or an absolute path (got "${args.cliPath}")`)
  }
  // 数值参数 fail-closed（e2e 发现④）：NaN/Infinity 不得静默入
  // createLaunchAuth（ttl 行为未定义）/ pump 超时（setTimeout(NaN) 即触发
  // = 每条 follow 流被立刻强断）。
  if (args.sessionTtlMs !== undefined && (!Number.isFinite(args.sessionTtlMs) || args.sessionTtlMs <= 0)) {
    throw new Error('--session-ttl-ms must be a positive finite number')
  }
  if (args.followSlowConsumerMs !== undefined && (!Number.isFinite(args.followSlowConsumerMs) || args.followSlowConsumerMs <= 0)) {
    throw new Error('--follow-slow-consumer-ms must be a positive finite number')
  }
  if (args.scopes.length === 0) throw new Error('at least one --scope id=dir required')
  if (args.staticDir !== undefined && !isAbsolute(args.staticDir)) throw new Error('--static must be an absolute path')
  // 执行能力（B 附表 §1，默认 off）：显式开启才要求配套（fail-closed：
  // workspace 绑定 ≥1 + actorId 非空——F2 web 车道零 ambient）。
  if (args.execution) {
    if (args.workspaces.length === 0) throw new Error('--execution requires at least one --workspace id=dir')
    if (typeof args.actorId !== 'string' || args.actorId.length === 0) {
      throw new Error('--execution requires --actor-id (web lane fail-closed, F2) — ambient fallback is CLI-lane only')
    }
  } else if (args.workspaces.length > 0 || (args.actorId !== undefined && args.actorId.length > 0)) {
    throw new Error('--workspace/--actor-id only valid together with --execution')
  }
  // W-FC-2 修形 1（格 1/2，fail-closed 家族）：--workspace dir 存在性启动期
  // 校验——缺席或 file 形（存在但非目录）显性 throw（message 显性
  // workspaceId + dir 逐字），禁静默接受（消费面懒校验会把失败后置到运行期
  // ENOENT）。statSync 跟随 symlink：指向存在目录的 symlink 合法入（格 1
  // 零回归腿，existsSync + isDirectory 双真自然覆盖，对照 --static
  // httpHost.ts 同形先例）。置位在 execution 配套检查之后：:87/:92 先报错
  // 面与顺序保持（格 3——空 workspaces 时本循环空转，先报错面与校验置位
  // 无关；多 workspace 混合首错抛即停）。
  for (const { workspaceId, dir } of args.workspaces) {
    if (!existsSync(dir)) {
      throw new Error(`--workspace ${workspaceId}: directory does not exist: ${dir}`)
    }
    if (!statSync(dir).isDirectory()) {
      throw new Error(`--workspace ${workspaceId}: not a directory: ${dir}`)
    }
  }
  return args
}

/** --version 版本真源：import.meta.url 邻接 package.json（打包面 = 发布
 * manifest；dev = 包 manifest 0.0.0——gate 断言形状不断言值，工单 §3）。 */
function readVersion(): string {
  const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8')
  const parsed = JSON.parse(raw) as { version?: unknown }
  if (typeof parsed.version !== 'string' || parsed.version.length === 0) {
    throw new Error('package.json version field missing or empty')
  }
  return parsed.version
}

export async function main(argv: string[]): Promise<void> {
  // W-WEB-1 AW-T1 ③ --version：main 顶判定（parseArgs 之前）——npmEntry 面
  // 追加 --static <dist> 后 argv[0] 仍为 --version，版本查询先于一切参数
  // 校验（否则安装面 --version 永不可达）。语义钉 = stdout 恰一行 semver，
  // 零服务启动零诊断输出。
  if (argv[0] === '--version') {
    process.stdout.write(`${readVersion()}\n`)
    return
  }
  const args = parseArgs(argv)
  const sessionHost: SessionHost = createSessionHost({
    productId: 'atlascode',
    scopes: args.scopes,
  })
  const auth = createLaunchAuth({
    // CWE-214：缺省即弃 secret（randomBytes 32B，仅存进程内）；--secret 形态
    // 仅供测试复现，勿在生产使用（/proc/cmdline 世界可读）。--secret-file
    // （W-USE-1 格 2）= 0600 文件持久 secret（cookie 跨重启；token 面不动）。
    secret: args.secret ?? args.secretFileContent ?? randomBytes(32).toString('base64url'),
    ...(args.sessionTtlMs !== undefined ? { sessionTtlMs: args.sessionTtlMs } : {}),
  })
  // 执行能力装配（B 附表 §1，默认 off——args.execution=false 时零构造，
  // E1 引擎零启动语义）。单接触点：装配面只 import upstream 薄适配。
  const personal = process.env.ATLASWEB_PERSONAL === '1' && !!process.send && !args.host
  let execution: Parameters<typeof createHttpHost>[0]['execution'] | undefined
  if (args.execution) {
    const workspaceAuth = createWorkspaceAuthorizer()
    for (const { workspaceId, dir } of args.workspaces) workspaceAuth.grantWorkspace(workspaceId, dir)
    const deliveryStorage = args.scopes.find(s => s.scopeId === 'main')?.storageDir
    // W-0144 CE2 卡 4 前置：任务执行意图表（顶层单源——upstream 读面 take +
    // routes 写面 setIntent 双面共享；一次性消费 = 下一回合绑定）。
    const taskExecutionIntents = new Map<string, { taskId: string; expectedRevision: number }>()
    const upstream = createExecutionUpstream({
      deliveryStorage,
      actorId: () => args.actorId!,
      workspaceDir: (id) => workspaceAuth.workspaceDir(id),
      // W-WEB-1 AW-T1 ③：--cli-path 透传（runner/creator 双 spawn 面）。
      ...(args.cliPath !== undefined ? { cliPath: args.cliPath } : {}),
      // W-0144 CE2：意图读面（take 语义——runner spawn 前取走一次性）。
      taskExecutionFor: (sessionId) => {
        const intent = taskExecutionIntents.get(sessionId)
        if (intent !== undefined) taskExecutionIntents.delete(sessionId)
        return intent
      },
    })
    execution = {
      upstream,
      // W2-T2 宿主 revision 授权态（fail-closed 接线——安全复审 2026-12-21：
      // 未接线 bypass = fail-open 禁形）。cfgDir 同 trust CLI 派生面
      //（ATLAS_CONFIG_DIR ?? ~/.atlas——personal 实例 = paths.cfgDir env）。
      permissionState: new PermissionStateStore(process.env.ATLAS_CONFIG_DIR ?? join(process.env.HOME ?? '', '.atlas')),
      actorId: () => args.actorId!,
      mcpPanel: createMcpPanel(args.cliPath),
      cliGateway: createCliGateway(args.cliPath),
      providerSettings: createProviderSettings(args.cliPath, personal && process.env.HOME ? join(process.env.HOME, '.atlas') : undefined),
      workspaceAuth,
      // W-0144 CE2 卡 4 前置：意图写面（同源 Map——POST task-execution-launch
      // 域检+形校验后 setIntent；下一回合 take 消费一次性）。
      taskExecutionLaunch: {
        setIntent: (sessionId: string, taskId: string, expectedRevision: number) => { taskExecutionIntents.set(sessionId, { taskId, expectedRevision }) },
      },
      deliveryStorage,
      // W-DLV-1 T1 L8 裁定（引擎 `-p --resume <miss> --fork-session` 实勘
      // 容忍 miss = 200 假派生，fence 收 host 侧）+ W-MAINT-1 T3 域化
      // （工单 v1.4 @8a8c9a2）：store-membership 判据（listSessions 平铺
      // 扫描，§0#19——scope 叶全局可见零 ws 域界）退役，换 host 布局探针：
      // - storageRoot = dirname(scope 'main' storageDir)（v1.3 勘正：live
      //   scopeDir ≡ projects根/sanitize(ws) 叶，leaf 唯一可行 scope 形）；
      //   零 env 复制（configDirName 字面不落 host）。
      // - parity 自证钉前置：basename(scopeDir) ∈ {sanitize(realpath(ws)),
      //   sanitize(raw ws)}（与探针体同候选集）不符 → false（部署形漂移
      //   fail-closed 显形，非静默 miss）。
      // - deletedIds 经 readDeletedSessionIds（tombstone 否判前置，审计
      //   必改 1 裁定 (a)——UI 列表 = 派生源权威；读取异常 → false，空集
      //   语义禁）。
      // - fail-closed 全向：realpath 抛 / 任何异常 → false（= 400）。
      //   误杀方向 = 合法 fork 拒（可见即时），非放行。
      forkTargetInDomain: async (workspaceId, sessionId) => {
        try {
          const wsDir = workspaceAuth.workspaceDir(workspaceId)
          if (wsDir === undefined) return false
          const mainScope = args.scopes.find(s => s.scopeId === 'main')
          if (mainScope === undefined) return false
          let real: string
          try {
            real = realpathSync(wsDir)
          } catch {
            return false
          }
          const domainLeaves = new Set([real, wsDir].map(c => sanitizeWorkspacePath(c)))
          if (!domainLeaves.has(basename(mainScope.storageDir))) return false
          let deletedIds: Set<string>
          try {
            deletedIds = readDeletedSessionIds(mainScope.storageDir)
          } catch {
            return false
          }
          return probeForkTargetInDomain({
            storageRoot: dirname(mainScope.storageDir),
            workspaceDir: wsDir,
            sessionId,
            deletedIds,
          })
        } catch {
          return false
        }
      },
    }
  }
  // W-WEB-1 AW-T1：controlToken（/webui 复用链钥匙，工单 §1/§2）——实例寿命
  // 即弃（randomBytes 32B base64url，重启轮换）；never log、never 走 ready 线
  // （ready 行单次 launch token 已是敏感面，controlToken 再入 = 双凭据同行）。
  // 分发面 = control.json 0600 落盘（写面见 controlSidecar；AC 侧按 §2 直读）。
  const controlToken = randomBytes(32).toString('base64url')
  if (personal) {
    delete process.env.ATLASWEB_PERSONAL
    process.once('disconnect', () => process.kill(process.pid, 'SIGTERM'))
  }
  // W1 目录选择与信任（04 工单 v1.3）：选择引用暂存（纯宿主态，TTL 5min 自
  // 暂存起算）+ A 契约 trust 命令消费面（cliPath 同引擎面——sample-contract
  // 形，A 卡 0.1.157 落地后 real-form；缺接口 = 降级显文零伪造）。
  const trustCommand = args.cliPath ?? 'atlas'
  const trust: TrustSurface = {
    stash: new TrustSelections(),
    cli: createTrustCli(trustCommand, async () => (await checkCli(trustCommand)).version),
  }
  const server = createHttpHost({
    sessionHost,
    personal,
    auth,
    controlToken,
    trust,
    ...(args.followSlowConsumerMs !== undefined ? { followSlowConsumerMs: args.followSlowConsumerMs } : {}),
    ...(args.staticDir !== undefined ? { staticDir: args.staticDir } : {}),
    ...(args.host !== undefined ? { allowedExtraHost: args.host } : {}),
    ...(execution !== undefined ? { execution } : {}),
    // W-0141 卡 1：项目列读 face（cli 由闭包绑 = --cli-path 同源——upstream/
    // trustCommand 族；--cwd 由消费面传 workspaceDir）。
    ...(execution !== undefined ? { taskListProbe: { readTaskList: (cwd: string) => readTaskList(args.cliPath ?? 'atlas', cwd) } } : {}),
    // W-0142 卡 1（W42b）：项目任务写 face（cli 由闭包绑 = --cli-path 同源；
    // --cwd 由消费面传 workspaceDir；input 白名单闭集校验归适配器）。
    ...(execution !== undefined ? {
      taskWrite: {
        createTask: (dir: string, input: unknown) => createTask(args.cliPath ?? 'atlas', dir, input as never),
        updateTask: (dir: string, input: unknown) => updateTask(args.cliPath ?? 'atlas', dir, input as never),
      },
    } : {}),
    // W-0144 CE2 卡 3：执行记录查询 face（cli 由闭包绑 = --cli-path 同源；
    // --cwd 由消费面传 workspaceDir——列键单源在引擎，宿主禁自推导）。
    ...(execution !== undefined ? {
      taskExecutionQuery: {
        listExecutions: (cwd: string) => listTaskExecutions(args.cliPath ?? 'atlas', cwd),
        getExecution: (cwd: string, executionId: string) => queryTaskExecution(args.cliPath ?? 'atlas', cwd, executionId),
      },
    } : {}),
  })
  if (personal) {
    process.on('message', (msg: { mint?: string; readActivity?: string }) => {
      if (msg?.mint) process.send?.({ id: msg.mint, token: auth.issueLaunchToken() })
      if (!msg?.readActivity) return
      const id = msg.readActivity
      void server.readProjectActivity().then(
        sessions => { if (process.connected) process.send?.({ id, sessions }) },
        () => { if (process.connected) process.send?.({ id }) },
      )
    })
  }
  await sessionHost.start()
  await new Promise<void>(resolve => server.listen(args.port, args.host ?? '127.0.0.1', resolve))
  const addr = server.address()
  const port = typeof addr === 'object' && addr !== null ? addr.port : args.port
  // W-MAINT-1 T4（工单 v1.2 §2 T4）：写环前置启动清障——前实例崩溃/强杀
  // 滞留的 control.json（观察① (c) 收账形）在写环前单扫一次：解析成功 ∧
  // pid 数值 ∧ pid ≠ self ∧ 进程已死（process.kill(pid,0) ESRCH 判形）→
  // unlink best-effort + stderr 单行。EPERM = kill 可达但无权（活他权），
  // 与 live 同判形不删；其余异常入外层 fail-open。零 timer——仅启动一次
  // 扫；任何异常保文件继续启动（写环随后 steal/discard 自愈，消费方
  // dead-pid fail-open 分支兜底不变）。
  for (const scope of args.scopes) {
    try {
      const existing = readControlFile(scope.storageDir)
      const pid = existing?.pid
      if (existing === null || pid === undefined || !Number.isInteger(pid) || pid === process.pid) continue
      let alive = true
      try {
        process.kill(pid, 0)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code === 'ESRCH') alive = false
        else if (code !== 'EPERM') throw error
      }
      if (alive) continue
      unlinkSync(controlFilePath(scope.storageDir))
      process.stderr.write(`controlSidecar: stale control.json removed (scope ${scope.scopeId}, pid ${pid})\n`)
    } catch {
      // fail-open：清障任何异常 = 保文件继续启动（非死证不删语义的同侧）。
    }
  }
  // W-WEB-1 AW-T1 启动写：每 scope 一份 control.json（同 token），写毕先于
  // ready 行——父进程读 ready 即可消费文件（§2 带序钉，零额外等待）。fail-open：
  // 写败不拖垮主面（host 照常服出；/webui 复用降级 spawn 分支，工单既设哲学）。
  const startedAt = new Date().toISOString()
  for (const scope of args.scopes) {
    try {
      writeControlFile(scope.storageDir, {
        port,
        host: args.host ?? '127.0.0.1',
        controlToken,
        pid: process.pid,
        startedAt,
      })
    } catch (error) {
      process.stderr.write(`controlSidecar: control.json write failed for scope ${scope.scopeId}: ${(error as Error).message}\n`)
    }
  }
  const token = auth.issueLaunchToken()
  // 就绪协议：恰一行 JSON（其余诊断走 stderr）；host 字段 additive（格 4）
  process.stdout.write(`${JSON.stringify({ ready: true, port, token, host: args.host ?? '127.0.0.1' })}\n`)

  let closing = false
  const shutdown = (signal: string): void => {
    if (closing) return
    closing = true
    process.stderr.write(`[${signal}] shutting down\n`)
    void (async () => {
      // 关闭序（e2e 发现①）：先关 sessionHost → 活跃订阅终止 → SSE 泵
      // 自然终流断连 → server.close 可完成；closeAllConnections 兜底
      // （残存空闲连接强拆）。server.close 先行会永等 SSE 连接 → 挂死。
      const closeWithTimeout = (p: Promise<void>, ms: number): Promise<void> =>
        Promise.race([p, new Promise<void>(r => setTimeout(r, ms))])
      // W-DLV-1 T3 收尸 rider 首步：活引擎组杀（TERM→宽限→KILL，detached
      // 独立组——C 先验实勘引擎零自收口契约，孤儿跑完整回合）。先杀后关：
      // sessionHost/server 关停窗内引擎零孤儿。
      if (execution?.upstream !== undefined) {
        await closeWithTimeout(Promise.resolve(execution.upstream.reapAll()), 5000)
      }
      await closeWithTimeout(sessionHost.close(), 2000)
      server.closeAllConnections?.()
      await closeWithTimeout(new Promise<void>(resolve => server.close(() => resolve())), 2000)
      // W-WEB-1 AW-T1 关停删：pid 自证（异 pid 文件原路归还——多实例互删防，
      // v1.1 建议 6）；删败不拖关停（孤儿文件 fail-open：AC 消费方 pid 存活
      // 探测分支兜）。
      for (const scope of args.scopes) {
        try {
          removeControlFile(scope.storageDir, process.pid)
        } catch {
          // no-op——fail-open（消费方 spawn 分支判据为文件缺席/坏形/pid 异）。
        }
      }
      process.exit(0)
    })()
  }
  // W-WEB-1 观察① rider（F4 裁定 2026-12-06；0.1.13 判定单 §7 挂账；0.1.14
  // W-FILE-1 T4 注记放宽 comments-only）。control.json 滞留 ⇔ 关停删除步
  // 未达（真命题；充分条件叙述放宽——KILL 早达为一因，正控 TERM→50ms→KILL
  // 切断优雅路径即复现；裸 TERM idle 形 0.3s 优雅退即净）。触发形账留存：
  // (a) shutdown 首步删方案已裁不取（优雅排水窗正是消费方复用活 host 的
  // 窗口，J1 reusedrunningatlaswebhost 直证；首步删 = 造重复实例窗反劣）；
  // (b) 关停链 error/early-exit 绕过删除步窄窗不归零（单例观察，SRI v0.1.13
  // 观察账）。触发形 (c) 收账——W-MAINT-1 T4 已落形：启动写环前置单扫
  // （ESRCH 死证删 + EPERM 活他权不删边界 + fail-open），滞留件自愈于
  // 下一次启动，消费方 dead-pid fail-open 分支 + 写面 steal/discard 兜底
  // 不变。零 timer：仅启动一次扫，无周期面。
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

// 直跑入口（bun launchCli.ts …）
if (import.meta.main) {
  try {
    await main(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`fatal: ${(error as Error).message}\n`)
    process.exit(1)
  }
}
