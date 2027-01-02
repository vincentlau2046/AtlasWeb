import { useEffect, useState } from 'react'
import { toolLabels } from './activityLabels'

const outcomes = { reported: '已返回', error: '失败', unknown: '未收到结果' }
export type ConversationTool = { id: string; name: string; outcome: keyof typeof outcomes; path?: string; file?: true }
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

export function ConversationToolTrail({ tools, openFile }: {
  tools: ConversationTool[]
  openFile?: (path: string) => void
}) {
  const labels = [...new Set(tools.map(tool => toolLabels.get(tool.name) ?? '工具操作'))]
  const preview = labels.slice(0, 2).join(' · ') + (labels.length > 2 ? '等' : '')
  const onlyPath = tools.length === 1 ? tools[0]?.path : undefined
  return <details className="conversation-work-details" data-tool-trail>
    <summary><span>{preview}</span><small>{onlyPath ?? `${tools.length} 项`}</small></summary>
    <ul aria-label="Atlas 的工具操作">
      {tools.map(({ id, name, path, file, outcome }) => <li key={id} data-work-tool={name}>
        <div>
          <span>{toolLabels.get(name) ?? '工具操作'}</span>
          {path && (file && outcome === 'reported' && openFile
            ? <button type="button" className="conversation-work-path" aria-label={`查看 ${path}`}
                onClick={() => openFile(path)}>{path}</button>
            : <code>{path}</code>)}
        </div>
        <small>{outcomes[outcome]}</small>
      </li>)}
    </ul>
  </details>
}
