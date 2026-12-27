import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import type { Writable } from 'node:stream'

const sourceValues = ['builtin', 'user', 'project', 'local', 'environment', 'policy', null]
const id = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,255}$/.test(v)
const revision = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9._:-]{1,256}$/.test(v)
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(k => keys.includes(k))
const models = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 128 && v.every(id)
function safeUrl(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 2048) return false
  try {
    const url = new URL(v)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash
  } catch { return false }
}

export function getProviderInput(action: 'update' | 'test', input: unknown) {
  if (!record(input) || !revision(input.revision)) return
  if (action === 'test') {
    if (only(input, ['revision', 'providerId', 'modelId']) && id(input.providerId) && id(input.modelId)) return input
    return
  }
  if (!only(input, ['revision', 'provider', 'roles']) || (!input.provider && !input.roles)) return
  if (input.provider !== undefined) {
    const p = input.provider
    if (!record(p) || !only(p, ['id', 'baseUrl', 'protocol', 'models', 'credential']) || !id(p.id) ||
      (p.baseUrl !== undefined && !safeUrl(p.baseUrl)) || (p.protocol !== undefined && !id(p.protocol)) ||
      (p.models !== undefined && !models(p.models))) return
    if (p.credential !== undefined) {
      const c = p.credential
      if (!record(c) || !(c.operation === 'keep' && only(c, ['operation']) ||
        c.operation === 'replace' && only(c, ['operation', 'value']) &&
        typeof c.value === 'string' && c.value.length > 0 && c.value.length <= 8192)) return
    }
  }
  if (input.roles !== undefined && (!Array.isArray(input.roles) || !input.roles.length || input.roles.length > 16 ||
    !input.roles.every(r => record(r) && only(r, ['id', 'ref']) && id(r.id) && (r.ref === null || id(r.ref))))) return
  return input
}

type Action = 'read' | 'update' | 'test'

// W45 卡 1 CS1（0.1.171+ additive view）：严格九字段投影 + 四枚举集分列。
// 任一违形 = fail-closed 整体弃 view（基座六字段不动 + viewDropped 注记），
// 零部分采信；闭集外/额外键一律不入投影（未知名段零透传）。
const viewOriginValues = ['user', 'project', 'local', 'policy']
const viewSourceValues = ['user', 'project', 'local', 'policy', 'environment']
const viewFileSourceValues = ['user', 'project', 'local']
const viewFileCodeValues = ['corrupt', 'invalid']
const bool = (v: unknown): v is boolean => typeof v === 'boolean'

function projectView(raw: unknown): Record<string, unknown> | null {
  if (!record(raw)) return null
  if (typeof raw.cwd_realpath !== 'string' || raw.cwd_realpath.length === 0 || raw.cwd_realpath.length > 4096) return null
  if (!(raw.default_model_ref === null || id(raw.default_model_ref))) return null
  if (!(raw.default_model_source === null || viewSourceValues.includes(raw.default_model_source as string))) return null
  if (!Array.isArray(raw.providers) || raw.providers.length > 128 || !Array.isArray(raw.settings_file_errors) || raw.settings_file_errors.length > 16) return null
  const providers = []
  for (const p of raw.providers) {
    if (!record(p) || !id(p.id) || !viewOriginValues.includes(p.origin as string) || !viewSourceValues.includes(p.source as string) ||
      !bool(p.writable_via_cli) || !bool(p.policy_locked) ||
      !(p.baseUrl === null || safeUrl(p.baseUrl)) || !(p.protocol === null || id(p.protocol)) ||
      !models(p.models) || !bool(p.hasKey)) return null
    providers.push({ id: p.id, origin: p.origin, source: p.source, writable_via_cli: p.writable_via_cli, policy_locked: p.policy_locked, baseUrl: p.baseUrl, protocol: p.protocol, models: p.models, hasKey: p.hasKey })
  }
  const errors = []
  for (const e of raw.settings_file_errors) {
    if (!record(e) || !viewFileSourceValues.includes(e.source as string) || !viewFileCodeValues.includes(e.code as string)) return null
    errors.push({ source: e.source, code: e.code })
  }
  return { cwd_realpath: raw.cwd_realpath, default_model_ref: raw.default_model_ref, default_model_source: raw.default_model_source, providers, settings_file_errors: errors }
}

function project(action: Action, response: unknown) {
  if (!record(response) || response.schemaVersion !== 1 || typeof response.status !== 'string') throw new Error()
  const { status } = response
  if (action !== 'read') {
    const allowed = action === 'update' ? ['ok', 'conflict', 'invalid', 'denied'] :
      ['connected', 'conflict', 'invalid', 'denied', 'auth_required', 'model_unavailable', 'timeout', 'failed']
    if (!allowed.includes(status)) throw new Error()
    return { status }
  }
  if (status !== 'ok' || !revision(response.revision) || !Array.isArray(response.providers) ||
      response.providers.length > 128 || !Array.isArray(response.roles) || response.roles.length > 16) throw new Error()
  const base = {
    status, revision: response.revision,
    providers: response.providers.map(p => {
      if (!record(p) || !id(p.id) || !id(p.protocol) || !models(p.models) || typeof p.hasKey !== 'boolean') throw new Error()
      return { id: p.id, protocol: p.protocol, baseUrl: safeUrl(p.baseUrl) ? p.baseUrl : null, models: p.models, hasKey: p.hasKey }
    }),
    roles: response.roles.map(r => {
      if (!record(r) || !id(r.id) || !(r.configuredRef === null || id(r.configuredRef)) ||
          !(r.effectiveRef === null || id(r.effectiveRef)) || !sourceValues.includes(r.source as string | null)) throw new Error()
      return { id: r.id, configuredRef: r.configuredRef, effectiveRef: r.effectiveRef, source: r.source }
    }),
  }
  // additive view：缺席 = 照旧形零新增（旧引擎 CS-06）；在场 = 严格投影，
  // 违形整体弃（viewDropped 注记——禁伪空 view）。
  if (response.view === undefined) return base
  const view = projectView(response.view)
  return view === null ? { ...base, viewDropped: true } : { ...base, view }
}

export function createProviderSettings(command = 'atlas', configDir?: string) {
  const key = randomBytes(32)
  return (action: Action, cwd: string, input?: Record<string, unknown>) => new Promise<ReturnType<typeof project>>((resolve, reject) => {
    const child = spawn(command, ['models', 'settings-' + action, '--json', '--schema-version', '1'], {
      cwd, shell: false, ...(configDir ? { env: { ...process.env, ATLAS_CONFIG_DIR: configDir } } : {}), stdio: ['pipe', 'pipe', 'ignore', 'pipe'],
    })
    const pipe = child.stdio[3] as Writable
    const chunks: Buffer[] = []
    let bytes = 0
    let interrupted = false
    const stop = () => { interrupted = true; child.kill('SIGKILL') }
    const timer = setTimeout(stop, action === 'test' ? 25000 : 5000)
    pipe.on('error', () => {})
    child.stdin!.on('error', () => {})
    pipe.end(key)
    child.stdin!.end(input ? JSON.stringify(input) + '\n' : undefined)
    child.stdout!.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > 128 * 1024) stop()
      else chunks.push(chunk)
    })
    child.once('error', () => { clearTimeout(timer); reject(new Error('Provider settings unavailable')) })
    child.once('close', code => {
      clearTimeout(timer)
      try {
        if (interrupted || code !== 0) throw new Error()
        resolve(project(action, JSON.parse(Buffer.concat(chunks).toString('utf8'))))
      } catch { reject(new Error('Provider settings unavailable')) }
    })
  })
}
