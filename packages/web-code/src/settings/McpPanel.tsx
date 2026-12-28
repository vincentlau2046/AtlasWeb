import { useEffect, useState } from 'react'
import { Plug, PlugsConnected } from '@phosphor-icons/react'
import type { ExecutionTransport } from '../execution/executionController'

interface Server {
  id: string
  revision: string
  name: string
  scope: string
  transport: string
  enabled: boolean
}

type Inventory = { servers: Server[]; canProbe: boolean }
type Probe = { status: string; tools: string[] }

const labels: Record<string, string> = {
  connected: '已连接', failed: '连接失败', timeout: '检测超时',
  auth_required: '需要认证', stale: '配置已变更，请刷新清单',
  denied: '检测被拒绝', busy: '正在检测其他服务',
}

export function McpPanel({ transport, workspaceId }: {
  transport: Pick<ExecutionTransport, 'post'>
  workspaceId: string
}) {
  const [generation, setGeneration] = useState(0)
  const [inventory, setInventory] = useState<Inventory>()
  const [error, setError] = useState(false)
  const [confirmation, setConfirmation] = useState<Server>()
  const [running, setRunning] = useState<string>()
  const [results, setResults] = useState<Record<string, Probe>>({})
  useEffect(() => {
    let active = true
    setError(false)
    setInventory(undefined)
    setResults({})
    setConfirmation(undefined)
    void transport.post('/execution/mcp-inventory', { workspaceId }).then(({ status, body }) => {
      if (!active) return
      if (status !== 200) setError(true)
      else setInventory(body as Inventory)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [transport, workspaceId, generation])

  async function detect(server: Server) {
    setConfirmation(undefined)
    setRunning(server.id)
    try {
      const { status, body } = await transport.post('/execution/mcp-probe', {
        workspaceId, id: server.id, revision: server.revision, confirmed: true,
      })
      setResults(previous => ({ ...previous, [server.id]: status === 200 ? body as Probe : { status: 'failed', tools: [] } }))
    } catch {
      setResults(previous => ({ ...previous, [server.id]: { status: 'failed', tools: [] } }))
    } finally { setRunning(undefined) }
  }

  return <section aria-label='MCP 服务'>
    <button type='button' disabled={Boolean(running)} onClick={() => setGeneration(value => value + 1)}>刷新清单</button>
    {error ? <p role='alert'>无法读取 MCP 清单。请检查 AtlasCode 是否支持 MCP v1 接口。</p>
      : !inventory ? <p role='status'>正在读取 MCP 清单…</p>
      : inventory.servers.length === 0 ? <p>当前工作区没有 MCP 配置。</p> : <ul className='webcode-mcp-list'>
        {inventory.servers.map(server => {
          const result = results[server.id]
          return <li key={server.id}>
            {/* W-UI1 T5：图标/文本双通道（color-not-only）——图标装饰性
                aria-hidden，启用/禁用文义仍由「已配置/已禁用」文本承载。 */}
            <strong>
              <span className='webcode-mcp-status' data-enabled={server.enabled}>
                {server.enabled ? <PlugsConnected size={16} weight='fill' aria-hidden='true' /> : <Plug size={16} aria-hidden='true' />}
              </span>
              {server.name}
            </strong>
            <p>{server.scope} · {server.transport} · {server.enabled ? '已配置' : '已禁用'}</p>
            {server.enabled && <p role='status'>{running === server.id ? '正在检测…' : labels[result?.status ?? ''] ?? '未检测'} · 当前任务可用性未知</p>}
            {result?.tools.length > 0 && <p>检测到工具 {result.tools.join('、')}</p>}
            {inventory.canProbe && server.enabled && server.transport === 'stdio' && <button type='button' disabled={Boolean(running || confirmation)} onClick={() => setConfirmation(server)}>检测 {server.name}</button>}
          </li>
        })}
      </ul>}
    {confirmation && <div role='group' aria-label='确认检测'>
      <p>检测 {confirmation.name} 可能启动本地服务进程或建立网络连接。</p>
      <button type='button' onClick={() => void detect(confirmation)}>确认检测</button>
      <button type='button' onClick={() => setConfirmation(undefined)}>取消</button>
    </div>}
  </section>
}
