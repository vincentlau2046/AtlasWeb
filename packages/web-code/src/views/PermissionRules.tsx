import { useEffect, useState } from 'react'

export function PermissionRules({ workspaceId, revision }: { workspaceId: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [reload, setReload] = useState(0)
  const [rules, setRules] = useState<Array<{ id: string; name: string; scope: string }>>()
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    const abort = new AbortController()
    fetch('/execution/permission-rules?' + new URLSearchParams({ workspaceId }), { signal: abort.signal })
      .then(async res => {
        const value = await res.json()
        if (!abort.signal.aborted) setRules(res.ok && Array.isArray(value.rules) ? value.rules : undefined)
      }).catch(() => { if (!abort.signal.aborted) setRules(undefined) })
    return () => abort.abort()
  }, [workspaceId, open, reload, revision])

  async function revoke(ruleId: string) {
    setBusy(true)
    try {
      const reply = await fetch('/execution/permission-rules-revoke', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId, ruleId, confirmed: true }) })
      const value = await reply.json()
      setMessage(reply.ok && value.revoked === true ? '已撤销规则。' : '撤销未确认，请刷新规则列表。')
    } catch { setMessage('撤销未确认，请刷新规则列表。') }
    finally { setBusy(false); setConfirm(undefined); setReload(value => value + 1) }
  }

  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>授权规则</summary>
    {message && <p role="status">{message}</p>}
    {!rules ? <p>规则暂未加载。</p> : !rules.length ? <p>此工作区暂无授权规则。</p> : <ul>
      {rules.map(rule => <li key={rule.id}>
        <span>{rule.name} · {rule.scope === 'workspace' ? '工作区' : '会话'}</span>
        {confirm === rule.id
          ? <button type="button" disabled={busy} onClick={() => void revoke(rule.id)}>确认撤销</button>
          : <button type="button" disabled={busy} onClick={() => setConfirm(rule.id)}>撤销</button>}
      </li>)}
    </ul>}
    <button type="button" disabled={busy} onClick={() => setReload(value => value + 1)}>刷新规则</button>
  </details>
}
