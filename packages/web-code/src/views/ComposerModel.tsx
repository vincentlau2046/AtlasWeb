import { useEffect, useState } from 'react'
import type { ExecutionTransport } from '../execution/executionController'

type Catalog = {
  state: 'ready' | 'legacy' | 'failed'
  selectionAllowed?: boolean
  choices?: { ref: string; displayName: string; selectable: boolean; credentialStatus: string }[]
  effectiveDefault?: { status: string; ref?: string }
}

export function useModelCatalog(transport: Pick<ExecutionTransport, 'post'> | undefined, workspaceId: string | null, revision = 0) {
  const [state, setState] = useState<{ workspaceId: string; revision: number; catalog: Catalog }>()
  useEffect(() => {
    if (!transport || !workspaceId) return
    let active = true
    const save = (catalog: Catalog) => {
      if (active) setState({ workspaceId, revision, catalog })
    }
    void transport.post('/execution/models', { workspaceId }).then(
      ({ status, body }) => save(status === 200 ? body as Catalog : { state: 'failed' }),
      () => save({ state: 'failed' }),
    )
    return () => { active = false }
  }, [transport, workspaceId, revision])
  return state?.workspaceId === workspaceId && state.revision === revision ? state.catalog : undefined
}

export function ComposerModel({ catalog, value, onChange, disabled, running }: {
  catalog?: Catalog
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  running?: boolean
}) {
  const choices = catalog?.selectionAllowed === false ? [] : catalog?.choices?.filter(choice => choice.selectable) ?? []
  const defaultLabel = catalog?.state === 'failed' ? '模型列表不可用'
    : catalog?.state === 'legacy' || catalog?.selectionAllowed === false ? '跟随引擎默认'
    : catalog?.effectiveDefault?.ref ? '默认 · ' + catalog.effectiveDefault.ref
    : '跟随引擎默认'
  const label = running ? '下一轮模型' : '模型'
  return (
    <select className="webcode-composer-model" aria-label={label} title={label + (running ? '（当前回合保持原模型）' : '')}
      data-composer-model value={value} disabled={disabled || (choices.length === 0 && !value)}
      onChange={event => onChange(event.currentTarget.value)}>
      <option value="">{defaultLabel}</option>
      {value && !choices.some(choice => choice.ref === value) && <option value={value} disabled>{value}（已不可用）</option>}
      {choices.map(choice => <option key={choice.ref} value={choice.ref}>
        {choice.displayName}{choice.credentialStatus === 'missing' ? '（缺少凭据）' : ''}
      </option>)}
    </select>
  )
}
