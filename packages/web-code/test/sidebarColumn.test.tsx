// W-USE-2 T4（S6 三修形）—— 侧栏列布局容器 SSR 腿（DOM-free）。
// 布局钉（工单 §2）：侧栏 = flex column——header 行（设置钮内联）/ 搜索框 +
// 会话列表（flex-1 overflow-y auto）/ NewSessionPanel 常驻底；status strip
// 独立 app 级 grid 行（web-layout .bottomRow 已然）与侧栏零重叠。
// 纯展示容器：header/body/footer 三槽 children 注入；钉底/滚动面归 CSS
// （boundingBox 断言 = pw 腿，候选 tgz 时段，同 T2/T3 先例）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { SidebarColumnView } from '../src/views/SidebarColumnView.tsx'

describe('SidebarColumnView · W-USE-2 T4 侧栏列布局容器', () => {
  test('S6: 列容器 data-sidebar-column，body 承载导航列（flex-1 滚动区）', () => {
    const html = renderToString(
      <SidebarColumnView>
        <nav data-nav-content />
      </SidebarColumnView>,
    )
    expect(html).toMatch(/data-sidebar-column/)
    expect(html).toMatch(/data-sidebar-body/)
    const bodyStart = html.indexOf('data-sidebar-body')
    const bodyEnd = html.indexOf('data-sidebar-footer')
    const bodyHtml = bodyEnd > bodyStart ? html.slice(bodyStart, bodyEnd) : html.slice(bodyStart)
    expect(bodyHtml).toContain('data-nav-content')
  })

  test('S6: header 行承载设置钮内联面（data-sidebar-header，修形②——不遮内容）', () => {
    const html = renderToString(
      <SidebarColumnView header={<button data-settings-toggle>设置</button>}>
        <nav data-nav-content />
      </SidebarColumnView>,
    )
    expect(html).toMatch(/data-sidebar-header/)
    const headerStart = html.indexOf('data-sidebar-header')
    const headerEnd = html.indexOf('data-sidebar-body')
    expect(html.slice(headerStart, headerEnd)).toContain('data-settings-toggle')
  })

  test('S6: footer 常驻底承载 NewSessionPanel（钉底面，status strip 之上）', () => {
    const html = renderToString(
      <SidebarColumnView footer={<div data-new-session-panel />}>
        <nav data-nav-content />
      </SidebarColumnView>,
    )
    expect(html).toMatch(/data-sidebar-footer/)
    expect(html.indexOf('data-sidebar-footer')).toBeGreaterThan(html.indexOf('data-nav-content'))
  })

  test('S6: header/footer 缺省零渲染（空行不占位）', () => {
    const html = renderToString(
      <SidebarColumnView>
        <nav data-nav-content />
      </SidebarColumnView>,
    )
    expect(html).not.toContain('data-sidebar-header')
    expect(html).not.toContain('data-sidebar-footer')
  })
})
