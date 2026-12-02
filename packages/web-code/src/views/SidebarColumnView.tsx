// W-USE-2 T4（S6 三修形①②）—— 侧栏列布局容器（纯展示层——SSR 可渲染）。
// 布局钉（工单 §2）：侧栏 = flex column——header 行（设置钮内联，修形②：
// 原壳 overlay 层浮钮遮内容 → 入列头行）/ body（搜索框 + 会话列表，flex-1
// overflow-y auto 滚动区）/ footer（NewSessionPanel 常驻底——输入区全程在
// 视口内且不与 status strip 相交；strip 系 app 级独立 grid 行（web-layout
// .bottomRow），与侧栏零重叠）。钉底/滚动几何归 CSS（boundingBox = pw 腿）。
import type { ReactNode } from 'react'

/** Presentation props for the sidebar column frame. */
export interface SidebarColumnViewProps {
  /** 列头行内容（设置钮内联面）；缺省零渲染（空行不占位）。 */
  header?: ReactNode
  /** 滚动主体（导航列：搜索框 + 会话列表）。 */
  children: ReactNode
  /** 常驻底（新建会话面板）；缺省零渲染。 */
  footer?: ReactNode
}

/**
 * The sidebar column frame: header row, scrolling body, pinned footer.
 * @param props - slot content for the three bands.
 * @returns the column frame markup.
 */
export function SidebarColumnView(props: SidebarColumnViewProps) {
  return (
    <div className='web-code-sidebar' data-sidebar-column>
      {props.header !== undefined && (
        <div className='web-code-sidebar-header' data-sidebar-header>{props.header}</div>
      )}
      <div className='web-code-sidebar-body' data-sidebar-body>{props.children}</div>
      {props.footer !== undefined && (
        <div className='web-code-sidebar-footer' data-sidebar-footer>{props.footer}</div>
      )}
    </div>
  )
}
