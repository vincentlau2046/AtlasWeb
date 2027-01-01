// 侧栏的品牌、工作区与会话导航、常驻设置入口。
import type { ReactNode } from 'react'

/** Presentation props for the sidebar column frame. */
export interface SidebarColumnViewProps {
  /** 列头行内容（品牌和产品模式）；缺省零渲染（空行不占位）。 */
  header?: ReactNode
  inert?: boolean
  /** 滚动主体（导航列：搜索框 + 会话列表）。 */
  children: ReactNode
  /** 常驻底（设置入口）；缺省零渲染。 */
  footer?: ReactNode
}

/**
 * The sidebar column frame: header row, scrolling body, pinned footer.
 * @param props - slot content for the three bands.
 * @returns the column frame markup.
 */
export function SidebarColumnView(props: SidebarColumnViewProps) {
  return (
    <div className='web-code-sidebar' data-sidebar-column {...{ inert: props.inert ? '' : undefined }}>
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
