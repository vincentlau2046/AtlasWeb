import { useEffect, useState } from 'react'
import { toolLabels } from './activityLabels'

const outcomes = { reported: '已返回', error: '失败', unknown: '未收到结果' }
export type ConversationTool = { id: string; name: string; outcome: keyof typeof outcomes; path?: string; file?: true
  searchFiles?: { paths: string[]; partial?: true }; outputAvailable?: true; readLines?: { first: number; last: number } }
type ActivityReport = { messages: Array<{ messageId: string; tools: ConversationTool[] }> }

export function useConversationActivity(workspaceId: string | null, sessionId: string | null, revision: string | undefined, running: boolean) {
  const key = JSON.stringify([workspaceId, sessionId])
  const [report, setReport] = useState<{ key: string; records: ReadonlyMap<string, ConversationTool[]> }>()
  useEffect(() => {
    if (!workspaceId || !sessionId || running) return
    const request = new AbortController()
    const query = new URLSearchParams({ workspaceId, sessionId })
    void fetch('/execution/conversation-activity?' + query, {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(4000)]),
    }).then(async response => {
      if (!response.ok || request.signal.aborted) return
      const { messages } = await response.json() as ActivityReport
      if (!request.signal.aborted) setReport({ key, records: new Map(messages.map(row => [row.messageId, row.tools])) })
    }).catch(() => {})
    return () => request.abort()
  }, [key, workspaceId, sessionId, revision, running])
  return report?.key === key ? report.records : undefined
}

export type AgentHistoryAddress = { workspaceId: string; sessionId: string; userMessageId: string }

type CommandAddress = { workspaceId: string; sessionId: string; messageId: string }

export function ConversationToolTrail({ tools, openFile, history, commandAddress }: {
  tools: ConversationTool[]
  openFile?: (path: string, options?: { line?: number }) => void
  history?: AgentHistoryAddress
  commandAddress?: CommandAddress
}) {
  const labels = [...new Set(tools.map(tool => toolLabels.get(tool.name) ?? '工具操作'))]
  const preview = labels.slice(0, 2).join(' · ') + (labels.length > 2 ? '等' : '')
  const onlyPath = tools.length === 1 ? tools[0]?.path : undefined
  return <details className="conversation-work-details" data-tool-trail>
    <summary><span>{preview}</span><small>{onlyPath ?? `${tools.length} 项`}</small></summary>
    <ul aria-label="Atlas 的工具操作">
      {tools.map(({ id, name, path, file, outcome, searchFiles, outputAvailable, readLines }) => <li key={id} data-work-tool={name}>
        <div>
          <span>{toolLabels.get(name) ?? '工具操作'}</span>
          {path && (file && outcome === 'reported' && openFile
            ? <button type="button" className="conversation-work-path" aria-label={`查看 ${path}`}
                onClick={() => openFile(path, { line: readLines?.first })}>{path}</button>
            : <code>{path}</code>)}
          {readLines && <small>读取时第 {readLines.first}{readLines.last !== readLines.first && `–${readLines.last}`} 行</small>}
          {searchFiles && <div className="conversation-search-files" role="group" aria-label="匹配文件">
            {searchFiles.paths.map(match => openFile
              ? <button key={match} type="button" className="conversation-work-path" aria-label={`查看 ${match}`}
                  onClick={() => openFile(match)}>{match}</button>
              : <code key={match}>{match}</code>)}
            {searchFiles.partial ? <small>仅展示部分结果</small>
              : searchFiles.paths.length === 0 && <small>没有匹配文件</small>}
          </div>}
          {commandAddress && outputAvailable && <CommandOutput key={JSON.stringify([commandAddress, id])} address={commandAddress} toolId={id} />}
        </div>
        <small>{outcomes[outcome]}</small>
      </li>)}
    </ul>
    {history && tools.some(tool => tool.name === 'Agent') && <AgentHistory key={JSON.stringify(history)} address={history} />}
  </details>
}


const liveCategories = {
  read: '读取文件', search: '搜索', list: '查找文件', write: '写入文件',
  edit: '编辑文件', shell: '运行命令', agent: '委派子任务',
}
const liveStatuses = {
  requested: '已请求', started: '进行中', succeeded: '完成', failed: '失败',
  not_started: '未开始', deferred: '已延后', unknown: '待核实',
}
const agentStatuses = {
  running: '进行中', stopping: '正在停止', completed: '完成', failed: '失败', cancelled: '已停止', unknown: '待核实',
}
type LiveTools = { turnId: string; agents?: Array<{ id: string; name: string; status: keyof typeof agentStatuses; canStop?: boolean }>; tools: Array<{
  id: string; category: keyof typeof liveCategories; status: keyof typeof liveStatuses; path?: string
}> }

export function LiveToolTrail({ workspaceId, sessionId, turnId }: {
  workspaceId: string; sessionId: string; turnId: string
}) {
  const [snapshot, setSnapshot] = useState<LiveTools>()
  const [stopPending, setStopPending] = useState<string>()
  const [stopNotice, setStopNotice] = useState<{ agentId: string; message: string }>()
  async function stopAgent(agentId: string) {
    setStopPending(agentId)
    setStopNotice(undefined)
    try {
      const response = await fetch('/execution/agent-stop', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, sessionId, turnId, agentId, requestId: crypto.randomUUID() }),
        signal: AbortSignal.timeout(4000),
      })
      if (!response.ok) throw new Error('Agent stop unavailable')
      const { state } = await response.json() as { state?: string }
      const message = state === 'submitted' || state === 'accepted' || state === 'in_flight'
        ? '已提交停止请求，等待引擎确认。' : '停止状态待核实。'
      setStopNotice({ agentId, message })
    } catch {
      setStopNotice({ agentId, message: '停止状态待核实。' })
    } finally {
      setStopPending(undefined)
    }
  }
  useEffect(() => {
    const lifetime = new AbortController()
    const query = new URLSearchParams({ workspaceId, sessionId })
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const response = await fetch('/execution/tool-activity?' + query, {
          signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(4000)]),
        })
        if (response.ok) {
          const data = await response.json() as LiveTools
          if (!lifetime.signal.aborted && data.turnId === turnId) setSnapshot(data)
        }
      } catch { /* Keep the most recent verified activity until the next read. */ }
      if (!lifetime.signal.aborted) timer = setTimeout(refresh, 750)
    }
    void refresh()
    return () => { lifetime.abort(); clearTimeout(timer) }
  }, [workspaceId, sessionId, turnId])

  if (snapshot?.turnId !== turnId) return null
  const agents = snapshot.agents ?? []
  if (!snapshot.tools.length && !agents.length) return null
  const latest = snapshot.tools.at(-1)
  return <details className="conversation-work-details" data-live-tool-trail>
    <summary>执行活动 <small>{snapshot.tools.length ? `${snapshot.tools.length} 项 · ${liveCategories[latest!.category]}` : ''}{agents.length ? ` · ${agents.length} 个子代理` : ''}</small></summary>
    <ul aria-label="本轮执行活动">
      {snapshot.tools.map(tool => <li key={tool.id}>
        <div>{liveCategories[tool.category]} {tool.path && <code>{tool.path}</code>}</div>
        <small>{liveStatuses[tool.status]}</small>
      </li>)}
      {agents.map(agent => <li key={agent.id} data-direct-agent={agent.id} data-agent-status={agent.status}>
        <div>{agent.name || '子代理'}</div>
        <small>{agentStatuses[agent.status]}</small>
        {agent.canStop && <button type="button" className="conversation-work-path"
          aria-label={`停止 ${agent.name || '子代理'}`} disabled={!!stopPending}
          onClick={() => void stopAgent(agent.id)}>停止</button>}
        {stopNotice?.agentId === agent.id && (agent.status === 'running' || agent.status === 'stopping') &&
          <span role="status">{stopNotice.message}</span>}
      </li>)}
    </ul>
  </details>
}


function AgentHistory({ address }: { address: AgentHistoryAddress }) {
  const [result, setResult] = useState<'idle' | 'loading' | 'unavailable' | Array<{
    id: string; name: string; status: keyof typeof agentStatuses
  }>>('idle')
  async function load() {
    setResult('loading')
    try {
      const response = await fetch('/execution/turn-agent-history?' + new URLSearchParams(address),
        { signal: AbortSignal.timeout(6500) })
      if (!response.ok) throw new Error('agent history unavailable')
      const data = await response.json()
      setResult(data.agents)
    } catch { setResult('unavailable') }
  }
  if (Array.isArray(result)) return result.length ? <ul aria-label="历史子代理">
    {result.map(agent => <li key={agent.id} data-history-agent data-agent-status={agent.status}>
      <span>{agent.name || '子代理'}</span><small>{agentStatuses[agent.status]}</small>
    </li>)}
  </ul> : <p role="status">这轮没有可核实的子代理结果。</p>
  return <button className="conversation-work-path" type="button" onClick={() => void load()} disabled={result === 'loading'}>
    {result === 'loading' ? '正在读取子代理记录…' : result === 'unavailable' ? '重试读取子代理记录' : '查看子代理结果'}
  </button>
}


type Output = { stdout: string; stderr: string; exitCode?: number; interrupted: boolean; truncated: boolean }

function CommandOutput({ address, toolId }: { address: CommandAddress; toolId: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'unavailable' | Output>('idle')
  async function load() {
    setState('loading')
    try {
      const response = await fetch('/execution/command-output?' + new URLSearchParams({ ...address, toolId }),
        { signal: AbortSignal.timeout(4500) })
      if (!response.ok) throw new Error('command output unavailable')
      setState(await response.json())
    } catch { setState('unavailable') }
  }
  if (typeof state !== 'object') return <button type="button" className="conversation-work-path"
    onClick={() => void load()} disabled={state === 'loading'}>
    {state === 'idle' ? '查看命令输出' : state === 'loading' ? '正在读取命令输出…' : '重试读取命令输出'}
  </button>
  return <section className="conversation-command-output" aria-label="命令输出">
    <button type="button" className="conversation-work-path" onClick={() => setState('idle')}>收起命令输出</button>
    {state.interrupted ? <small>已中断</small> : state.exitCode !== undefined && <small>退出码 {state.exitCode}</small>}
    {state.stdout && <pre aria-label="标准输出">{state.stdout}</pre>}
    {state.stderr && <pre aria-label="标准错误">{state.stderr}</pre>}
    {!state.stdout && !state.stderr && <p>命令未返回输出。</p>}
    {state.truncated && <small>输出过长，仅展示开头。</small>}
  </section>
}
