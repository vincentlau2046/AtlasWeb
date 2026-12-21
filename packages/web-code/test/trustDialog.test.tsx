// W1 收口小改（F-05-01 裁定 2026-12-21，F4 采认）：信任对话框显文「授权作用
// 域 = 当前实例的 AtlasCode 配置根」——跨实例授权落宿主实例根为 A 契约设计
// 语义（trust CLI 只写己根），用户可感面 = 显文告知其他实例需另行授权。
// SSR 腿（newSessionPanel 同形：react-dom/server 零浏览器）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { TrustDialog } from '../src/views/ProjectMenu.tsx'

describe('TrustDialog · 实例作用域显文（F-05-01 W1 收口小改）', () => {
  test('对话框恒载实例作用域行（跨实例授权语义显文化）', () => {
    const html = renderToString(
      <TrustDialog info={{ ref: 'r-1', candidate: '/tmp/ws/project-b' }} onClose={() => {}} />,
    )
    expect(html).toContain('此授权作用于当前实例的 AtlasCode 配置根')
    expect(html).toContain('其他实例需在其内另行授权')
  })
})
