// W-USE-1 格 5（④ 新建会话）—— 会话列新建会话入口（纯投影）。
// gate（终审 Critical 1 修形）：**配置面非流相**——创建不依赖打开会话
// （空实例 sessionId 缺 → attach disabled，phase gate 即死端）；挂点装配
// 即 gate（config.execution 缺 → 控制器不构造 → 组件不挂，pw leg B 实证
// 404 族），本组件不再持 phase。workspaces 空 → 零渲染（WorkspaceListPanel
// fail-closed 同族）。工作区解析：单 workspace 无选择 → auto 唯一项（空
// 实例首屏死端消除）；多 workspace 无选择 → hint 面 + 提交禁用（不杜撰
// 绑定）。纪律：选择 ≠ 授权——服务端逐命令 workspaceAuth（E1）对表不变；
// 创建错误面 = status.error 同族（data-new-session-error 行，input 文本
// 失败保留）。pending（终审 Important 3/S3）：在途禁提交 + 输入只读 +
// 重入守卫——创建回合引擎真跑，秒级在途，双击即双 spawn。
// W-USE-2 T4（S5）：form submit 形（对齐 Composer 既有形——Enter 经 form
// 原生提交）+ observeComposition IME 防误发（中文输入法 composition 期间
// Enter 是候选确认键，不触发提交；含 compositionend 后迟到的闭合 keydown 边）。
import { useEffect, useRef, useState } from 'react'
import { observeComposition } from '@atlasweb/web-primitives'

export interface NewSessionPanelProps {
  workspaces: Array<{ workspaceId: string }>
  selectedWorkspaceId: string | null
  /** 创建面拒绝明示（status.error 同族；挂点未装配则组件不在场）。 */
  createError?: { code: string; message: string }
  /** W-DLV-1 T1 派生源（在场 → 复选「从「<title>」派生」；null = 零复选，
   *  现状形零回归）。源 = exec ready ∧ 已 attach 会话 ∧ 列表行 title。 */
  derive?: { sessionId: string; title: string } | null
  onCreate(workspaceId: string, text: string, forkFromSessionId?: string): void | Promise<void>
}

/** 工作区解析（单 auto / 多需选择 / 空或选择不在列表内不杜撰 → null）。 */
export function resolveCreateWorkspace(
  workspaces: Array<{ workspaceId: string }>,
  selectedId: string | null,
): string | null {
  if (workspaces.length === 1) return workspaces[0]!.workspaceId
  if (selectedId !== null && workspaces.some(w => w.workspaceId === selectedId)) return selectedId
  return null
}

export function NewSessionPanel({ workspaces, selectedWorkspaceId, createError, derive, onCreate }: NewSessionPanelProps) {
  // workspaces 空 → 零渲染（无授权工作区 = 无创建目标，fail-closed）。
  if (workspaces.length === 0) return null
  return (
    <NewSessionForm
      workspaces={workspaces}
      selectedWorkspaceId={selectedWorkspaceId}
      createError={createError}
      derive={derive}
      onCreate={onCreate}
    />
  )
}

function NewSessionForm({ workspaces, selectedWorkspaceId, createError, derive, onCreate }: NewSessionPanelProps) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  // W-DLV-1 T1：派生复选（默认不勾 = 现状形；勾选 → onCreate 携
  // derive.sessionId）。工作区锁 binding 工作区（§2 钉）：面板内本无选择器
  // （解析 = 单 auto/选中项，hint 面），锁语义 = 解析规则不因勾选放宽——
  // 未选工作区（多 ws 未选）勾派生 → workspaceId null → hint + 禁提交
  // （不杜撰跨 ws 绑定；fork 源 id 引擎按 cwd 工程目录键检索）。
  const [deriveOn, setDeriveOn] = useState(false)
  const workspaceId = resolveCreateWorkspace(workspaces, selectedWorkspaceId)
  // IME 防误发：composition 生命周期观察（primitives keyboard-composition——
  // 含 compositionend 后迟到闭合 keydown 边）；挂载即观察，卸载即 dispose。
  const compositionRef = useRef<ReturnType<typeof observeComposition> | null>(null)
  useEffect(() => {
    const composition = observeComposition(document)
    compositionRef.current = composition
    return () => { composition.dispose(); compositionRef.current = null }
  }, [])
  const submit = (): void => {
    if (pending || workspaceId === null || text.trim().length === 0) return
    const forkFromSessionId = deriveOn && derive !== null && derive !== undefined ? derive.sessionId : undefined
    setPending(true)
    // 成功清输入、失败保留（Composer 同族）；错误面由 status.error 承载
    // （props 回流 data-new-session-error）；finally 释放在途（失败可重试）。
    void (async () => {
      await onCreate(workspaceId, text, forkFromSessionId)
      setText('')
    })().catch(() => {}).finally(() => setPending(false))
  }
  return (
    <div className='webcode-new-session' data-new-session-panel>
      <div className='webcode-new-session-title'>新建会话</div>
      {createError !== undefined && (
        <div className='webcode-new-session-error' data-new-session-error role='alert'>{createError.message}</div>
      )}
      {workspaceId === null && (
        <div className='webcode-new-session-hint' data-new-session-hint>请先选择工作区再新建会话</div>
      )}
      {/* W-DLV-1 T1 派生复选：在场才渲染（derive null/缺省 = 零复选，现状形
          零回归）；勾选 = 创建回合携 --resume <源> --fork-session（引擎保留
          新 id，父转录零改写）。 */}
      {derive !== null && derive !== undefined && (
        <label className='webcode-new-session-derive' data-new-session-derive>
          <input
            type='checkbox'
            data-new-session-derive-check
            checked={deriveOn}
            disabled={pending}
            onChange={e => setDeriveOn(e.target.checked)}
          />
          <span>从「{derive.title}」派生</span>
        </label>
      )}
      {/* form submit 形：Enter 原生提交（submit 钮 type=submit 同族）；
          IME guard 在 keydown 捕获相 preventDefault 拦下 form 提交。 */}
      <form
        className='webcode-new-session-form'
        data-new-session-form
        onSubmit={event => {
          event.preventDefault()
          submit()
        }}
      >
        <input
          className='webcode-new-session-input'
          data-new-session-input
          type='text'
          placeholder='首条消息…'
          value={text}
          disabled={pending}
          onChange={e => setText(e.target.value)}
          onKeyDown={event => {
            if (compositionRef.current?.guards(event.nativeEvent) === true) event.preventDefault()
          }}
        />
        <button
          className='webcode-new-session-submit'
          data-new-session-submit
          type='submit'
          disabled={workspaceId === null || pending}
        >新建会话</button>
      </form>
    </div>
  )
}
