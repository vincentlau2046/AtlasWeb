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
  return {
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
