import { useEffect, useRef, useState } from 'react'
import type { ExecutionTransport } from '../execution/executionController'

type Provider = { id: string; baseUrl: string | null; protocol: string; models: string[]; hasKey: boolean }
type Role = { id: string; configuredRef: string | null; effectiveRef: string | null; source: string | null }
type Snapshot = { revision: string; providers: Provider[]; roles: Role[]; editable: boolean; view?: Cs1View; viewDropped?: boolean }
// W45 卡 1 CS1（0.1.171+ additive view）——宿主已严格校验，此处仅显文消费。
export type Cs1View = {
  cwd_realpath: string
  default_model_ref: string | null
  default_model_source: string | null
  providers: Array<{ id: string; origin: string; source: string; writable_via_cli: boolean; policy_locked: boolean; baseUrl: string | null; protocol: string | null; models: string[]; hasKey: boolean }>
  settings_file_errors: Array<{ source: string; code: string }>
}

/** 整面失败分立显文（裁 A：unavailable = 消费分立态业务形，与接口故障文案
 * 分立 + 重试入口；禁伪空表由「不渲染表单」承担）。 */
export function providerReadFailureMessage(data?: { status?: string } | null): string | null {
  if (data?.status === 'unavailable') return '设置读取暂不可用（引擎无法无损投影当前配置）。请稍后点击「刷新配置」重试。'
  if (!data) return null
  return '无法读取模型配置。请检查 AtlasCode 是否支持设置接口。'
}

/** CS1 view 显文块——零 view（旧引擎）渲染零输出（基座守恒）；viewDropped
 * = 宿主校验未过注记（零伪 view）。 */
export function ProviderViewSection({ view, viewDropped }: { view: Cs1View | null; viewDropped: boolean }) {
  if (viewDropped) return <p data-cs1-view='dropped'>引擎返回的视图数据未通过宿主校验，已按基座字段显示。</p>
  if (!view) return null
  return <div data-cs1-view='ok'>
    <p>默认模型 {view.default_model_ref ?? '未知'}{view.default_model_source ? ` · 来源 ${view.default_model_source}` : ' · 来源未知'}</p>
    {view.providers.length > 0 && <ul>
      {view.providers.map(p => <li key={p.id} data-cs1-provider-origin={p.origin} data-cs1-provider-policy-locked={p.policy_locked ? 'true' : 'false'}>
        {p.id} · 声明源 {p.origin} · 生效源 {p.source}
        {!p.writable_via_cli && ' · 本接口只读'}
        {p.policy_locked && ' · 策略锁定'}
      </li>)}
    </ul>}
    {view.settings_file_errors.map(e => <p key={`${e.source}:${e.code}`}>{`配置文件读取异常：${e.source}: ${e.code}`}</p>)}
  </div>
}

const empty = { id: '', baseUrl: '', protocol: 'openai-completions', models: '' }
const messages: Record<string, string> = {
  connected: '连接测试通过', conflict: '配置已被其他进程修改。请刷新配置后核对草稿。',
  invalid: '引擎拒绝无效配置', denied: '被引擎策略拒绝', auth_required: '认证失败，请检查密钥',
  model_unavailable: '所选模型不可用', timeout: '连接测试超时', failed: '连接测试失败',
}

export interface ProviderDraft {
  dirty: boolean
  busy: boolean
  canSave: boolean
  save(): Promise<boolean>
}

const parseModels = (text: string) => [...new Set(text.split(/\r?\n/).map(value => value.trim()).filter(Boolean))]

export function ProviderSettingsPanel({ transport, workspaceId, onDraft }: {
  transport: Pick<ExecutionTransport, 'post'>; workspaceId: string; onDraft?(draft?: ProviderDraft): void
}) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [draft, setDraft] = useState(empty)
  const [original, setOriginal] = useState(empty)
  const [selected, setSelected] = useState<string | null>(null)
  const [roleEdits, setRoleEdits] = useState<Record<string, string>>({})
  const [credential, setCredential] = useState('')
  const [testModel, setTestModel] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mutating, setMutating] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [message, setMessage] = useState('正在读取配置…')

  async function read(afterSave = false): Promise<boolean> {
    setBusy(true)
    setConfirm(false)
    try {
      const { status, body } = await transport.post('/execution/provider-read', { workspaceId })
      const data = body as Snapshot & { status?: string; view?: Cs1View; viewDropped?: boolean }
      if (status !== 200 || data?.status !== 'ok' || !Array.isArray(data.providers) || !Array.isArray(data.roles)) {
        const failure = providerReadFailureMessage(data)
        setMessage(failure ?? '无法读取模型配置。')
        if (afterSave) setConflict(true)
        return false
      }
      setSnapshot(data)
      setConflict(false)
      if (!afterSave && snapshot && snapshot.revision !== data.revision) {
        const latest = data.providers.find(provider => provider.id === selected)
        if (selected && !latest) {
          setConflict(true)
          setMessage('该供应商已被移除。草稿仍保留，请核对后重新选择供应商。')
          return false
        }
        const base = latest ? {
          id: latest.id, baseUrl: latest.baseUrl ?? '', protocol: latest.protocol, models: latest.models.join('\n'),
        } : empty
        setDraft(current => ({
          id: selected ? base.id : current.id,
          baseUrl: current.baseUrl === original.baseUrl ? base.baseUrl : current.baseUrl,
          protocol: current.protocol === original.protocol ? base.protocol : current.protocol,
          models: current.models === original.models ? base.models : current.models,
        }))
        setOriginal(base)
        setMessage('已读取最新配置。请核对保留的修改后再保存。')
      } else setMessage(afterSave ? '已保存，生效配置已刷新。' : '')
      return true
    } catch {
      if (afterSave) setConflict(true)
      setMessage(afterSave ? '引擎已接受保存。回读失败，请刷新配置后核对结果。' : '无法读取模型配置。请检查 AtlasCode 是否支持设置接口。')
      return false
    }
    finally { setBusy(false) }
  }

  useEffect(() => { void read() }, [workspaceId, transport])

  const existing = snapshot?.providers.find(p => p.id === selected)
  const savedModel = existing?.models.includes(testModel) ? testModel : existing?.models[0] ?? ''
  const changes = Object.entries(roleEdits).filter(([id, ref]) =>
    snapshot?.roles.some(role => role.id === id && (role.configuredRef ?? '').trim() !== ref.trim()))
  const items = parseModels(draft.models)
  const modelsChanged = JSON.stringify(items) !== JSON.stringify(existing?.models ?? [])
  const baseUrlChanged = draft.baseUrl.trim() !== (existing?.baseUrl ?? '').trim()
  const protocolChanged = draft.protocol.trim() !== (existing?.protocol ?? empty.protocol)
  const providerChanged = Boolean(draft.id.trim() && !existing) || baseUrlChanged || protocolChanged || modelsChanged || !!credential
  const policy = snapshot?.view?.providers.find(provider => provider.id === existing?.id)
  const providerEditable = !!snapshot?.editable && (!policy || (policy.writable_via_cli && !policy.policy_locked))
  const dirty = providerChanged || changes.length > 0
  const canSave = !!snapshot?.editable && !busy && !conflict && dirty &&
    (!providerChanged || (providerEditable && !!draft.id.trim()))
  const [selectNext, setSelectNext] = useState<{ provider?: Provider }>()
  const saveRef = useRef<() => Promise<boolean>>(() => Promise.resolve(false))
  saveRef.current = () => submit(false)
  useEffect(() => {
    onDraft?.({ dirty, busy: mutating, canSave, save: () => saveRef.current() })
  }, [onDraft, dirty, mutating, canSave])
  useEffect(() => () => onDraft?.(undefined), [onDraft])

  function select(provider?: Provider) {
    setSelected(provider?.id ?? null)
    const fields = provider ? { id: provider.id, baseUrl: provider.baseUrl ?? '', protocol: provider.protocol, models: provider.models.join('\n') } : empty
    setDraft(fields)
    setOriginal(fields)
    setConflict(false)
    setCredential('')
    setTestModel('')
    setConfirm(false)
  }

  async function submit(test: boolean) {
    if (!snapshot?.editable || busy || conflict || (!test && !canSave)) return false
    setMutating(true)
    setBusy(true)
    setConfirm(false)
    const input = test ? { revision: snapshot.revision, providerId: existing?.id, modelId: savedModel } : {
      revision: snapshot.revision,
      ...(providerChanged ? {
        provider: { id: draft.id.trim(),
          ...(!existing || baseUrlChanged ? { baseUrl: draft.baseUrl.trim() } : {}),
          ...(!existing || protocolChanged ? { protocol: draft.protocol.trim() } : {}),
          ...(!existing || modelsChanged ? { models: items } : {}),
          ...(credential ? { credential: { operation: 'replace', value: credential } } : {}),
        },
      } : {}),
      ...(changes.length ? { roles: changes.map(([id, ref]) => ({ id, ref: ref.trim() || null })) } : {}),
    }
    setMessage(test ? '正在测试连接…' : '正在保存…')
    try {
      const result = await transport.post('/execution/provider-' + (test ? 'test' : 'update'), {
        workspaceId, input, ...(test ? { confirmed: true } : {}),
      })
      const status = (result.body as { status?: string } | null)?.status
      if (result.status !== 200 || !status) throw new Error()
      if (!test && status === 'ok') {
        const verified = await read(true)
        if (!verified) {
          setMessage('引擎已接受保存。回读失败，请刷新配置后核对结果。')
          return false
        }
        setCredential('')
        setRoleEdits({})
        select()
        return true
      } else {
        if (status === 'conflict') setConflict(true)
        setMessage(messages[status] ?? '操作未完成')
        return false
      }
    } catch {
      if (!test) setConflict(true)
      setMessage('操作结果待核实。请刷新配置后再试，输入已保留。')
      return false
    }
    finally { setMutating(false); setBusy(false) }
  }

  return <section aria-label='模型与供应商' className='web-code-provider-settings'>
    <button type='button' disabled={busy} onClick={() => void read()}>刷新配置</button>
    {message && <p role='status'>{message}</p>}
    <ProviderViewSection view={snapshot?.view ?? null} viewDropped={snapshot?.viewDropped === true} />
    {snapshot && <>
      <fieldset disabled={busy}>
        <legend>用户级供应商</legend>
        <label>供应商
          <select value={selected ?? ''} onChange={e => {
            const provider = snapshot.providers.find(item => item.id === e.currentTarget.value)
            if (providerChanged) setSelectNext({ provider })
            else select(provider)
          }}>
            <option value=''>{snapshot.editable ? '新增供应商' : '选择供应商'}</option>
            {snapshot.providers.map(p => <option key={p.id} value={p.id}>{p.id}</option>)}
          </select>
        </label>
        {selectNext && <div role='group' aria-label='确认切换供应商'>
          <p>当前供应商有未保存修改。</p>
          <button type='button' onClick={() => setSelectNext(undefined)}>继续编辑</button>
          <button type='button' onClick={() => { select(selectNext.provider); setSelectNext(undefined) }}>放弃供应商更改</button>
        </div>}
        {!providerEditable && <p>{policy?.policy_locked ? '供应商受策略锁定。' : '当前供应商只读。'}</p>}
        <label>供应商 ID<input value={draft.id} disabled={!providerEditable || selected !== null} onChange={e => setDraft({ ...draft, id: e.target.value })} /></label>
        <label>服务地址<input value={draft.baseUrl} readOnly={!providerEditable} placeholder={existing?.baseUrl === null ? '地址已隐藏，留空保留' : undefined} onChange={e => setDraft({ ...draft, baseUrl: e.target.value })} /></label>
        <label>协议<input value={draft.protocol} readOnly={!providerEditable} onChange={e => setDraft({ ...draft, protocol: e.target.value })} /></label>
        <label>模型 ID（每行一个）<textarea value={draft.models} readOnly={!providerEditable} onChange={e => setDraft({ ...draft, models: e.target.value })} /></label>
        {providerEditable && <label>新密钥<input type='password' autoComplete='new-password' value={credential}
          placeholder={existing?.hasKey ? '已配置，留空保留当前密钥' : '未配置'} onChange={e => setCredential(e.target.value)} /></label>}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>模型角色</legend>
        {snapshot.roles.map(role => <div key={role.id}>
          <label>{role.id} 用户配置<input value={roleEdits[role.id] ?? role.configuredRef ?? ''}
            readOnly={!snapshot.editable} placeholder='继承默认'
            onChange={e => setRoleEdits({ ...roleEdits, [role.id]: e.target.value })} /></label>
          <p>当前生效 {role.effectiveRef ?? '未知'}{role.source ? ' · 来源 ' + role.source : ' · 来源未知'}</p>
        </div>)}
      </fieldset>
      {snapshot.editable && <button type='button' disabled={!canSave}
        onClick={() => void submit(false)}>保存修改</button>}
      {snapshot.editable && existing && savedModel && <fieldset disabled={busy || conflict}>
        <legend>测试已保存的配置</legend>
        <label>测试模型<select value={savedModel} onChange={e => { setTestModel(e.target.value); setConfirm(false) }}>
          {existing.models.map(model => <option key={model}>{model}</option>)}
        </select></label>
        <button type='button' onClick={() => setConfirm(true)}>测试连接</button>
        {confirm && <div role='group' aria-label='确认连接测试'>
          <p>将向 {existing.id} 的 {savedModel} 发送一次真实推理请求，可能产生费用。</p>
          <button type='button' onClick={() => void submit(true)}>确认测试</button>
          <button type='button' onClick={() => setConfirm(false)}>取消</button>
        </div>}
      </fieldset>}
    </>}
  </section>
}
