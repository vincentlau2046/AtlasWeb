// W47 首卡 T1：host 命令通道（工单 v1.0 §2——CD/CX Web 消费）。
// mcpPanel 先例形扩族：spawn(command, allowlist-argv) shell:false 零 env 注入
// （ambient 继承 = CLI 需 HOME/config 构造根；零注入 = 不添密钥面）。
// D6 三分 Web 对映三态（线规格 §1）：rc0 → ok | business-error（error 字段
// 结构化透传）；rc1 → cli-error retryable；rc2 → cli-error 硬错不可重试。
import { spawn } from 'node:child_process'

export type CliGatewayDomain =
  | 'checkpoints' | 'changes' | 'goal' | 'context' | 'usage'
  | 'memory' | 'plugins' | 'skills' | 'hooks'

export type CliGatewayRequest = {
  cwd: string
  domain: CliGatewayDomain
  verb: string
  checkpointId?: unknown
  sessionId?: unknown
  scope?: unknown
  path?: unknown
  input?: unknown
}

export type CliGatewayOutcome =
  | { kind: 'ok'; value: Record<string, unknown> }
  | { kind: 'business-error'; value: Record<string, unknown> }
  | { kind: 'invalid-request'; message: string }
  | { kind: 'cli-error'; retryable: boolean; message: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MEMORY_STDIN_LIMIT = 256 * 1024
const RESTORE_STDIN_LIMIT = 64 * 1024
const OUTPUT_LIMIT = 1024 * 1024

// 封闭 allowlist：域/动词 → argv 段（实装 0.1.181 argv 形勘定——工单 §0）。
const VERBS: Record<CliGatewayDomain, Set<string>> = {
  checkpoints: new Set(['list', 'preview', 'restore']),
  changes: new Set(['list']),
  goal: new Set(['read']),
  context: new Set(['read']),
  usage: new Set(['read']),
  memory: new Set(['list', 'get', 'create', 'update', 'delete']),
  plugins: new Set(['read']),
  skills: new Set(['read']),
  hooks: new Set(['read']),
}

// memory 变更 stdin 封闭键集合（SDD CX0d——未知键拒绝 host 侧同执法）。
const MEMORY_INPUT_KEYS: Record<string, Set<string>> = new Map([
  ['create', new Set(['path', 'content', 'confirmed', 'expected_revision'])],
  ['update', new Set(['path', 'content', 'confirmed', 'expected_revision'])],
  ['delete', new Set(['path', 'confirmed', 'expected_revision'])],
])

const RESTORE_INPUT_KEYS = new Set(['expected_current_sha256', 'confirmed', 'remove_created'])

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function createCliGateway(command = 'atlas', opts?: { timeoutMs?: number }) {
  const timeoutMs = opts?.timeoutMs ?? 20000
  async function call(req: CliGatewayRequest): Promise<CliGatewayOutcome> {
    const verbs = VERBS[req.domain]
    if (!verbs || !verbs.has(req.verb)) {
      return { kind: 'invalid-request', message: `unsupported domain/verb: ${req.domain}/${req.verb}` }
    }
    const args: string[] = []
    let stdinPayload: string | undefined
    let stdinLimit = MEMORY_STDIN_LIMIT
    if (req.domain === 'checkpoints') {
      args.push('files', 'checkpoints', req.verb)
      if (req.verb !== 'list') {
        if (typeof req.checkpointId !== 'string' || !UUID.test(req.checkpointId)) {
          return { kind: 'invalid-request', message: 'checkpointId must be a UUID' }
        }
        args.push('--checkpoint-id', req.checkpointId)
      }
      if (req.verb === 'restore') {
        stdinLimit = RESTORE_STDIN_LIMIT
        if (!isPlainObject(req.input)) return { kind: 'invalid-request', message: 'restore requires stdin input' }
        if (!Object.keys(req.input).every(k => RESTORE_INPUT_KEYS.has(k))) {
          return { kind: 'invalid-request', message: 'restore input has unknown keys' }
        }
        if (req.input.confirmed !== true) return { kind: 'invalid-request', message: 'restore requires confirmed:true' }
        if (!isPlainObject(req.input.expected_current_sha256)) {
          return { kind: 'invalid-request', message: 'restore requires expected_current_sha256 object' }
        }
        stdinPayload = JSON.stringify(req.input)
      }
    } else if (req.domain === 'changes') {
      args.push('changes', 'list')
    } else if (req.domain === 'goal' || req.domain === 'usage') {
      args.push(req.domain)
      if (typeof req.sessionId !== 'string' || !UUID.test(req.sessionId)) {
        return { kind: 'invalid-request', message: `${req.domain} requires a valid sessionId` }
      }
      args.push('--session-id', req.sessionId)
    } else if (req.domain === 'context' || req.domain === 'plugins' || req.domain === 'skills' || req.domain === 'hooks') {
      args.push(req.domain)
    } else {
      // memory：list|get|create|update|delete
      args.push('memory', req.verb)
      if (req.scope !== 'project' && req.scope !== 'user') {
        return { kind: 'invalid-request', message: 'memory requires scope project|user' }
      }
      args.push('--scope', req.scope)
      if (req.verb === 'get') {
        if (typeof req.path !== 'string' || req.path.length < 1 || req.path.length > 256) {
          return { kind: 'invalid-request', message: 'memory get requires a path' }
        }
        args.push('--path', req.path)
      }
      if (req.verb === 'create' || req.verb === 'update' || req.verb === 'delete') {
        if (!isPlainObject(req.input)) return { kind: 'invalid-request', message: 'memory mutation requires stdin input' }
        const allowed = MEMORY_INPUT_KEYS.get(req.verb)!
        if (!Object.keys(req.input).every(k => allowed.has(k))) {
          return { kind: 'invalid-request', message: 'memory input has unknown keys' }
        }
        if (req.input.confirmed !== true) return { kind: 'invalid-request', message: 'memory mutation requires confirmed:true' }
        if (typeof req.input.path !== 'string' || (req.input.path as string).length < 1) {
          return { kind: 'invalid-request', message: 'memory input requires path' }
        }
        stdinPayload = JSON.stringify(req.input)
      }
    }
    args.push('--json', '--version-contract', '1', '--cwd', req.cwd)

    return await new Promise<CliGatewayOutcome>(resolve => {
      const child = spawn(command, args, {
        cwd: req.cwd,
        shell: false,
        stdio: [stdinPayload === undefined ? 'ignore' : 'pipe', 'pipe', 'ignore'],
      })
      let aborted = false
      const stop = () => { aborted = true; child.kill() }
      const timer = setTimeout(stop, opts?.timeoutMs ?? timeoutMs)
      if (stdinPayload !== undefined) {
        const body = Buffer.from(stdinPayload, 'utf8')
        if (body.length > stdinLimit) {
          clearTimeout(timer); aborted = true; child.kill()
          resolve({ kind: 'invalid-request', message: `stdin exceeds ${stdinLimit} bytes` })
          return
        }
        child.stdin!.end(body)
      }
      const chunks: Buffer[] = []
      let size = 0
      child.stdout!.on('data', (data: Buffer) => {
        size += data.length
        if (size > OUTPUT_LIMIT) stop()
        else chunks.push(data)
      })
      child.once('error', () => {
        clearTimeout(timer)
        resolve({ kind: 'cli-error', retryable: true, message: 'CLI unavailable' })
      })
      child.once('close', code => {
        clearTimeout(timer)
        if (aborted) {
          resolve({ kind: 'cli-error', retryable: true, message: 'CLI timed out or output exceeded cap' })
          return
        }
        if (code === 2) {
          resolve({ kind: 'cli-error', retryable: false, message: 'CLI invocation rejected (version/argv unsupported)' })
          return
        }
        if (code !== 0) {
          resolve({ kind: 'cli-error', retryable: true, message: `CLI internal error (rc=${code})` })
          return
        }
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
          if (!isPlainObject(value) || value.v !== 1) throw new Error('bad envelope')
          if ('error' in value) resolve({ kind: 'business-error', value })
          else resolve({ kind: 'ok', value })
        } catch {
          resolve({ kind: 'cli-error', retryable: true, message: 'Invalid CLI response' })
        }
      })
    })
  }
  return { call }
}
