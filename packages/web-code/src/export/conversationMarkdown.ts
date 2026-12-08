// W-SHARE-1 T2: 会话 Markdown 序列化（纯函数）。工单 v1.1 @2fcbf06 T2——
// 逐消息 `## User` / `## Assistant`（+ createdAt ISO 斜杠注记，null 省略）；
// system 消息以 `> (system) …` 引用行（罕见角色，不专设标题级——工单 §5-5）；
// blocks：TextBlockVM 原文直入（代码围栏原文已在 text 内），ThinkingBlockVM
// 默认排除（§5-2 隐私默认；候选 v1.1 增「含思考导出」显式 opt-in），
// ActivityBlockVM / AnnotationVM 排除（活动噪声；annotations skip 记录
// 不入正文）。消费面 = T3 菜单项（primitives writeClipboard + copied
// 反馈 label，组件态）。
import type { ConversationModel, MessageVM } from '../projection.ts'

/** 消息正文 = text 块按序 '\n\n' 连接（messagePlainText 同形——视图复制先例）。 */
function messageBody(message: MessageVM): string {
  return message.blocks
    .filter(block => block.kind === 'text')
    .map(block => block.text)
    .join('\n\n')
}

/**
 * Serialize the conversation to Markdown for clipboard copy.
 * @param conversation - the conversation model (thinking/activity/annotation
 *   excluded by default per §5-2).
 * @returns the Markdown source ('' when no renderable messages).
 */
export function conversationToMarkdown(conversation: ConversationModel): string {
  const parts: string[] = []
  for (const message of conversation.messages) {
    const body = messageBody(message)
    if (message.role === 'system') {
      if (body.length > 0) {
        const quoted = body.split('\n').map(line => `> ${line}`).join('\n')
        parts.push(quoted.replace(/^> /, '> (system) '))
      }
      continue
    }
    const heading = message.role === 'user' ? '## User' : '## Assistant'
    parts.push(message.createdAt !== null ? `${heading} / ${message.createdAt}\n\n${body}` : `${heading}\n\n${body}`)
  }
  return parts.join('\n\n')
}
