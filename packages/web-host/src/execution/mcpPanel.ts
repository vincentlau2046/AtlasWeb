import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import type { Writable } from 'node:stream'

const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const scopes = ['user', 'project', 'local', 'policy', 'plugin']
const transports = ['stdio', 'http', 'sse', 'other']
const statuses = ['connected', 'failed', 'timeout', 'auth_required', 'stale', 'denied']

export function validMcpId(value: unknown): value is string {
  return typeof value === 'string' && identifier.test(value)
}

export function createMcpPanel(command = 'atlas') {
  const key = randomBytes(32)
  function call(cwd: string, args: string[], timeout: number): Promise<Record<string, unknown>> {
    return new Promise((resolve, reject) => {
      const child = spawn(command, ['mcp', ...args, '--json', '--schema-version', '1'], {
        cwd, shell: false, stdio: ['ignore', 'pipe', 'ignore', 'pipe'],
      })
      const pipe = child.stdio[3] as Writable
      const chunks: Buffer[] = []
      let size = 0
      let aborted = false
      const stop = () => { aborted = true; child.kill() }
      const timer = setTimeout(stop, timeout)
      pipe.on('error', () => { /* CLI may reject before reading the key. */ })
      pipe.end(key)
      child.stdout!.on('data', (data: Buffer) => {
        size += data.length
        if (size > 128 * 1024) stop()
        else chunks.push(data)
      })
      child.once('error', () => {
        clearTimeout(timer)
        reject(new Error('MCP command unavailable'))
      })
      child.once('close', code => {
        clearTimeout(timer)
        if (aborted || code !== 0) return reject(new Error(code === 2 ? 'Unsupported MCP protocol' : 'MCP command unavailable'))
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          if (value?.schemaVersion !== 1) throw new Error('Invalid MCP version')
          resolve(value)
        } catch { reject(new Error('Invalid MCP response')) }
      })
    })
  }
  let probing = false
  async function inventory(cwd: string) {
      const { servers } = await call(cwd, ['inventory'], 4000)
      if (!Array.isArray(servers) || servers.length > 256) throw new Error('Invalid MCP inventory')
      const seen = new Set<string>()
      return servers.map(item => {
        if (!validMcpId(item?.id) || seen.has(item.id) || !validMcpId(item.revision) ||
            typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 256 ||
            !scopes.includes(item.scope) || !transports.includes(item.transport) ||
            typeof item.enabled !== 'boolean') throw new Error('Invalid MCP entry')
        seen.add(item.id)
        return { id: item.id, revision: item.revision, name: item.name as string,
          scope: item.scope as string, transport: item.transport as string, enabled: item.enabled as boolean }
      })
  }
  return {
    inventory,
    async probe(cwd: string, id: string, revision: string) {
      if (probing) return { status: 'busy', tools: [] }
      probing = true
      try {
        const server = (await inventory(cwd)).find(row => row.id === id)
        if (!server || !server.enabled || server.transport !== 'stdio') return { status: 'denied', tools: [] }
        const result = await call(cwd, ['probe', '--server-id', id, '--revision', revision], 20000)
        if (typeof result.status !== 'string' || !statuses.includes(result.status) ||
            !Array.isArray(result.tools) || result.tools.length > 256 ||
            !result.tools.every(name => typeof name === 'string' && name.length <= 256) ||
            (result.status !== 'connected' && result.tools.length)) throw new Error('Invalid MCP probe result')
        return { status: result.status, tools: result.tools as string[] }
      } finally { probing = false }
    },
  }
}
