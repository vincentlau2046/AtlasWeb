export interface ModeSlotProps {
  current: { id: string; label: string }
  destinations?: ReadonlyArray<{ id: string; label: string; open: () => void }>
}

export function ModeSlot({ current, destinations = [] }: ModeSlotProps) {
  const alternatives = destinations.filter(mode => mode.id !== current.id)
  if (!alternatives.length) return <span aria-label='当前产品模式'>{current.label}</span>
  return <label>
    <span>产品模式</span>
    <select value={current.id} onChange={event => {
      alternatives.find(mode => mode.id === event.currentTarget.value)?.open()
    }}>
      <option value={current.id}>{current.label}</option>
      {alternatives.map(mode => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
    </select>
  </label>
}

export function modeDraftKey(projectId: string, modeId = 'code') {
  return modeId === 'code'
    ? 'atlasweb.drafts.' + projectId
    : 'atlasweb.mode-drafts.' + JSON.stringify([modeId, projectId])
}
