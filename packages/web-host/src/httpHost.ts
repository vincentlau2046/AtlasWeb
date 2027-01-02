import type { ProjectActivity } from './projectActions'
import { directAgentId } from './execution/directAgentActivity'
import { realpath as realReviewPath } from 'node:fs/promises'
import { getProviderInput, type createProviderSettings } from './execution/providerSettings'
import { validMcpId, type createMcpPanel } from './execution/mcpPanel'
import type { createCliGateway } from './execution/cliGateway'
import { projectAction } from './projectActions'
import { projectKey } from './projectRegistry'
import { readAttachments } from './workspaceAttachments'
import { browseWorkspace, desktopApps, openWorkspaceFile, workspaceGit } from './workspaceBrowse'
/**
 * Loopback HTTP carrier for the read-only session faces (G2, 格 D+H).
 *
 * node:http only — zero external dependencies. Every request passes the
 * loopback Host/Origin fence, then cookie auth, then the route table.
 * Routes expose the real controller (listSessions / replaySession) backed
 * by the upstream-published runtime; no product directory is ever read
 * here (that is the adapter's authorized domain alone).
 *
 * follow = SSE bridge over the upstream follow subscription (格 D+H):
 * GET /sessions/:id/follow streams WebSessionEvent v0 frames
 * (baseline/replacement/resetRequired/error/closed — closed 恒唯一
 * terminal); client disconnect releases the subscription (slot freed).
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { extname, join, isAbsolute, sep } from 'node:path'
import { isLoopbackRequest } from './fence'
import { maxSteeringTextBytes } from './execution/turnSteering'
import { pumpFollowEvents, SlowConsumerError } from './followPump'
import type { LaunchAuth } from './auth'
import type { SessionHost } from './sessionHost'
import { createExecutionRoutes, type ExecutionRoutesOptions } from './execution/executionRoutes'
import { readCommandOutput, readConversationActivity, readDelivery } from './execution/delivery'
import { handleUpload } from './uploadRoute'
import { serveWorkspaceFile } from './workspaceFile'

export const SESSION_COOKIE = 'atlas_session'

/** W1 actor 服务端派生 v2（安全复审核 2）：从**实际通过认证的凭据**派生
 *  （readCredential 同源——cookie 或 Bearer 一视同仁，同一凭据面同 actor）；
 *  无凭据 = undefined（信任动作拒绝，零 anonymous 共享 actor）。 */
function credentialActor(req: IncomingMessage, cookieName: string): string | undefined {
  const credential = readCredential(req, cookieName)
  if (credential === undefined || credential.length === 0) return undefined
  return createHash('sha256').update(credential).digest('hex').slice(0, 24)
}

export interface HttpHostOptions {
  sessionHost: SessionHost
  personal?: boolean
  auth: LaunchAuth
  /** follow 流单次背压暂停超限（ms）→ fail-closed 强断（默认 30000；测试注入用）。 */
  followSlowConsumerMs?: number
  /** envelope productId（默认 'atlascode'；多产品部署时显式注入）。 */
  productId?: string
  /**
   * 可选静态面（同源组装：UI dist 与 API 同端口，反代拼装缺口的收口形）。
   * 语义 = auth 前的机会层：GET 且命中 root 内 regular file → 直接服；
   * 未命中 → 穿透原链（auth → 路由 → 404，既有行为零漂移）。静态内容
   * 为 npm 已公开资产（@atlasharness/atlasweb dist），零新增泄露面；
   * fence 仍全局面生效。fail-closed：非绝对路径/不存在/非目录 → throw。
   */
  staticDir?: string
  /** W1 目录选择与信任（04 工单 v1.3）：personal /api/projects 两步拆分面——
   *  选择引用暂存 + A 契约 trust 命令消费（cli 缺接口 = 降级显文零伪造）。
   *  launchCli 组合根恰一次装配。 */
  trust?: import('./trustSelection').TrustSurface
  /**
   * 可选执行出口（B 附表 §1，默认 off）：提供即挂载 POST /execution/*
   * 路由（auth fence 之后）；缺省 = 404 且零 upstream 构造（E1 引擎零
   * 启动）。组合根恰一次（§7）由 executionRoutes 构造侧守卫。
   */
  execution?: {
    providerSettings?: ReturnType<typeof createProviderSettings>
    mcpPanel?: ReturnType<typeof createMcpPanel>
    cliGateway?: ReturnType<typeof createCliGateway>
    upstream: import('./execution/upstream').ExecutionUpstream
    deliveryStorage?: string
    workspaceAuth: import('./execution/workspaceAuth').WorkspaceAuthorizer
    /** W-DLV-1 T1 L8 裁定 + W-MAINT-1 T3 域化：fork 目标 workspace 域判
     *  （见 ExecutionRoutesOptions.forkTargetInDomain）。 */
    forkTargetInDomain?: ExecutionRoutesOptions['forkTargetInDomain']
    permissionState?: ExecutionRoutesOptions['permissionState']
    actorId?: ExecutionRoutesOptions['actorId']
    taskExecutionLaunch?: ExecutionRoutesOptions['taskExecutionLaunch']
  }
  /** W-0141 卡 1：项目列读 face（GET /execution/tasks-list——readTaskList
   *  探针产出透传；--cwd = workspaceAuth.workspaceDir 归一 canonical 源；
   *  cli 由组装面闭包绑定（launchCli cliPath 同源——upstream/trustCommand 族）。 */
  taskListProbe?: { readTaskList: (cwd: string) => import('./execution/taskListProbe').TaskListResult | Promise<import('./execution/taskListProbe').TaskListResult> }
  /** W-0144 CE2 卡 3：执行记录查询 face（GET /execution/task-executions|
   *  task-execution——taskExecutionQuery 代调产出透传；--cwd = workspaceDir
   *  canonical 源；列键单源在引擎，宿主禁自推导；cli 由组装面闭包绑定）。 */
  taskExecutionQuery?: {
    listExecutions: (cwd: string) => import('./execution/taskExecutionQuery').TaskExecutionListResult | Promise<import('./execution/taskExecutionQuery').TaskExecutionListResult>
    getExecution: (cwd: string, executionId: string) => import('./execution/taskExecutionQuery').TaskExecutionQueryResult | Promise<import('./execution/taskExecutionQuery').TaskExecutionQueryResult>
  }
  /** W-0142 卡 1（W42b）：项目任务写 face（POST /execution/tasks-create|
   *  tasks-update——taskWrite 适配器产出分态映射；dir = 服务端绑定项目根
   *  （body cwd 零涉）；input = 原始 body（适配器白名单闭集校验——宿主前置
   *  拒绝不启动写 CLI）；cli 由组装面闭包绑定。 */
  taskWrite?: {
    createTask(dir: string, input: unknown): Promise<import('./execution/taskWriteProbe').TaskWriteResult>
    updateTask(dir: string, input: unknown): Promise<import('./execution/taskWriteProbe').TaskWriteResult>
  }
  /**
   * 可选 fence 扩展（W-USE-1 格 4）：--host 显式配置时传入（裸 IP/localhost
   * 字面量）→ 允许 Host 集合 = {loopback 族, 该精确值}；未配置 = 既有
   * loopback fence 逐字零变。比较双段：Host 头去端口 bare ↔ 该值；
   * Origin ↔ Host authority 全形精确（既有形）。
   */
  allowedExtraHost?: string
  /**
   * W-WEB-1 AW-T1：control token（/webui 复用链钥匙，工单 §1/§2）。在场
   * 即挂载 POST /auth/launch-token（fence 后、auth 前——/auth/redeem 同
   * 带，v1.1 必改 2）：持 token 者铸一次性登录 token。缺省 = 端点 401
   * （缺 control 面，三义合一）。寿命 = host 实例（重启轮换）；never
   * log、never 走 ready 线（launchCli 装配面落盘 0600 control.json）。
   */
  controlToken?: string
}

// 静态面单文件上限（resourceLimit 形；dist 资产量级 ≤1MiB，64MiB 为粗界）。
const STATIC_MAX_BYTES = 64 * 1024 * 1024

// 显式 content-type 映射（fail-closed：未知扩展 → application/octet-stream
// + nosniff，绝不猜测）。vite dist 实际只产 html/js/css，余项为常见静态面兜底。
const STATIC_CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
}

// ⑥-B envelope（发布契约 WebSessionSuccessSchema / WebSessionErrorResponseSchema）：
// 成功形 {of, schemaVersion:0, requestId:UUID, productId, scopeId, kind:'response', ...payload}
// 错误形 {schemaVersion:0, requestId, productId, scopeId, kind:'error', error{code,message}}
function sendEnvelope(res: ServerResponse, of: string, scopeId: string, productId: string, payload: object): void {
  sendJson(res, 200, {
    of,
    ...payload,
    schemaVersion: 0,
    requestId: randomUUID(),
    productId,
    scopeId,
    kind: 'response',
  })
}

function sendContractError(res: ServerResponse, status: number, code: string, message: string, scopeId: string, productId: string): void {
  sendJson(res, status, {
    schemaVersion: 0,
    requestId: randomUUID(),
    productId,
    scopeId,
    kind: 'error',
    error: { code, message },
  })
}

// 执行出口 POST 体读入（B 附表 §1）：有界（3MiB = 合同 §8 2MiB text 上限
// + envelope 余量）；超限 → null（调用面映射 413）。非 JSON → null（调用面
// 映射 400 语义由 dispatch invalidCommand 承载）。
const EXECUTION_BODY_MAX_BYTES = 3 * 1024 * 1024
async function readJsonBody(req: IncomingMessage): Promise<unknown | null> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of req) {
    total += (chunk as Buffer).length
    if (total > EXECUTION_BODY_MAX_BYTES) return null
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

function readCookie(req: IncomingMessage, cookieName: string): string | undefined {
  const header = req.headers.cookie
  if (!header) return undefined
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === cookieName) return rest.join('=')
  }
  return undefined
}

/**
 * 凭据读取：ambient cookie 或非环境型 Bearer（CWE-522 处置——cookie 按
 * RFC 为 host 作用域不分端口，浏览器侧控制 = fence 严格 Host/Origin 相等；
 * E2E/CLI 客户端走 Authorization: Bearer 零 cookie jar 跨端口暴露）。
 */
function readCredential(req: IncomingMessage, cookieName: string): string | undefined {
  const cookie = readCookie(req, cookieName)
  if (cookie) return cookie
  const authz = req.headers.authorization
  if (authz?.startsWith('Bearer ')) return authz.slice('Bearer '.length) || undefined
  return undefined
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(payload)
}

/**
 * 静态面尝试（同步判定/读取；dist 资产量级 ≤1MiB，事件循环冲击可忽略）。
 * 返回 true = 已响应（200/403），false = 未命中（caller 穿透原链）。
 *
 * 校验链（fail-closed，lstat 纪律与 session 读链同形但按公开资产定宽——
 * 资产非密钥，containment 即足够，无需 O_NOFOLLOW 密钥级防护）：
 * decode → 段级 traversal 拒（'..' / NUL / 反斜杠；URL 归一化后的残余防线，
 * 编码 %2f 形在此拦截）→ join root → lstat 须 regular file（目录不列清单、
 * symlink 拒 = 逃逸面归零）→ realpath containment（defense-in-depth）→
 * size cap → 显式 content-type（未知扩展 octet-stream + nosniff）。
 * 缓存：'/index.html'（含 '/' 重写）no-cache；assets/ 前缀 immutable
 * （vite hash 命名形）；其余 no-cache 保守。
 */
function tryServeStatic(res: ServerResponse, pathname: string, staticRoot: string, isHead = false): boolean {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    sendJson(res, 400, { error: 'bad request' })
    return true
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').some(seg => seg === '..')) {
    sendJson(res, 403, { error: 'forbidden', code: 'scopeDenied' })
    return true
  }
  if (decoded === '/') decoded = '/index.html'
  const fsPath = join(staticRoot, decoded.slice(1))
  let lst: ReturnType<typeof lstatSync>
  try {
    lst = lstatSync(fsPath)
  } catch {
    return false // 未命中 → 穿透（auth → 路由 → 404/401 原语义）
  }
  if (!lst.isFile()) {
    // 目录不列清单；symlink（lstat 直接可见）拒 = 逃逸面归零
    sendJson(res, 403, { error: 'forbidden', code: 'scopeDenied' })
    return true
  }
  const real = realpathSync(fsPath)
  if (real !== staticRoot && !real.startsWith(staticRoot + sep)) {
    sendJson(res, 403, { error: 'forbidden', code: 'scopeDenied' })
    return true
  }
  if (lst.size > STATIC_MAX_BYTES) {
    sendJson(res, 413, { error: 'resource limit' })
    return true
  }
  const ext = extname(real).toLowerCase()
  const contentType = STATIC_CONTENT_TYPES[ext] ?? 'application/octet-stream'
  const immutable = decoded.startsWith('/assets/')
  const bytes = readFileSync(real)
  res.writeHead(200, {
    'content-type': contentType,
    'content-length': String(bytes.length),
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  })
  // HEAD 腿（W-UI-V）：与 GET 同头（content-length 照实）零体——
  // favicon/资产探测面。POST 等写形仍拒（非 GET/HEAD 穿透原 404 链）。
  res.end(isHead ? undefined : bytes)
  return true
}

export function createHttpHost(options: HttpHostOptions): Server & {
  readProjectActivity(): Promise<ProjectActivity['sessions']>
} {
  const { sessionHost, auth } = options
  const productId = options.productId ?? 'atlascode'
  // 静态面 root 预解析（fail-closed：非绝对/不存在/非目录 → 零部分启动 throw；
  // realpath 收口为 containment 基准）。
  let staticRoot: string | null = null
  if (options.staticDir !== undefined) {
    if (!isAbsolute(options.staticDir)) throw new Error('staticDir must be an absolute path')
    const st = statSync(options.staticDir)
    if (!st.isDirectory()) throw new Error('staticDir must be a directory')
    staticRoot = realpathSync(options.staticDir)
  }
  // 执行出口路由（B 附表 §1）：仅在显式提供时构造（默认 off = 零构造，
  // E1 引擎零启动语义的上半）；重复注入同 upstream 在此构造期硬错（§7）。
  const executionRoutes = options.execution !== undefined
    ? createExecutionRoutes(options.execution)
    : null
  // W-WEB-1 mint 面 key（未配置 = null → 端点恒 401 缺 control 面）。
  const controlToken = typeof options.controlToken === 'string' ? options.controlToken : null
  const project = options.personal && options.execution?.workspaceAuth.workspaceDir('main')
  const cookieName = project ? SESSION_COOKIE + '_' + projectKey(project).slice(0, 20) : SESSION_COOKIE
  const server = createServer((req, res) => {
    void (async () => {
      try {
        // 1. fence（fail-closed：缺 Host/非 loopback/跨源 一律拒；--host
        // 显式配置时允许集扩其精确值——格 4，未配置逐字零变）
        const origin = req.headers.origin
        if (!isLoopbackRequest({ host: req.headers.host, origin: typeof origin === 'string' ? origin : undefined }, options.allowedExtraHost)) {
          sendJson(res, 403, { error: 'forbidden', code: 'scopeDenied' })
          return
        }
        const url = new URL(req.url ?? '/', 'http://invalid') // authority 占位；路由只看 pathname
        const path = url.pathname
        // 2a. 引导兑换路由（fence 之后、cookie 鉴权之前；token 单次性由
        // LaunchAuth 承载，重放/坏 token → 401）。
        if (req.method === 'GET' && path === '/auth/redeem') {
          const token = url.searchParams.get('token') ?? ''
          const cookie = auth.redeemLaunchToken(token)
          if (!cookie) {
            sendJson(res, 401, { error: 'invalid or already-redeemed token' })
            return
          }
          res.setHeader('set-cookie', `${cookieName}=${cookie}; HttpOnly; SameSite=Strict; Path=/`)
          res.setHeader('cache-control', 'no-store')
          // The personal launcher opens this URL as a document. API clients
          // (including the app's own token exchange) still receive JSON.
          const destination = req.headers['sec-fetch-dest']
          const documentRequest = destination === 'document'
            || (destination === undefined && req.headers.accept?.includes('text/html'))
          if (staticRoot !== null && documentRequest) {
            const session = url.searchParams.get('session')
            const location = session && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(session)
              ? '/?' + new URLSearchParams({ session }) : '/'
            res.writeHead(303, { location, 'referrer-policy': 'no-referrer' })
            res.end()
            return
          }
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
          res.end(JSON.stringify({ ok: true }))
          return
        }
        // 2a-bis. 静态面（auth 前机会层，仅 GET）：命中 root 内 regular file
        // → 同源服出（UI 首载 boot 路径无 cookie 可达）；未命中 → 穿透
        // 原链（auth → 路由 → 404，既有行为零漂移）。
        if ((req.method === 'GET' || req.method === 'HEAD') && staticRoot !== null && tryServeStatic(res, path, staticRoot, req.method === 'HEAD')) {
          return
        }
        // 2a-ter. W-WEB-1 mint 路由（fence 后、auth 前——/auth/redeem 同带，
        // v1.1 必改 2：落 auth 后恒 401 = /webui 复用链整链死）。持
        // controlToken 者铸一次性登录 token（redeem-exactly-once 由 LaunchAuth
        // 承载）。等长前置收口在 byte 域（v1.1 建议 1：串长判定外，多字节同
        // 串长头 byte 长可异——Buffer 长度不等先拒，timingSafeEqual 零
        // RangeError→500 面）；三义合一（缺头/错值/缺 control 面）401 同形
        // 无差分。controlToken 寿命 = 实例，never log、never ready 线。
        if (req.method === 'POST' && path === '/auth/launch-token') {
          const presented = req.headers['x-atlasweb-control']
          const mintOk = controlToken !== null
            && typeof presented === 'string'
            && (() => {
              const a = Buffer.from(presented, 'utf8')
              const b = Buffer.from(controlToken, 'utf8')
              return a.length === b.length && timingSafeEqual(a, b)
            })()
          if (!mintOk) {
            sendJson(res, 401, { error: 'unauthorized' })
            return
          }
          sendJson(res, 200, { token: auth.issueLaunchToken() })
          return
        }
        // 2b. auth（ambient cookie 或非环境型 Bearer 凭据等价验证）
        if (!auth.verifySessionCookie(readCredential(req, cookieName))) {
          sendJson(res, 401, { error: 'unauthorized' })
          return
        }
        // 3. 路由表
        // B 附表 §1 执行出口路由（auth fence 之后）：probe 仅连接级鉴权；
        // 五写命令 host 侧 bind 预校验（E1/E2）→ upstream（kernel 权威）。
        // 未启用 = 404 且零 upstream 构造（E1 引擎零启动；构造在 host
        // 创建期，未提供 options.execution 即从未发生）。
        if (req.method === 'POST' && path.startsWith('/execution/')) {
          if (executionRoutes === null) {
            sendJson(res, 404, { error: 'not found' })
            return
          }
          const sub = path.slice('/execution/'.length)
          if (sub === 'agent-stop') {
            res.setHeader('Cache-Control', 'no-store')
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { state: 'localConfirmationRequired' })
              return
            }
            const { workspaceId, sessionId, turnId, agentId, requestId } =
              (await readJsonBody(req) ?? {}) as Record<string, unknown>
            const { workspaceAuth, upstream } = options.execution!
            if (typeof workspaceId !== 'string' || !workspaceAuth.isGranted(workspaceId) ||
                typeof sessionId !== 'string' || typeof turnId !== 'string' ||
                typeof agentId !== 'string' || !directAgentId.test(agentId) || typeof requestId !== 'string' ||
                !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)) {
              sendJson(res, 400, { state: 'invalid_request' })
              return
            }
            const state = upstream.stopDirectAgent?.({ workspaceId, sessionId, turnId }, { agentId, requestId })
            sendJson(res, 200, { state: state ?? 'turn_settled' })
            return
          }
          if (sub === 'reviews') {
            res.setHeader('Cache-Control', 'no-store')
            const body = await readJsonBody(req) as Record<string, unknown> | null
            const { workspaceAuth, upstream, forkTargetInDomain } = options.execution!
            const ws = body?.workspaceId
            const session = body?.sessionId
            const root = typeof ws === 'string' ? workspaceAuth.workspaceDir(ws) : undefined
            if (!root || typeof ws !== 'string' || typeof session !== 'string' || !upstream.reviews ||
                origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin }) ||
                !await forkTargetInDomain?.(ws, session)) {
              sendJson(res, 403, { error: 'reviewUnavailable' })
              return
            }
            try {
              sendJson(res, 200, await upstream.reviews.save(await realReviewPath(root), session, body!))
            } catch (error) {
              const code = (error as { code?: string }).code
              sendJson(res, code === 'staleReview' ? 409 : 400,
                { error: code === 'staleReview' ? 'staleReview' : code === 'reviewLimit' ? 'reviewLimit' : 'invalidReview' })
            }
            return
          }
          if (sub === 'approval-save' || sub === 'permission-rules-revoke') {
            res.setHeader('Cache-Control', 'no-store')
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            const body = await readJsonBody(req) as Record<string, unknown> | null
            const { workspaceAuth, upstream } = options.execution!
            const ws = body?.workspaceId
            if (typeof ws !== 'string' || !workspaceAuth.isGranted(ws)) {
              sendJson(res, 403, { error: 'workspaceNotGranted' })
              return
            }
            if (sub === 'permission-rules-revoke' && body?.confirmed === true && typeof body.ruleId === 'string'
              && /^[a-f0-9-]{36}$/i.test(body.ruleId)) {
              sendJson(res, 200, await upstream.permissionRules?.(ws, body.ruleId) ?? { error: 'unavailable' })
              return
            }
            const scope = body?.scope
            if (sub === 'approval-save' && body?.confirmed === true && typeof body.sessionId === 'string'
              && typeof body.approvalId === 'string' && (scope === 'session' || scope === 'workspace')
              && (scope === 'session' || body.workspaceConfirmed === true)) {
              sendJson(res, 200, await executionRoutes.saveApprovalRule(ws, body.sessionId, body.approvalId, scope))
              return
            }
            sendJson(res, 400, { error: 'invalidRuleRequest' })
            return
          }
          // W-0144 CE2 卡 4 前置：任务执行意图登记（POST /execution/
          // task-execution-launch——body {workspaceId, sessionId, taskId,
          // expectedRevision}；origin/loopback 守卫 + 域检 + 形校验 fail-closed
          // 零写面触达；组合根写面闭包注入——意图 take 语义 = 下一回合一次性）。
          if (sub === 'task-execution-launch') {
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            const body = await readJsonBody(req) as Record<string, unknown> | null
            const { workspaceAuth, taskExecutionLaunch } = options.execution!
            const wsLaunch = body?.workspaceId
            if (typeof wsLaunch !== 'string' || !workspaceAuth.isGranted(wsLaunch)) {
              sendJson(res, 403, { error: 'workspaceNotGranted' })
              return
            }
            const sessionId = body?.sessionId
            const taskId = body?.taskId
            const expectedRevision = body?.expectedRevision
            if (typeof sessionId !== 'string' || sessionId === '' || typeof taskId !== 'string' || taskId === ''
              || !Number.isSafeInteger(expectedRevision) || (expectedRevision as number) < 0
              || taskExecutionLaunch === undefined) {
              sendJson(res, 400, { error: 'invalidRequest' })
              return
            }
            taskExecutionLaunch.setIntent(sessionId, taskId, expectedRevision as number)
            sendJson(res, 200, { ok: true })
            return
          }
          if (sub === 'provider-read' || sub === 'provider-update' || sub === 'provider-test') {
            const action = sub === 'provider-read' ? 'read' : sub === 'provider-update' ? 'update' : 'test'
            const editable = Boolean(project && origin && origin === 'http://' + req.headers.host &&
              isLoopbackRequest({ host: req.headers.host, origin }))
            if (action !== 'read' && !editable) {
              sendJson(res, 403, { error: 'providerActionForbidden' })
              return
            }
            const body = await readJsonBody(req) as { workspaceId?: unknown; input?: unknown; confirmed?: unknown } | null
            const { workspaceAuth, providerSettings } = options.execution!
            const ws = body?.workspaceId
            const cwd = typeof ws === 'string' && workspaceAuth.isGranted(ws) ? workspaceAuth.workspaceDir(ws) : undefined
            if (!cwd) {
              sendJson(res, 403, { error: 'workspaceNotGranted' })
              return
            }
            const input = action === 'read' ? undefined : getProviderInput(action, body?.input)
            if (action !== 'read' && (!input || action === 'test' && body?.confirmed !== true)) {
              sendJson(res, 400, { error: 'invalidProviderAction' })
              return
            }
            try {
              if (!providerSettings) throw new Error()
              sendJson(res, 200, { ...await providerSettings(action, cwd, input), editable })
            } catch {
              // W45 卡 1 裁 A：read 整面失败 = 消费分立态业务形（200 unavailable——
              // 禁伪空表，fail-visible 由 web 层显文）；写面失败仍 503 基础设施故障形。
              if (action === 'read') sendJson(res, 200, { status: 'unavailable' })
              else sendJson(res, 503, { error: 'providerInterfaceUnavailable' })
            }
            return
          }
          if (sub === 'mcp-inventory' || sub === 'mcp-probe') {
            const probe = sub === 'mcp-probe'
            const canProbe = Boolean(project && origin && origin === 'http://' + req.headers.host &&
              isLoopbackRequest({ host: req.headers.host, origin }))
            if (probe && !canProbe) {
              sendJson(res, 403, { error: 'mcpProbeForbidden' })
              return
            }
            const body = await readJsonBody(req) as { workspaceId?: unknown; id?: unknown; revision?: unknown; confirmed?: unknown } | null
            const { workspaceAuth, mcpPanel } = options.execution!
            const ws = body?.workspaceId
            const cwd = typeof ws === 'string' && workspaceAuth.isGranted(ws) ? workspaceAuth.workspaceDir(ws) : undefined
            if (!cwd) {
              sendJson(res, 403, { error: 'workspaceNotGranted' })
              return
            }
            if (!mcpPanel) {
              sendJson(res, 503, { error: 'mcpInterfaceUnavailable' })
              return
            }
            try {
              if (!probe) sendJson(res, 200, { servers: await mcpPanel.inventory(cwd), canProbe })
              else if (body?.confirmed === true && validMcpId(body.id) && validMcpId(body.revision)) {
                sendJson(res, 200, await mcpPanel.probe(cwd, body.id, body.revision))
              } else sendJson(res, 400, { error: 'mcpProbeConfirmationRequired' })
            } catch { sendJson(res, 503, { error: 'mcpInterfaceUnavailable' }) }
            return
          }
          if (sub === 'projcli') {
            // W47 首卡 T1：CD/CX Web 消费网关路由（工单 v1.0 §2）——
            // 读面 workspace 门；变更族（restore/memory mutate）loopback origin
            // 门（provider/mcp-probe editable 同族）；outcome 四态映射
            // （ok/business-error 200 / invalid 400 / cli-error 503·400）。
            const body = await readJsonBody(req) as {
              workspaceId?: unknown; domain?: unknown; verb?: unknown
              checkpointId?: unknown; sessionId?: unknown; scope?: unknown; path?: unknown; input?: unknown
            } | null
            const { workspaceAuth, cliGateway } = options.execution!
            const ws = body?.workspaceId
            const cwd = typeof ws === 'string' && workspaceAuth.isGranted(ws) ? workspaceAuth.workspaceDir(ws) : undefined
            if (!cwd) {
              sendJson(res, 403, { error: 'workspaceNotGranted' })
              return
            }
            if (!cliGateway) {
              sendJson(res, 503, { error: 'cliInterfaceUnavailable' })
              return
            }
            const mutable = (body?.domain === 'checkpoints' && body?.verb === 'restore')
              || (body?.domain === 'memory' && typeof body?.verb === 'string' && ['create', 'update', 'delete'].includes(body.verb))
            // 变更门 = loopback origin 同源（CSRF 面）——workspace 授权已系 cwd
            // （personal project 限定不适用：projcli 变更系 workspace 域非 personal 域）。
            const editable = Boolean(origin && origin === 'http://' + req.headers.host &&
              isLoopbackRequest({ host: req.headers.host, origin }))
            if (mutable && !editable) {
              sendJson(res, 403, { error: 'cliMutationForbidden' })
              return
            }
            const outcome = await cliGateway.call({
              cwd,
              domain: body?.domain as never,
              verb: body?.verb as never,
              checkpointId: body?.checkpointId,
              sessionId: body?.sessionId,
              scope: body?.scope,
              path: body?.path,
              input: body?.input,
            })
            if (outcome.kind === 'ok' || outcome.kind === 'business-error') {
              sendJson(res, 200, outcome.value)
            } else if (outcome.kind === 'invalid-request') {
              sendJson(res, 400, { error: 'invalidCliRequest', message: outcome.message })
            } else if (outcome.retryable) {
              sendJson(res, 503, { error: 'cliUnavailable', message: outcome.message, retryable: true })
            } else {
              sendJson(res, 400, { error: 'cliInvocationUnsupported', message: outcome.message, retryable: false })
            }
            return
          }
          if (sub === 'models' || sub === 'observed-models') {
            const body = await readJsonBody(req) as { workspaceId?: unknown; sessionId?: unknown } | null
            const ws = body?.workspaceId
            const { workspaceAuth, upstream } = options.execution!
            if (typeof ws !== 'string' || !workspaceAuth.isGranted(ws)) {
              sendJson(res, 403, { error: 'workspaceNotGranted' })
              return
            }
            if (sub === 'models') sendJson(res, 200, { ...(await upstream.queryModels?.(ws) ?? { state: 'legacy' }),
              selectionAllowed: Boolean(project) })
            else if (typeof body?.sessionId === 'string') sendJson(res, 200, { models: upstream.observedModels?.(ws, body.sessionId) ?? [] })
            else sendJson(res, 400, { error: 'invalidRequest' })
            return
          }
          if (sub === 'cli-health') {
            sendJson(res, 200, await options.execution!.upstream.checkCli?.() ?? { state: 'unknown' })
            return
          }
          if (sub === 'probe') {
            sendJson(res, 200, executionRoutes.probe())
            return
          }
          // W-0140 卡 1：AC-06 答案提交（POST /execution/asks/:askId/answers——
          // body {workspaceId, sessionId, answers, annotations?}；分态映射
          // settled 200 / alreadyAnswered 409 / unknown 404 同形（域外/miss
          // 禁存在性泄漏）/ invalidRequest 400 禁写 wire——原子性校验链在
          // routes 层；allowedKeys 白名单构造在 upstream answer 面）。
          const askAnswerMatch = sub.match(/^asks\/([^/]+)\/answers$/)
          if (askAnswerMatch !== null) {
            const body = await readJsonBody(req)
            if (body === null) {
              sendJson(res, 400, { code: 'invalidRequest', message: 'body required', retryable: false })
              return
            }
            const rec = body as Record<string, unknown>
            const ws = typeof rec.workspaceId === 'string' ? rec.workspaceId : ''
            const sessionId = typeof rec.sessionId === 'string' ? rec.sessionId : ''
            if (ws.length === 0 || sessionId.length === 0) {
              sendJson(res, 400, { code: 'invalidRequest', message: 'workspaceId/sessionId required', retryable: false })
              return
            }
            try {
              const result = await executionRoutes.answerSessionAsk(ws, sessionId, decodeURIComponent(askAnswerMatch[1]!), {
                answers: rec.answers,
                annotations: rec.annotations,
              })
              if (result.state === 'settled') sendJson(res, 200, { state: 'settled' })
              else if (result.state === 'alreadyAnswered') sendJson(res, 409, { code: 'alreadyAnswered', error: 'already answered' })
              else sendJson(res, 404, { code: 'sessionNotFound', error: 'session not found' })
            } catch (error) {
              const code = (error as { code?: string }).code
              if (code === 'invalidRequest') sendJson(res, 400, { code: 'invalidRequest', message: 'invalid ask answers payload', retryable: false })
              else sendJson(res, 500, { error: 'internal', detail: String((error as Error)?.stack ?? error).slice(0, 300) })
            }
            return
          }
          // W-0142 卡 1（W42b）：项目任务写 face（POST /execution/tasks-create
          // |tasks-update——taskWrite 适配器产出分态映射；同源 fence + 域检先行
          // 零写外呼；宿主前置拒绝 400；失败体 {state:'error', code,
          // currentRevision?} 统一形；未发起（unavailable）与已发起未知
          // （outcome_unknown→502）分立——SDD 响应契约）。
          if (sub === 'tasks-create' || sub === 'tasks-update') {
            res.setHeader('Cache-Control', 'no-store')
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            const body = await readJsonBody(req)
            if (body === null || typeof body !== 'object') {
              sendJson(res, 400, { state: 'error', code: 'invalid_request' })
              return
            }
            const { workspaceAuth } = options.execution!
            const ws = (body as Record<string, unknown>).workspaceId
            if (typeof ws !== 'string' || !workspaceAuth.isGranted(ws)) {
              sendJson(res, 403, { state: 'error', code: 'workspaceNotGranted' }) // 域检先行——写 CLI 零外呼
              return
            }
            const wsDir = workspaceAuth.workspaceDir(ws)
            if (wsDir === undefined || options.taskWrite === undefined) {
              sendJson(res, 503, { state: 'error', code: 'unavailable' }) // 未发起分立
              return
            }
            const result = sub === 'tasks-create'
              ? await options.taskWrite.createTask(wsDir, body)
              : await options.taskWrite.updateTask(wsDir, body)
            if (result.state === 'accepted') {
              sendJson(res, 200, result)
              return
            }
            const status = result.code === 'invalid_request' ? 400
              : result.code === 'scope_denied' ? 403
              : result.code === 'task_not_found' ? 404
              : result.code === 'revision_conflict' || result.code === 'hook_rejected' ? 409
              : result.code === 'outcome_unknown' ? 502
              : 503 // storage_error / unavailable
            sendJson(res, status, result)
            return
          }
          // 格 5（④ 新建会话）：POST /execution/sessions——body 裸形
          // {workspaceId, text}（非 kernel 命令 envelope；bind.sessionId
          // 必填不适用——创建时尚无会话）。预校验/错误映射在 routes 层
          // （createSession），此处只拆包转发。off = 上面 404 同族（零
          // upstream 构造）。
          if (sub === 'sessions') {
            const created = await readJsonBody(req)
            if (created === null) {
              sendJson(res, 413, { error: 'resource limit' })
              return
            }
            // W-DLV-1 T1 v1.3 类型钉（工单 @f37d283）：plain-object guard
            // 前置——原语 JSON body（字符串/数值）走 'in' 会 TypeError →
            // 500 禁形，此处 400 fail-closed；forkFromSessionId 键在场裸值
            // 透传（非 string 静默降 undefined = 200 假新会话缺口——类型钉
            // 归 route 预验单点，拆包层零判型）。
            if (typeof created !== 'object' || created === null) {
              sendJson(res, 400, { code: 'invalidRequest', message: 'body must be a JSON object', retryable: false })
              return
            }
            const rec = created as Record<string, unknown>
            if (!project && rec.model !== undefined) {
              sendJson(res, 400, { code: 'invalidModel', message: 'invalidModel', retryable: false })
              return
            }
            const result = await executionRoutes.createSession(
              rec.workspaceId as string,
              rec.text as string,
              'forkFromSessionId' in rec ? rec.forkFromSessionId : undefined,
              // W-UPLOAD-1 T2：首发回合同组——attachments 裸值透传（校验/
              // 组装单点在 routes 层 composeAttachmentsPrompt，违者 400）。
              rec.attachments,
              rec.live === true,
              rec.references,
              rec.model,
              rec.permissionMode,
              rec.bypassConfirmed,
              origin === 'http://' + req.headers.host && isLoopbackRequest({ host: req.headers.host, origin }),
              // W2-T7：settle 窗草稿引用 + 授权版本 + 请求 actor（凭据指纹域
              // = 确认域同源——actor 绑定跨 confirm/submit/createSession 一致）。
              rec.draftKey,
              rec.authorizationRevision,
              credentialActor(req, cookieName),
              rec.forkAtMessageId,
            )
            sendJson(res, result.status, result.body)
            return
          }
          if (sub === 'steer') {
            res.setHeader('Cache-Control', 'no-store')
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            const { workspaceId, sessionId, turnId, requestId, text } = (await readJsonBody(req) ?? {}) as Record<string, unknown>
            if (typeof workspaceId !== 'string' || typeof sessionId !== 'string' || !sessionId ||
                typeof turnId !== 'string' || !turnId || typeof requestId !== 'string' ||
                !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
                typeof text !== 'string' || !text.trim() || Buffer.byteLength(text, 'utf8') > maxSteeringTextBytes) {
              sendJson(res, 400, { state: 'rejected', reason: 'invalid_request' })
              return
            }
            const { upstream, workspaceAuth } = options.execution!
            if (!workspaceAuth.isGranted(workspaceId)) {
              sendJson(res, 403, { state: 'rejected', reason: 'stale_binding' })
              return
            }
            const result = upstream.turnSteering?.send({ workspaceId, sessionId, turnId, requestId, text })
            sendJson(res, 200, result ?? { state: 'rejected', reason: 'turn_settled' })
            return
          }
          if (sub === 'queue-drafts') {
            res.setHeader('Cache-Control', 'no-store')
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            const result = executionRoutes.editQueuedDraft(await readJsonBody(req))
            sendJson(res, result.status, result.body)
            return
          }
          if (sub === 'permission-mode') {
            // W2-T3 宿主确认/设定端点（会签 2026-12-21）：actor = 实际过认证
            // 凭据指纹（W1 credentialActor 同源，无凭据 403）；本机同源 fence
            //（approval-save 同形）；confirm/set 双义（set = expectedRevision
            // 乐观锁面——多标签冲突 409）。
            res.setHeader('Cache-Control', 'no-store')
            if (origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            const trustActor = credentialActor(req, cookieName)
            if (trustActor === undefined) {
              sendJson(res, 403, { error: 'local browser required' })
              return
            }
            const pmBody = await readJsonBody(req)
            if (typeof pmBody !== 'object' || pmBody === null) {
              sendJson(res, 400, { code: 'invalidRequest', message: 'body must be an object', retryable: false })
              return
            }
            const pmRec = pmBody as Record<string, unknown>
            const wsId = pmRec.workspaceId
            const sessionKey = pmRec.sessionKey
            const mode = pmRec.mode
            if (typeof wsId !== 'string' || typeof sessionKey !== 'string' || sessionKey.length === 0 ||
                (mode !== 'default' && mode !== 'auto' && mode !== 'bypassPermissions')) {
              sendJson(res, 400, { code: 'invalidRequest', message: 'workspaceId/sessionKey/mode required', retryable: false })
              return
            }
            let result: { status: number; body: unknown }
            if (pmRec.set === true) {
              const expectedRevision = pmRec.expectedRevision
              if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
                sendJson(res, 400, { code: 'invalidRequest', message: 'expectedRevision required for set', retryable: false })
                return
              }
              result = await executionRoutes.setPermissionMode(trustActor, wsId, sessionKey, mode, expectedRevision)
            } else {
              result = await executionRoutes.confirmPermissionMode(trustActor, wsId, sessionKey, mode, pmRec.confirmed === true)
            }
            sendJson(res, result.status, result.body)
            return
          }
          const body = await readJsonBody(req)
          if (body === null) {
            sendJson(res, 413, { error: 'resource limit' })
            return
          }
          const command = body as { type?: unknown; payload?: { model?: unknown } }
          if (!project && command.type === 'turn.submit' && command.payload?.model !== undefined) {
            sendJson(res, 400, { code: 'invalidModel', message: 'invalidModel', retryable: false })
            return
          }
          const result = await executionRoutes.dispatch(body as Parameters<typeof executionRoutes.dispatch>[0],
            origin === 'http://' + req.headers.host && isLoopbackRequest({ host: req.headers.host, origin }),
            // W2-T7：请求 actor 同源（gate = 确认域——F4 终裁② actor 绑定）。
            credentialActor(req, cookieName))
          sendJson(res, result.status, result.body)
          return
        }
        // B 附表 §3 执行只读查询面 + 事件流（GET，auth fence 之后）。
        //  - /execution/events：SSE 执行流（首帧 = replay 三态 control 帧，
        //    其后 = 本会话事件；cursor 语义复用 §6，断线增量恰一次）。
        //  - /execution/queue：队列读投影（纯视图，零执法）。
        //  - /execution/approvals：服务端审批证据查询（workspace 强制限定，
        //    bind 不限定的跨域读取零路径）。
        // workspaceId 一律授权对表（未授权 403，事件/证据零泄露）；缺参 400。
        // W-DLV-1 T2：GET/HEAD /api/file——workspace 图片白名单只读面（auth
        // fence 之后、workspaceAuth 同实例 E1 同形）。execution 缺省 = 404
        // 零披露（E1 同族）。判据面全在 serveWorkspaceFile（401 归上方
        // auth fence 既有面——函数零 auth 自证，v1.1 必改 1-a）。
        if (path === '/api/projects' && project) {
          res.setHeader('Cache-Control', 'no-store')
          if (req.method !== 'POST' || !origin || origin !== 'http://' + req.headers.host ||
              !req.headers['content-type']?.startsWith('application/json')) {
            sendJson(res, 403, { error: 'local browser required' })
            return
          }
          // W1 actor = 服务端派生（实际过认证凭据指纹——安全复审核 2 v2：cookie
          // 或 Bearer 同源派生，无凭据 403 零 anonymous；body actor 一律忽略）。
          const trustActor = credentialActor(req, cookieName)
          if (trustActor === undefined) { sendJson(res, 403, { error: 'local browser required' }); return }
          try {
            const body = await readJsonBody(req) as Record<string, unknown> | null
            if (body?.action === 'activity' && !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'local browser required' })
              return
            }
            const input = body?.action === 'resumeSession' && !isLoopbackRequest({ host: req.headers.host, origin })
              ? { ...body, action: 'switch' } : body
            sendJson(res, 200, await projectAction(project, input, options.trust, trustActor))
          }
          catch { sendJson(res, 400, { error: 'operation unavailable' }) }
          return
        }
        if ((req.method === 'GET' || req.method === 'POST') && path.startsWith('/api/workspace/')) {
          res.setHeader('Cache-Control', 'no-store')
          const ws = url.searchParams.get('workspaceId') ?? ''
          const root = options.execution?.workspaceAuth.workspaceDir(ws)
          if (!root) { sendJson(res, 403, { error: 'workspace unavailable' }); return }
          const target = url.searchParams.get('path') ?? ''
          try {
            if (req.method === 'GET' && (path === '/api/workspace/tree' || path === '/api/workspace/search')) {
              const offset = Number(url.searchParams.get('offset') ?? 0)
              if (!Number.isSafeInteger(offset) || offset < 0 || offset > 20000) throw new Error('invalid offset')
              const query = path.endsWith('/search') ? (url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 128) : ''
              sendJson(res, 200, await browseWorkspace(root, target, query, offset))
              return
            }
            if (req.method === 'GET' && path === '/api/workspace/git') {
              sendJson(res, 200, { entries: await workspaceGit(root) })
              return
            }
            if (req.method === 'GET' && path === '/api/workspace/apps') {
              sendJson(res, 200, { apps: project ? desktopApps(target) : [] })
              return
            }
            if (req.method === 'POST' && path === '/api/workspace/open') {
              if (!project || !origin || origin !== 'http://' + req.headers.host || !isLoopbackRequest({ host: req.headers.host, origin })) {
                sendJson(res, 403, { error: 'desktop opening requires a local browser' })
                return
              }
              const body = await readJsonBody(req) as { app?: unknown } | null
              if (typeof body?.app !== 'string') throw new Error('invalid application')
              await openWorkspaceFile(root, target, body.app)
              sendJson(res, 200, { opened: true })
              return
            }
          } catch {
            sendJson(res, 404, { error: 'file or operation unavailable' })
            return
          }
          sendJson(res, 404, { error: 'not found' })
          return
        }
        if ((req.method === 'GET' || req.method === 'HEAD') && path === '/api/file') {
          if (options.execution === undefined) {
            sendJson(res, 404, { error: 'not found' })
            return
          }
          await serveWorkspaceFile(req, res, url, {
            workspaceDir: (id) => options.execution!.workspaceAuth.workspaceDir(id),
          })
          return
        }
        // W-UPLOAD-1 T1：POST /api/upload——workspace 附件上传面（raw body
        // 非 multipart，filename/ws query 携参；auth fence 之后、workspaceAuth
        // 同实例 E1 同形）。execution 缺省 = 404 零披露（E1 同族）。校验链全
        // 在 handleUpload（401 归上方 auth fence 既有面——函数零 auth 自证，
        // v1.1 必改 1-a 同形）。
        if (req.method === 'POST' && path === '/api/upload') {
          if (options.execution === undefined) {
            sendJson(res, 404, { error: 'not found' })
            return
          }
          await handleUpload(req, res, url, {
            workspaceDir: (id) => options.execution!.workspaceAuth.workspaceDir(id),
          })
          return
        }
        if (req.method === 'GET' && path.startsWith('/execution/')) {
          if (executionRoutes === null) {
            sendJson(res, 404, { error: 'not found' })
            return
          }
          const workspaceAuth = options.execution!.workspaceAuth
          const sub = path.slice('/execution/'.length)
          // B3 收尾波工单增量①：workspace discovery 端点（路由名定谳）——
          // GET /execution/workspaces，auth fence 后（本块前置 2b 已验）、
          // 与 /sessions 同层（/execution 路由族）；响应仅 workspaceId 字符串
          // （零目录内容/零凭据）；执行面未启用 → 404 零披露（E1）。可见性
          // ≠ 授权：服务端逐命令 workspaceAuth（E1）对表语义不变。
          if (sub === 'workspaces') {
            if (project) res.setHeader('X-AtlasWeb-Project', projectKey(project))
            sendJson(res, 200, {
              workspaces: workspaceAuth.listGranted().map(id => ({ workspaceId: id })),
            })
            return
          }
          const ws = url.searchParams.get('workspaceId') ?? ''
          // W-0141 卡 1：项目列读 face（GET /execution/tasks-list——readTaskList
          // 探针透传；域检先行零探针外呼；--cwd = workspaceDir canonical 源；
          // no-store 禁缓存——任务清单即时性面）。
          if (sub === 'tasks-list') {
            res.setHeader('Cache-Control', 'no-store')
            if (!workspaceAuth.isGranted(ws)) {
              sendJson(res, 403, { error: 'workspace not granted', code: 'workspaceNotGranted' })
              return
            }
            const wsDir = workspaceAuth.workspaceDir(ws)
            if (wsDir === undefined || options.taskListProbe === undefined) {
              sendJson(res, 200, { state: 'unavailable' })
              return
            }
            const result = await options.taskListProbe.readTaskList(wsDir)
            sendJson(res, 200, result)
            return
          }
          // W-0144 CE2 卡 3：执行记录查询 face（GET /execution/task-executions
          //   ?workspaceId=… 列表 + GET /execution/task-execution?workspaceId=…&
          //   executionId=… 单条——taskExecutionQuery 代调透传；域检先行零外呼；
          //   no-store——执行记录即时性面；not_found/空列 = 分立态非错误）。
          if (sub === 'task-executions') {
            res.setHeader('Cache-Control', 'no-store')
            if (!workspaceAuth.isGranted(ws)) {
              sendJson(res, 403, { error: 'workspace not granted', code: 'workspaceNotGranted' })
              return
            }
            const wsDir = workspaceAuth.workspaceDir(ws)
            if (wsDir === undefined || options.taskExecutionQuery === undefined) {
              sendJson(res, 200, { state: 'unavailable' })
              return
            }
            sendJson(res, 200, await options.taskExecutionQuery.listExecutions(wsDir))
            return
          }
          if (sub === 'task-execution') {
            res.setHeader('Cache-Control', 'no-store')
            if (!workspaceAuth.isGranted(ws)) {
              sendJson(res, 403, { error: 'workspace not granted', code: 'workspaceNotGranted' })
              return
            }
            const wsDir = workspaceAuth.workspaceDir(ws)
            const executionId = url.searchParams.get('executionId') ?? ''
            if (wsDir === undefined || options.taskExecutionQuery === undefined || executionId === '') {
              sendJson(res, 200, { state: 'unavailable' })
              return
            }
            sendJson(res, 200, await options.taskExecutionQuery.getExecution(wsDir, executionId))
            return
          }
          if (ws.length === 0) {
            sendJson(res, 400, { error: 'workspaceId required' })
            return
          }
          if (!workspaceAuth.isGranted(ws)) {
            sendJson(res, 403, { error: 'workspace not granted', code: 'workspaceNotGranted' })
            return
          }
          // W-0140 卡 1：AC-06 pending ask 投影（轮询面——F4 裁①；载荷透传
          // 零改写；刷新恢复 = 引擎重发同 ask_id → 表覆盖去重）。
          if (sub === 'asks') {
            res.setHeader('Cache-Control', 'no-store') // 投影面禁缓存（pending ask 载荷即时性——安全 MEDIUM 修形）
            const sessionId = url.searchParams.get('sessionId') ?? ''
            if (!isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            sendEnvelope(res, 'pendingAsks', 'main', productId, { asks: executionRoutes.pendingAsks(ws, sessionId), receipts: executionRoutes.askReceipts(ws, sessionId) })
            return
          }
          if (sub === 'conversation-capabilities') {
            res.setHeader('Cache-Control', 'no-store')
            const upstream = options.execution!.upstream
            const [fork, steer] = isLoopbackRequest({ host: req.headers.host, origin })
              ? await Promise.all([upstream.forkAnchorAvailable?.(ws), upstream.steerAvailable?.(ws)]) : []
            sendJson(res, 200, { resumeSessionAt: fork === true, turnSteer: steer === true })
            return
          }
          if (sub === 'approval-preview') {
            res.setHeader('Cache-Control', 'no-store')
            const session = url.searchParams.get('sessionId') ?? ''
            const id = url.searchParams.get('approvalId') ?? ''
            const preview = executionRoutes.approvalPreview(ws, session, id)
            // W43b 旧响应零扩大：plan 视图不随旧预览面上 wire——正文按需取回
            // 走 /execution/plan-arm 独立只读投影（同授权链复用）。
            const { plan: _planArm, ...legacyPreview } = preview ?? {}
            sendJson(res, preview ? 200 : 404, preview ? legacyPreview : { error: 'approvalPreviewUnavailable' })
            return
          }
          if (sub === 'plan-arm') {
            // W43b：计划臂正文按需取回（独立只读投影）——同 approval-preview
            // 守卫块（workspace 域检 + pending 活动 + 结算删除）；禁缓存 no-store。
            // W43 卡 3（F4 裁定①）：响应携宿主通道声明对象 approvalChannel——
            // 面板分界显文判据 = 对象在场（非旗标/模式名静态推断）。
            res.setHeader('Cache-Control', 'no-store')
            const session = url.searchParams.get('sessionId') ?? ''
            const id = url.searchParams.get('approvalId') ?? ''
            const plan = executionRoutes.planArm(ws, session, id)
            sendJson(res, plan ? 200 : 404, plan
              ? { ...plan, approvalChannel: { kind: 'stream-json' } }
              : { error: 'planArmUnavailable' })
            return
          }
          if (sub === 'permission-rules') {
            res.setHeader('Cache-Control', 'no-store')
            if (!isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            sendJson(res, 200, await options.execution!.upstream.permissionRules?.(ws) ?? { error: 'unavailable' })
            return
          }
          if (sub === 'permission-mode') {
            res.setHeader('Cache-Control', 'no-store')
            const id = url.searchParams.get('sessionId') ?? ''
            const turn = url.searchParams.get('turnId') ?? undefined
            const { upstream } = options.execution!
            const caps = await upstream.permissionCapabilities?.(ws)
            const actual = id ? upstream.observedPermission?.(ws, id, turn) : undefined
            // W2-T7：宿主授权态随 echo（hydrate 版本柄——刷新续接后 bypass
            // 提交仍携版本）。actor 绑定同 POST 面（credentialActor 同源）；
            // 零授权态 = 字段缺席零杜撰（revision 非密钥，提交门逐命令对表）。
            const trustActor = credentialActor(req, cookieName)
            const authorization = trustActor !== undefined && id
              ? executionRoutes.permissionAuthorization(trustActor, ws, id) : undefined
            sendJson(res, 200, {
              auto: caps?.auto === true, reason: caps?.reason, model: caps?.model, rules: caps?.rules === true && isLoopbackRequest({ host: req.headers.host, origin }),
              bypass: (caps?.bypass ?? true) && isLoopbackRequest({ host: req.headers.host, origin }) && Boolean(await upstream.bypassAvailable?.(ws)),
              effective: actual?.startsWith('failed:') ? undefined : actual,
              failure: actual?.startsWith('failed:') ? actual.slice(7) : undefined,
              // W45 卡 1 CS2a：auto_diagnostic 透传（宿主已四键严格校验）。
              ...(caps?.autoDiagnostic ? { autoDiagnostic: caps.autoDiagnostic } : {}),
              ...(authorization ? { revision: authorization.revision, bypassAuthorized: true } : { bypassAuthorized: false }),
            })
            return
          }
          if (sub === 'task-snapshot') {
            res.setHeader('Cache-Control', 'no-store')
            const id = url.searchParams.get('sessionId') ?? ''
            try {
              if (await options.execution!.forkTargetInDomain?.(ws, id)) {
                const { upstream } = options.execution!
                const snapshot = await upstream.taskSnapshot?.(ws, id)
                sendJson(res, 200, { ...(snapshot ?? { state: 'unsupported' }),
                  permissionMode: upstream.observedPermission?.(ws, id) })
                return
              }
            } catch { /* No trusted session or snapshot. */ }
            sendJson(res, 404, { state: 'unavailable' })
            return
          }
          if (sub === 'reviews') {
            res.setHeader('Cache-Control', 'no-store')
            const session = url.searchParams.get('sessionId') ?? ''
            const reviewId = url.searchParams.get('source')
            const root = workspaceAuth.workspaceDir(ws)
            const { upstream, forkTargetInDomain } = options.execution!
            if (!root || !upstream.reviews || !await forkTargetInDomain?.(ws, session)) {
              sendJson(res, 404, { error: 'reviewUnavailable' })
              return
            }
            try {
              const canonical = await realReviewPath(root)
              sendJson(res, 200, reviewId
                ? await upstream.reviews.source(canonical, session, reviewId)
                : { reviews: upstream.reviews.list(canonical, session) })
            } catch { sendJson(res, 404, { error: 'reviewUnavailable' }) }
            return
          }
          if (sub === 'turn-agent-history') {
            res.setHeader('Cache-Control', 'no-store')
            const sessionId = url.searchParams.get('sessionId') ?? ''
            const userMessageId = url.searchParams.get('userMessageId') ?? ''
            if (!isLoopbackRequest({ host: req.headers.host, origin }) ||
                !workspaceAuth.isGranted(ws) || !await options.execution!.forkTargetInDomain?.(ws, sessionId)) {
              sendJson(res, 404, { error: 'agentHistoryUnavailable' })
              return
            }
            const history = await options.execution!.upstream.turnAgentHistory?.(ws, sessionId, userMessageId)
            sendJson(res, history ? 200 : 404, history ?? { error: 'agentHistoryUnavailable' })
            return
          }
          if (sub === 'tool-activity') {
            res.setHeader('Cache-Control', 'no-store')
            const sessionId = url.searchParams.get('sessionId') ?? ''
            if (workspaceAuth.isGranted(ws) && await options.execution!.forkTargetInDomain?.(ws, sessionId)) {
              sendJson(res, 200, options.execution!.upstream.toolActivity?.(ws, sessionId) ?? { tools: [] })
            } else {
              sendJson(res, 404, { error: 'activityUnavailable' })
            }
            return
          }
          if (sub === 'delivery' || sub === 'attachments' || sub === 'conversation-activity' || sub === 'command-output') {
            res.setHeader('Cache-Control', 'no-store')
            const id = url.searchParams.get('sessionId') ?? ''
            const storage = options.execution!.deliveryStorage
            const root = workspaceAuth.workspaceDir(ws)
            try {
              if (root && storage && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(id)
                && await options.execution!.forkTargetInDomain?.(ws, id)) {
                if (sub === 'attachments') {
                  sendJson(res, 200, await readAttachments(storage, root, id))
                } else if (sub === 'command-output') {
                  const messageId = url.searchParams.get('messageId') ?? ''
                  const toolId = url.searchParams.get('toolId') ?? ''
                  const valid = /^[\w-]{1,128}$/
                  const output = isLoopbackRequest({ host: req.headers.host, origin }) && valid.test(messageId) && valid.test(toolId)
                    ? await readCommandOutput(storage, root, id, messageId, toolId) : undefined
                  sendJson(res, output ? 200 : 404, output ?? { error: 'commandOutputUnavailable' })
                } else if (sub === 'conversation-activity') {
                  sendJson(res, 200, await readConversationActivity(storage, root, id))
                } else {
                  const { upstream } = options.execution!
                  const [report, engineTurn] = await Promise.all([
                    readDelivery(storage, root, id, upstream.deliveryInstance),
                    upstream.turnEvidence?.(ws, id),
                  ])
                  sendJson(res, 200, { ...report, engineTurn })
                }
                return
              }
            } catch { /* Missing or inaccessible transcript. */ }
            sendJson(res, 404, { error: 'delivery unavailable' })
            return
          }
          if (sub === 'steer') {
            res.setHeader('Cache-Control', 'no-store')
            if (!isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { ready: false })
              return
            }
            const sessionId = url.searchParams.get('sessionId') ?? ''
            const turnId = url.searchParams.get('turnId') ?? ''
            const requestId = url.searchParams.get('requestId') ?? undefined
            const state = options.execution!.upstream.turnSteering?.read({ workspaceId: ws, sessionId, turnId }, requestId)
            sendJson(res, 200, state ?? { ready: false })
            return
          }
          if (sub === 'queue-drafts') {
            res.setHeader('Cache-Control', 'no-store')
            const sessionId = url.searchParams.get('sessionId') ?? ''
            if (!sessionId || !isLoopbackRequest({ host: req.headers.host, origin })) {
              sendJson(res, 403, { error: 'localConfirmationRequired' })
              return
            }
            sendJson(res, 200, { entries: executionRoutes.queuedDrafts(ws, sessionId) })
            return
          }
          if (sub === 'queue') {
            const sessionId = url.searchParams.get('sessionId') ?? ''
            if (sessionId.length === 0) {
              sendJson(res, 400, { error: 'sessionId required' })
              return
            }
            sendJson(res, 200, executionRoutes.queueSnapshot(ws, sessionId))
            return
          }
          if (sub === 'approvals') {
            const sessionId = url.searchParams.get('sessionId') ?? undefined
            const turnId = url.searchParams.get('turnId') ?? undefined
            sendJson(res, 200, {
              workspaceId: ws,
              entries: executionRoutes.approvalEvidence(ws, {
                ...(sessionId !== undefined ? { sessionId } : {}),
                ...(turnId !== undefined ? { turnId } : {}),
              }),
            })
            return
          }
          if (sub === 'auto-failure-diagnostics') {
            // W45 卡 1 CS2b：Auto 分类器异常独立读面（B-form 分立——与
            // approval-denials 零归因混域；workspace 强制限定同族）。
            const sessionId = url.searchParams.get('sessionId') ?? undefined
            sendJson(res, 200, {
              workspaceId: ws,
              entries: executionRoutes.autoFailureDiagnostics?.(ws, sessionId) ?? [],
            })
            return
          }
          if (sub === 'approval-denials') {
            // W4-S1：引擎硬拒绝独立读面（B 卡 approval_denied 分列——展示面，
            // 不可批准；workspace 强制限定同族）。
            const sessionId = url.searchParams.get('sessionId') ?? undefined
            sendJson(res, 200, {
              workspaceId: ws,
              entries: executionRoutes.approvalDenials(ws, sessionId),
            })
            return
          }
          if (sub === 'events') {
            const sessionId = url.searchParams.get('sessionId') ?? ''
            if (sessionId.length === 0) {
              sendJson(res, 400, { error: 'sessionId required' })
              return
            }
            const cursor = url.searchParams.get('cursor') ?? undefined
            res.writeHead(200, {
              'content-type': 'text/event-stream; charset=utf-8',
              'cache-control': 'no-cache',
              connection: 'keep-alive',
            })
            res.flushHeaders()
            let closed = false
            let finish: () => void = () => {}
            const finished = new Promise<void>((resolve) => {
              finish = resolve
            })
            const onClientClose = (): void => {
              if (closed) return
              closed = true
              finish()
            }
            req.on('close', onClientClose)
            res.on('close', onClientClose)
            // 写链：逐帧串行（顺序 = 入链序）；写回 false → 等 drain / close，
            // 单帧等待超 slowConsumerMs → fail-closed 强断（同 follow 慢消费者形）。
            let chain: Promise<void> = Promise.resolve()
            const enqueue = (frame: unknown): void => {
              const chunk = `data: ${JSON.stringify(frame)}\n\n`
              chain = chain.then(async () => {
                if (closed || res.writableEnded || res.destroyed) return
                const ok = res.write(chunk) || await new Promise<boolean>((resolve) => {
                  let settled = false
                  const timer = setTimeout(() => {
                    if (settled) return
                    settled = true
                    cleanup()
                    resolve(false)
                  }, options.followSlowConsumerMs ?? 30_000)
                  const done = (value: boolean) => (): void => {
                    if (settled) return
                    settled = true
                    clearTimeout(timer)
                    cleanup()
                    resolve(value)
                  }
                  const cleanup = (): void => {
                    res.off('drain', onDrain)
                    res.off('close', onGone)
                    res.off('error', onGone)
                  }
                  const onDrain = done(true)
                  const onGone = done(false)
                  res.once('drain', onDrain)
                  res.once('close', onGone)
                  res.once('error', onGone)
                })
                if (!ok) {
                  // 慢消费者/连接消失：强断（destroy 丢弃待发缓冲，零无限挂住）
                  if (!res.destroyed) res.destroy()
                  onClientClose()
                }
              })
            }
            // 订阅先建、replay 后取（防缝）：订阅至 replay 间的新事件缓冲，
            // 待 replay 帧入链后按事件 id 去重补入——增量恰一次（§6）。
            const buffered: unknown[] = []
            let streaming = false
            const matches = (event: unknown): boolean => {
              const bind = (event as { bind?: { workspaceId?: unknown; sessionId?: unknown } }).bind
              return bind?.workspaceId === ws && bind?.sessionId === sessionId
            }
            const unsubscribe = executionRoutes.subscribe((event) => {
              if (!matches(event)) return
              if (!streaming) {
                buffered.push(event)
                return
              }
              enqueue(event)
            })
            // 首帧 = replay 三态原形（kind ∈ baseline|delta|expired；事件帧由
            // type 字段区分，两形零歧义）。勿包裹改名：ExecutionReplay 自带
            // kind，展开在后会覆盖任何外层标记。
            const replay = executionRoutes.replay(ws, sessionId, cursor)
            enqueue(replay.kind === 'delta' ? replay : {
              ...replay, terminal: executionRoutes.terminalSnapshot(ws, sessionId), queue: executionRoutes.queueSnapshot(ws, sessionId), pending: executionRoutes.pendingSnapshot(ws, sessionId),
            })
            const seen = new Set<string>()
            for (const event of replay.events) {
              const id = (event as { id?: unknown }).id
              if (typeof id === 'string') seen.add(id)
            }
            for (const event of buffered) {
              const id = (event as { id?: unknown }).id
              if (typeof id === 'string') {
                if (seen.has(id)) continue
                seen.add(id)
              }
              enqueue(event)
            }
            buffered.length = 0
            streaming = true
            try {
              // 流生命周期 = 客户端连接生命周期（断线 ≠ 取消，§4）：本处理
              // 悬挂至 close/fail-closed，订阅随之释放。
              await finished
            } finally {
              req.off('close', onClientClose)
              res.off('close', onClientClose)
              unsubscribe()
              closed = true
              if (!res.destroyed && !res.writableEnded) res.end()
            }
            return
          }
          sendJson(res, 404, { error: 'not found' })
          return
        }
        // S0-R4 件 A 第四面：search（query 界 1-256 码点 = 契约面，host 预验
        // fail-closed；runtime 信任上层已验——readonlyRuntime.d.ts:98）。
        if (req.method === 'GET' && path === '/sessions/search') {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const query = url.searchParams.get('q') ?? ''
          const codePoints = [...query].length
          if (codePoints < 1 || codePoints > 256) {
            sendContractError(res, 400, 'invalidRequest', 'query must be 1-256 code points', scopeId, productId)
            return
          }
          try {
            const result = await sessionHost.searchSessions({ scopeId, query })
            sendEnvelope(res, 'searchSessions', scopeId, productId, result)
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'resourceLimit') sendContractError(res, 429, 'resourceLimit', 'resource limit', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        if (req.method === 'GET' && path === '/sessions') {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          try {
            const result = await sessionHost.listSessions({ scopeId })
            sendEnvelope(res, 'listSessions', scopeId, productId, result)
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'resourceLimit') sendContractError(res, 429, 'resourceLimit', 'resource limit', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        // W-USE-2 T2（S2/S3）：会话删除（tombstone sidecar）+ 重命名（titles
        // override sidecar）。信封响应族同 GET /sessions；错误面同族
        // （scopeDenied→403 / invalidRequest→400）。引擎转录零触碰（数据
        // 主权红线）；已删 id 的 replay 仍 200（数据在，仅列表隐）。
        const sessionIdMatch = path.match(/^\/sessions\/([^/]+)$/)
        if (sessionIdMatch && (req.method === 'DELETE' || req.method === 'PATCH')) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const sessionId = decodeURIComponent(sessionIdMatch[1]!)
          if (req.method === 'DELETE') {
            try {
              await sessionHost.deleteSession({ scopeId, sessionId })
              sendEnvelope(res, 'deleteSession', scopeId, productId, { sessionId, deleted: true })
            } catch (error) {
              const code = (error as { code?: string }).code
              if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
              else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
              else sendJson(res, 500, { error: 'internal', code })
            }
            return
          }
          // PATCH：body {title}（非串/缺体 → 400 invalidRequest fail-closed）。
          const body = await readJsonBody(req)
          const title = (body as { title?: unknown } | null)?.title
          if (typeof title !== 'string') {
            sendContractError(res, 400, 'invalidRequest', 'title must be a string', scopeId, productId)
            return
          }
          try {
            await sessionHost.renameSession({ scopeId, sessionId, title })
            sendEnvelope(res, 'renameSession', scopeId, productId, { sessionId, title: title.trim() })
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        // W-SIDE-1 T1：侧栏状态 + 置顶（.atlasweb/ sidecar 族——引擎转录零
        // 触碰）。同 auth fence（401 归既有面）；envelope op 名逐条钉；错误
        // 面同族（scopeDenied→403 / invalidRequest→400 / resourceLimit→429）。
        const modelMatch = path.match(/^\/sessions\/([^/]+)\/model$/)
        if (req.method === 'GET' && modelMatch) {
          // W-0139 卡 2：G2 会话持久态只读投影（capabilities --session-id 委
          // 派——session.model 历史事实透传，非 resume 期预测）。错误映射：
          // session_not_found → 404（跨域并入防存在性探针——跨域 id 与无记录
          // id 同形应答零 scope_denied 泄漏）/ invalidRequest → 400 /
          // readFailed·unavailable → 503（fail-closed 不猜）。
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const sessionId = decodeURIComponent(modelMatch[1]!)
          try {
            const result = await sessionHost.sessionModel({ scopeId, sessionId })
            if (result.state === 'ready') sendEnvelope(res, 'sessionModel', scopeId, productId, result)
            else if (result.state === 'session_not_found') sendContractError(res, 404, 'sessionNotFound', 'session not found', scopeId, productId)
            else if (result.state === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid session id', scopeId, productId)
            else sendContractError(res, 503, 'sessionModelUnavailable', 'session model unavailable', scopeId, productId)
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        if (req.method === 'GET' && path === '/ui/sidebar') {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          try {
            const state = await sessionHost.sidebarState({ scopeId })
            sendEnvelope(res, 'sidebarState', scopeId, productId, state)
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'resourceLimit') sendContractError(res, 429, 'resourceLimit', 'resource limit', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        const archiveMatch = path.match(/^\/sessions\/([^/]+)\/archive$/)
        if (req.method === 'PUT' && archiveMatch) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const sessionId = decodeURIComponent(archiveMatch[1]!)
          const body = await readJsonBody(req)
          const archived = (body as { archived?: unknown } | null)?.archived
          if (typeof archived !== 'boolean') {
            sendContractError(res, 400, 'invalidRequest', 'archived must be a boolean', scopeId, productId)
            return
          }
          try {
            await sessionHost.archiveSession({ scopeId, sessionId, archived })
            sendEnvelope(res, 'archiveSession', scopeId, productId, { sessionId, archived })
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'session unavailable', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        const pinMatch = path.match(/^\/sessions\/([^/]+)\/pin$/)
        if (req.method === 'PUT' && pinMatch) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const sessionId = decodeURIComponent(pinMatch[1]!)
          // body 拆包前置类型守卫（v1.3 判例：原语 body/缺体 → 400 禁 500）。
          const body = await readJsonBody(req)
          const pinned = (body as { pinned?: unknown } | null)?.pinned
          if (typeof pinned !== 'boolean') {
            sendContractError(res, 400, 'invalidRequest', 'pinned must be a boolean', scopeId, productId)
            return
          }
          try {
            await sessionHost.pinSession({ scopeId, sessionId, pinned })
            sendEnvelope(res, 'pinSession', scopeId, productId, { sessionId, pinned })
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        // W-SIDE-1 T2：分组路由族（POST /ui/groups + PATCH/DELETE
        // /ui/groups/:gid + PUT /sessions/:id/group）。envelope op 名逐条钉；
        // DELETE 缺组恒 200 幂等（v1.1 必改 1）；PATCH 缺组 400；body 类型
        // 守卫原语/缺体 → 400（v1.3 判例）。
        if (req.method === 'POST' && path === '/ui/groups') {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const body = await readJsonBody(req)
          const title = (body as { title?: unknown } | null)?.title
          if (typeof title !== 'string') {
            sendContractError(res, 400, 'invalidRequest', 'title must be a string', scopeId, productId)
            return
          }
          try {
            const created = await sessionHost.createSessionGroup({ scopeId, title })
            sendEnvelope(res, 'createSessionGroup', scopeId, productId, { groupId: created.groupId, title: title.trim() })
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        const groupMatch = path.match(/^\/ui\/groups\/([^/]+)$/)
        if (groupMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const groupId = decodeURIComponent(groupMatch[1]!)
          if (req.method === 'DELETE') {
            // 缺组 host 层零抛 → 恒 200 幂等（v1.1 必改 1：读后删除竞态 UX）。
            try {
              await sessionHost.deleteSessionGroup({ scopeId, groupId })
              sendEnvelope(res, 'deleteSessionGroup', scopeId, productId, { groupId, deleted: true })
            } catch (error) {
              const code = (error as { code?: string }).code
              if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
              else sendJson(res, 500, { error: 'internal', code })
            }
            return
          }
          // PATCH rename：缺组 → invalidRequest → 400（管理面显性化）。
          const body = await readJsonBody(req)
          const title = (body as { title?: unknown } | null)?.title
          if (typeof title !== 'string') {
            sendContractError(res, 400, 'invalidRequest', 'title must be a string', scopeId, productId)
            return
          }
          try {
            await sessionHost.renameSessionGroup({ scopeId, groupId, title })
            sendEnvelope(res, 'renameSessionGroup', scopeId, productId, { groupId, title: title.trim() })
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        const groupAssignMatch = path.match(/^\/sessions\/([^/]+)\/group$/)
        if (req.method === 'PUT' && groupAssignMatch) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          const sessionId = decodeURIComponent(groupAssignMatch[1]!)
          const body = await readJsonBody(req)
          const groupId = (body as { groupId?: unknown } | null)?.groupId
          if (groupId !== null && typeof groupId !== 'string') {
            sendContractError(res, 400, 'invalidRequest', 'groupId must be a string or null', scopeId, productId)
            return
          }
          try {
            await sessionHost.setSessionGroup({ scopeId, sessionId, groupId })
            sendEnvelope(res, 'setSessionGroup', scopeId, productId, { sessionId, groupId })
          } catch (error) {
            const code = (error as { code?: string }).code
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code })
          }
          return
        }
        const replayMatch = path.match(/^\/sessions\/([^/]+)\/replay$/)
        if (req.method === 'GET' && replayMatch) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          // F6-PAGE S2（工单 docs/2026-11-25-f6-page-ticket.md §1 切片 2）：
          // 可选分页透传。request 零分页键 = 旧全量逐字节不变（键在场 =
          // carrier 分页判定）；?pageSize= host 预验十进制非负整数
          // fail-closed（search 面 query 界同形——值域 clamp 是 carrier
          // 域）；?pageToken= opaque 原样透传（carrier 解码判形）。
          const request: { scopeId: string; sessionId: string; pageSize?: number; pageToken?: string } = {
            scopeId,
            sessionId: decodeURIComponent(replayMatch[1]!),
          }
          const pageSizeRaw = url.searchParams.get('pageSize')
          if (pageSizeRaw !== null) {
            if (!/^\d{1,9}$/.test(pageSizeRaw)) {
              sendContractError(res, 400, 'invalidRequest', 'pageSize must be a non-negative integer', scopeId, productId)
              return
            }
            request.pageSize = Number(pageSizeRaw)
          }
          const pageToken = url.searchParams.get('pageToken')
          if (pageToken !== null) request.pageToken = pageToken
          try {
            const result = await sessionHost.replaySession(request)
            sendEnvelope(res, 'replaySession', scopeId, productId, result)
          } catch (error) {
            const code = (error as { code?: string }).code
            const message = String((error as Error).message ?? '')
            if (code === 'scopeDenied') sendContractError(res, 403, 'scopeDenied', 'scope denied', scopeId, productId)
            else if (code === 'notFound' || code === undefined && message.includes('not found')) sendContractError(res, 404, 'notFound', 'not found', scopeId, productId)
            // F6-PAGE S2 对表扩形：invalidRequest→400 / cursorExpired→400
            // （body code 区分，禁错页静默的显性 400 面）/
            // resourceLimit→429（沿 search/list 先例）。
            else if (code === 'invalidRequest') sendContractError(res, 400, 'invalidRequest', 'invalid request', scopeId, productId)
            else if (code === 'cursorExpired') sendContractError(res, 400, 'cursorExpired', 'replay page cursor expired', scopeId, productId)
            else if (code === 'resourceLimit') sendContractError(res, 429, 'resourceLimit', 'resource limit', scopeId, productId)
            else sendJson(res, 500, { error: 'internal', code: code ?? null })
          }
          return
        }
        const followMatch = path.match(/^\/sessions\/([^/]+)\/follow$/)
        if (req.method === 'GET' && followMatch) {
          const scopeId = url.searchParams.get('scopeId') ?? 'main'
          // e2e 发现③：resumeCursor 经 ?cursor= 透传（opaque，域内解释；
          // 未知/过期 cursor → 上游契约显式 resetRequired 重入）
          const cursor = url.searchParams.get('cursor') ?? undefined
          const ac = new AbortController()
          let sub: Awaited<ReturnType<typeof sessionHost.followSession>> | null = null
          let clientGone = false
          const onClientClose = (): void => {
            clientGone = true
            ac.abort()
            // 立即释放（不等下一事件唤醒拉取循环）；close 幂等
            void sub?.close().catch(() => {})
          }
          req.on('close', onClientClose)
          try {
            // 订阅创建在流前：notFound/scopeDenied 等分态先映射，再切 SSE；
            // signal 贯穿上游订阅 worker（创建在途断开即时取消）。
            sub = await sessionHost.followSession({ scopeId, sessionId: decodeURIComponent(followMatch[1]!), ...(cursor !== undefined ? { resumeCursor: cursor } : {}) }, ac.signal)
          } catch (error) {
            req.off('close', onClientClose)
            const code = (error as { code?: string }).code
            const message = String((error as Error).message ?? '')
            if (code === 'scopeDenied') sendJson(res, 403, { error: 'scope denied', code })
            else if (code === 'notFound' || code === undefined && message.includes('not found')) sendJson(res, 404, { error: 'not found', code: code ?? 'notFound' })
            else if (code === 'resourceLimit') sendJson(res, 429, { error: 'resource limit', code })
            else sendJson(res, 500, { error: 'internal', code: code ?? null })
            return
          }
          if (clientGone) {
            // 创建在途即断开：订阅已随 signal 取消/关闭，零响应面
            req.off('close', onClientClose)
            await sub.close().catch(() => {})
            return
          }
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache',
            connection: 'keep-alive',
          })
          // S0-R5 零重放 resume 下首事件可能长期不到达（零新写入）——
          // writeHead 仅缓存头，须显式冲刷，否则消费者悬挂于无头连接。
          res.flushHeaders()
          try {
            await pumpFollowEvents(sub, res, { slowConsumerMs: options.followSlowConsumerMs }, () => clientGone)
          } catch (error) {
            if (error instanceof SlowConsumerError) {
              // 慢消费者超限 → 强断：destroy 丢弃待发缓冲并立即 RST/FIN
              //（优雅 end 会先冲缓冲——零窗口客户端下连接无限挂住）。
              res.destroy()
              return
            }
            // 其余订阅侧异常：尽力优雅终流；消费者按 SSE 重连语义处理。
          } finally {
            // 注：finally 兜底 res.end() 仅在流未销毁时执行（destroy 路径零冲击）
            req.off('close', onClientClose)
            ac.abort()
            // 客户端断开/流终 → 订阅释放（槽位归零，close 幂等）
            await sub.close().catch(() => {})
            if (!clientGone && !res.writableEnded && !res.destroyed) res.end()
          }
          return
        }
        sendJson(res, 404, { error: 'not found' })
      } catch (error) {
        sendJson(res, 500, { error: 'internal', detail: String((error as Error).message ?? '') })
      }
    })()
  })
  return Object.assign(server, {
    async readProjectActivity() {
      if (!project || !executionRoutes) return []
      const activity = executionRoutes.activitySnapshot('main')
      if (!activity.length) return []
      const { sessions } = await sessionHost.listSessions({ scopeId: 'main' })
      const titles = new Map(sessions.map(row => [row.sessionId, row.title]))
      return activity.map(row => ({ ...row, title: titles.get(row.sessionId) ?? null }))
    },
  })
}
