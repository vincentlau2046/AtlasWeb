// W-0140 卡 1：AC-06 结构化答案通道问题卡片（纯展示层 SSR 可渲染——
// ConversationView 同族）。载荷透传零改写渲染；独立通道分立（零触碰
// ApprovalCard 审批卡面——type 分派读序 + 反向分集宿主同构判据）。
//
// **答案构造（P40 §8.2 wire 契约——annotations 面 review 注记①点名）**：
// - answers：全覆盖（单选 = label；多选 = labels join ', '；options 空题 =
//   自由补充文本即答案）
// - annotations[q]：选中项 option.preview → preview（选项预览回填——引擎
//   mapToolResult selected preview 消费契约）；自由补充文本 → notes
// - 脱敏（红线转述）：questions/answers/annotations 禁入日志/导出/诊断。
import { useRef, useState } from 'react'
import type { PendingAskEntry } from '../controller.ts'
import { askDraftShape, readAskDraft, saveAskDraft, type AskDraft } from './askDraft'
/** 选项 duck 型（引擎 AskUserQuestionOption 转写——preview 选项预览可选）。 */
export interface AskOption {
  label: string
  description?: string
  preview?: string
}

/** 提交构造（纯函数——TDD 直接承载 annotations.preview/notes 断言）。 */
export function buildAskAnswer(
  entry: PendingAskEntry,
  selections: ReadonlyMap<string, string[]>,
  notes: ReadonlyMap<string, string>,
): { answers: Record<string, string>; annotations: Record<string, { preview?: string; notes?: string }> } {
  const answers: Record<string, string> = {}
  const annotations: Record<string, { preview?: string; notes?: string }> = {}
  for (const q of entry.questions) {
    const text = typeof q.question === 'string' ? q.question : ''
    if (text.length === 0) continue
    const options = Array.isArray(q.options) ? q.options as AskOption[] : []
    const picked = selections.get(text) ?? []
    const note = notes.get(text) ?? ''
    const valid = picked.filter(p => options.some(o => o.label === p))
    if (options.length > 0) {
      if (q.multiSelect === true) answers[text] = valid.join(', ')
      else answers[text] = valid[0] ?? ''
    } else {
      answers[text] = note // options 空题 = 自由补充即答案
    }
    const annotation: { preview?: string; notes?: string } = {}
    const previewSource = options.find(o => o.label === (q.multiSelect === true ? valid[0] : answers[text]))
    if (previewSource?.preview !== undefined) annotation.preview = previewSource.preview
    if (note.length > 0) annotation.notes = note
    if (annotation.preview !== undefined || annotation.notes !== undefined) annotations[text] = annotation
  }
  return { answers, annotations }
}

export interface AskCardProps {
  entry: PendingAskEntry
  onAnswer?: (answers: Record<string, string>, annotations?: Record<string, { preview?: string; notes?: string }>) => void
  disabled?: boolean
  draftKey?: string
  draftStorage?: Storage | null
}

/** 选项勾选 reducer（纯——pw 活体交互后端；组件 useState 消费）：
 *  单选覆盖置 [label]；多选 toggle 加/去；异题隔离；原态零改写。 */
export function applySelection(prev: Map<string, string[]>, text: string, label: string, multiSelect: boolean): Map<string, string[]> {
  const next = new Map(prev)
  if (multiSelect) {
    const cur = next.get(text) ?? []
    next.set(text, cur.includes(label) ? cur.filter(l => l !== label) : [...cur, label])
  } else {
    next.set(text, [label])
  }
  return next
}

/** 自由补充 reducer（纯——写/覆盖，原态零改写）。 */
export function applyNote(prev: Map<string, string>, text: string, value: string): Map<string, string> {
  const next = new Map(prev)
  next.set(text, value)
  return next
}

export function AskCard(props: AskCardProps) {
  const shape = askDraftShape(props.entry)
  return <AskForm key={JSON.stringify([props.draftKey, props.entry.askId, shape])} {...props} shape={shape} />
}

function AskForm(props: AskCardProps & { shape: string }) {
  const [draft, setDraft] = useState(() => readAskDraft(props.draftStorage, props.draftKey, props.shape))
  const currentDraft = useRef(draft)
  function updateDraft(change: (current: AskDraft) => AskDraft) {
    const next = change(currentDraft.current)
    currentDraft.current = next
    setDraft(next)
    saveAskDraft(props.draftStorage, props.draftKey, props.shape, next)
  }
  const { selections, notes } = draft
  const { answers, annotations } = buildAskAnswer(props.entry, selections, notes)
  return (
    <div tabIndex={-1} role='group' aria-label='待回答的问题' className='web-code-ask-card' data-ask-card data-ask-id={props.entry.askId}>
      <strong>Atlas 需要你回答</strong>
      {props.entry.questions.map(q => {
        const text = typeof q.question === 'string' ? q.question : ''
        const header = typeof (q as { header?: unknown }).header === 'string' ? (q as { header: string }).header : ''
        const options = Array.isArray(q.options) ? q.options as AskOption[] : []
        const multiSelect = (q as { multiSelect?: unknown }).multiSelect === true
        return (
          <div key={text} className='web-code-ask-question' data-ask-question={text}>
            {header !== '' && <strong data-ask-header={header}>{header}</strong>}
            <p data-ask-text={text}>{text}</p>
            {options.map(o => (
              <div key={o.label} className='web-code-ask-option' data-ask-option={o.label}>
                <label>
                  <input
                    type={multiSelect ? 'checkbox' : 'radio'}
                    name={`ask-${props.entry.askId}-${text}`}
                    disabled={props.disabled}
                    checked={(selections.get(text) ?? []).includes(o.label)}
                    onChange={() => updateDraft(prev => ({
                      ...prev, selections: applySelection(prev.selections, text, o.label, multiSelect),
                    }))}
                  />
                  <span data-ask-option-label={o.label}>{o.label}</span>
                  {o.description !== undefined && <small data-ask-option-description={o.description}>{o.description}</small>}
                  {o.preview !== undefined && <code data-ask-option-preview={o.label}>{o.preview}</code>}
                </label>
              </div>
            ))}
            <input
              type='text' data-ask-notes={text} placeholder={options.length ? '自由补充（可空）' : '输入回答'} disabled={props.disabled}
              aria-label={`补充说明：${text}`} value={notes.get(text) ?? ''}
              onChange={event => {
                const value = event.currentTarget.value
                updateDraft(prev => ({ ...prev, notes: applyNote(prev.notes, text, value) }))
              }}
            />
          </div>
        )
      })}
      <div className='web-code-ask-actions'>
        <button
          type='button'
          data-ask-submit={props.entry.askId}
          disabled={props.disabled || Object.values(answers).some(v => !v.trim())}
          onClick={() => props.onAnswer?.(answers, Object.keys(annotations).length > 0 ? annotations : undefined)}
        >
          提交答案
        </button>
        <small data-ask-once-hint>请回答所有问题。提交后不可更改。</small>
      </div>
    </div>
  )
}
