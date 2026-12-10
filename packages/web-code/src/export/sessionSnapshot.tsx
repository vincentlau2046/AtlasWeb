// W-SHARE-1 T1: 会话 HTML 快照导出（纯客户端本地导出——工单 v1.1 @2fcbf06）。
// 快照源 = ConversationModel 非 DOM（虚拟滚动在案，DOM 快照丢窗外消息——
// 工单 §0-2）。主体 = ConversationView 静态渲染（纯展示层 SSR 形实证
// views.test.tsx 先例）+ visibleRange 全量注入（非虚拟回退切片全量）。
//
// 审计折入（Atlas-reveiw v1.1）：① 建议 1 (a) 形——model→render 前 strip
// ThinkingBlockVM：DisclosureRow `{open && children}` 条件渲染本已零泄漏
// （DisclosureRow.tsx:122），但收合行残死 chrome（icon+标题壳）；strip 形
// 与「排除」语义全等且死 chrome 收口。② 建议 2——末条 TextBlock 拘底单测
// （visibleRange end 半开区间语义）。③ 建议 3——collectStyles(source?)
// 参数化（bun 无 DOM 注入形）。§5-7：跨源 sheet cssRules 访问抛
// SecurityError → 逐 sheet try/catch 跳过，优于失败。§5-8：文本 = React
// 静态渲染转义产物，模板零 innerHTML 拼接、零 <script>。
import { renderToStaticMarkup } from 'react-dom/server'
import { ConversationView } from '../views/ConversationView.tsx'
import type { ConversationModel } from '../projection.ts'

/**
 * 快照版本行（W-SEARCH-1 波 bump 0.1.19——工单 §3 必改4 bundle/footer 注入核验随行；版本随波 bump 维护点——单点常量）。
 */
const EXPORT_VERSION = '0.1.20'

/**
 * Injected-style-sheet shape（collectStyles 参数化注入形）。浏览器缺省源 =
 * document.styleSheets（CSSStyleSheet.cssRules[].cssText 逐规则收集）；
 * 注入源兼容 cssText 直入形（bun 无 DOM 单测）。
 */
export interface SnapshotSheet {
  cssRules?: ArrayLike<{ cssText: string }>
  cssText?: string
}

/**
 * 快照补充规则：静态导出件零 handler——header 交互钮（Retry/Reload 等）
 * 即死钮破损面，一行 CSS 收口（工单 §5-4 钉）；附基础版面。
 */
const SNAPSHOT_SUPPLEMENTARY_CSS = [
  'body{margin:0;background:#f7f7f8;color:#1a1a1a;font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"PingFang SC","Microsoft YaHei",sans-serif;}',
  '.web-code-export{max-width:860px;margin:0 auto;padding:24px 16px;}',
  '.web-code-conversation-header button{display:none;}',
  '.web-code-export-footer{margin-top:32px;padding-top:16px;border-top:1px solid #ddd;color:#888;font-size:12px;}',
].join('\n')

/** Local date stamps for the meta header and file name. */
function dateStamps(now: Date): { iso: string; compact: string } {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return { iso: `${year}-${month}-${day}`, compact: `${year}${month}${day}` }
}

/**
 * F4 回票 §5-8：模板拼串面（<title>/<h1>）的模型导出值显式 HTML 转义——
 * 正文走 React 静态渲染（自动转义），此处是仅有的手拼插值点。& 先行，
 * 其余各一次；普通标点/非 ASCII 原样通过（转义只动标记显著字符）。
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * F4 回票 §5-8：文件名白名单 slug——sessionId 前 8 位中
 * `[^A-Za-z0-9._-]`（路径分隔、标记字符、非 ASCII）逐字折算 '_'，前导
 * 点收口（隐藏文件/相对路径形），空结果兜底 'untitled'。文件名恒嵌
 * `atlasweb-` 前缀 + `-<date>.html` 后缀，无分隔符即无遍历面。
 */
function safeFileSlug(raw: string): string {
  const slug = raw.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '')
  return slug.length > 0 ? slug : 'untitled'
}

/**
 * Collect CSS text for the snapshot <style> block. 缺省源 = document
 * .styleSheets（浏览器在役面）；注入源 = ArrayLike<SnapshotSheet>（bun 无
 * DOM 测试形，审计建议 3）。逐 sheet try/catch：跨源 sheet cssRules 访问
 * 抛 SecurityError → 跳过（§5-7，跳过优于失败）；同源 /assets/*.css 恒可读。
 * @param source - injected sheets; undefined = browser default (empty when
 *   no DOM, i.e. bun/SSR context).
 * @returns joined CSS text ('' when nothing collectable).
 */
export function collectStyles(source?: ArrayLike<SnapshotSheet>): string {
  const sheets = source ?? defaultSheets()
  if (sheets === null) return ''
  const parts: string[] = []
  for (let index = 0; index < sheets.length; index++) {
    try {
      const sheet = sheets[index] as SnapshotSheet | undefined
      if (typeof sheet?.cssText === 'string') {
        parts.push(sheet.cssText)
        continue
      }
      const rules = sheet?.cssRules
      if (rules) {
        for (let rule = 0; rule < rules.length; rule++) parts.push(rules[rule]!.cssText)
      }
    } catch {
      // §5-7: cross-origin sheet — skip, never fail the export.
    }
  }
  return parts.join('\n')
}

/** Browser default source; null when no DOM (bun tests / non-browser import). */
function defaultSheets(): ArrayLike<SnapshotSheet> | null {
  if (typeof document === 'undefined') return null
  return document.styleSheets as unknown as ArrayLike<SnapshotSheet>
}

/**
 * 审计建议 1 (a) 形：model→render 前 strip ThinkingBlockVM——导出输入的
 * thinking 块逐消息滤除（不可变映射，原模型零触碰）。语义与 DisclosureRow
 * 条件渲染「排除」全等，且收合死 chrome 一并消失。
 */
function stripThinkingBlocks(conversation: ConversationModel): ConversationModel {
  return {
    ...conversation,
    messages: conversation.messages.map(message =>
      message.blocks.some(block => block.kind === 'thinking')
        ? { ...message, blocks: message.blocks.filter(block => block.kind !== 'thinking') }
        : message,
    ),
  }
}

/**
 * 导出文件名：`atlasweb-<sessionId 前 8 位白名单 slug>-<YYYYMMDD>.html`
 * （F4 §5-8 卫生面）；sessionId null/空 → `atlasweb-untitled-
 * <YYYYMMDD>.html`（§5-6：不用会话标题——标题源在 host titles sidecar，
 * 不在 client model）。
 */
export function snapshotFileName(conversation: ConversationModel, now: Date = new Date()): string {
  const id = conversation.sessionId !== null && conversation.sessionId.length > 0
    ? safeFileSlug(conversation.sessionId.slice(0, 8))
    : 'untitled'
  return `atlasweb-${id}-${dateStamps(now).compact}.html`
}

/**
 * Render the session snapshot as a standalone HTML document string.
 * @param conversation - the conversation model (export source; thinking
 *   blocks stripped at model→render per audit rec 1a).
 * @returns the full standalone HTML document.
 */
export function renderSessionSnapshotHtml(conversation: ConversationModel): string {
  const stripped = stripThinkingBlocks(conversation)
  const body = renderToStaticMarkup(
    // F4 §5-8：导出渲染 remoteImages=false——markdown 远端图不进静态件
    // （<img src=https://…> = 开件即远端拉取面），剥到 alt 文本兜底
    // （MarkdownImage 既有 fallback 通路）；live 渲染零涉（缺省 prop）。
    <ConversationView conversation={stripped} visibleRange={{ start: 0, end: stripped.messages.length }} remoteImages={false} />,
  )
  const { iso } = dateStamps(new Date())
  const id = conversation.sessionId !== null && conversation.sessionId.length > 0
    ? conversation.sessionId.slice(0, 8)
    : 'untitled'
  // 模板拼串插值点显式转义（F4 §5-8；slice ≠ 转义）——正文 React 静态渲染
  // 自动转义，此处是仅有的手拼面。
  const title = `AtlasWeb 导出 · ${escapeHtml(id)} · ${iso}`
  const styles = [collectStyles(), SNAPSHOT_SUPPLEMENTARY_CSS].filter(part => part.length > 0).join('\n')
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    // F4 §5-8：严格 CSP——静态件零脚本零远端子资源（default-src 'none'），
    // 内联 <style> 白名单开（快照样式面）；导航链接（a href）非子资源加载不涉。
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">',
    `<title>${title}</title>`,
    `<style>\n${styles}\n</style>`,
    '</head>',
    '<body>',
    `<div class="web-code-export"><h1 class="web-code-export-title">${title}</h1>${body}<footer class="web-code-export-footer">Exported from AtlasWeb ${EXPORT_VERSION}</footer></div>`,
    '</body>',
    '</html>',
  ].join('\n')
}

/**
 * Browser download glue: Blob('text/html') + a[download] click +
 * revokeObjectURL（工单 T1 钉；真实浏览器在役面——pw 腿覆盖端到端，文件名
 * 与内容形由本模块单测钉死）。
 */
export function downloadSnapshot(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
