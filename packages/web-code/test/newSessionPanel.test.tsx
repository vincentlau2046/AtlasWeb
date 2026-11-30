// W-USE-1 格 5（④ 新建会话）—— NewSessionPanel SSR 腿（DOM-free，
// executionViews 同形：react-dom/server，零浏览器）。
// gate 判据（终审 Critical 1 修形）：**配置面 gate 非流相 gate**——创建不
// 依赖打开会话（空实例 sessionId 缺 → attach disabled → 若 gate 在 probe 相
// 上则死端原样存留，恰是工单要修的面）。off = 挂点不装配（config.execution
// 缺 → 控制器不构造 → exec hook 缺 → 组件不挂）——pw leg B 实证 404 族。
// workspaces 空 → 零渲染（WorkspaceListPanel fail-closed 同族）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { NewSessionPanel, resolveCreateWorkspace } from '../src/views/NewSessionPanel.tsx'

const noop = (): void => {}

describe('NewSessionPanel · gate（配置面，创建不依赖打开会话）', () => {
  test('workspaces 空 → 零渲染（fail-closed 同族）', () => {
    const html = renderToString(
      <NewSessionPanel workspaces={[]} selectedWorkspaceId={null} onCreate={noop} />,
    )
    expect(html).toBe('')
  })

  test('workspaces 在场 → 面板/输入/按钮在场（无 probe 相前置——空实例首屏死端消除）', () => {
    const html = renderToString(
      <NewSessionPanel workspaces={[{ workspaceId: 'ws1' }]} selectedWorkspaceId={null} onCreate={noop} />,
    )
    expect(html).toContain('data-new-session-panel')
    expect(html).toContain('data-new-session-input')
    expect(html).toContain('data-new-session-submit')
  })

  test('单 workspace 无选择 → hint 零渲染 + 按钮/输入可用（auto-bind）', () => {
    const html = renderToString(
      <NewSessionPanel workspaces={[{ workspaceId: 'ws1' }]} selectedWorkspaceId={null} onCreate={noop} />,
    )
    expect(html).not.toContain('data-new-session-hint')
    expect(html).not.toContain('disabled')
  })

  test('多 workspace 无选择 → hint 在场 + 按钮 disabled（不杜撰绑定）', () => {
    const html = renderToString(
      <NewSessionPanel
        workspaces={[{ workspaceId: 'ws1' }, { workspaceId: 'ws2' }]}
        selectedWorkspaceId={null}
        onCreate={noop}
      />,
    )
    expect(html).toContain('data-new-session-hint')
    expect(html).toContain('disabled')
  })

  test('多 workspace 已选择 → hint 零渲染、按钮可用', () => {
    const html = renderToString(
      <NewSessionPanel
        workspaces={[{ workspaceId: 'ws1' }, { workspaceId: 'ws2' }]}
        selectedWorkspaceId='ws2'
        onCreate={noop}
      />,
    )
    expect(html).not.toContain('data-new-session-hint')
    expect(html).not.toContain('disabled')
  })

  test('createError 在场 → error 行渲染服务端 message；缺席 → 零渲染（Composer 同族）', () => {
    const withError = renderToString(
      <NewSessionPanel
        workspaces={[{ workspaceId: 'ws1' }]}
        selectedWorkspaceId={null}
        createError={{ code: 'engineSessionCreateFailed', message: 'engine session creation failed: exit 1' }}
        onCreate={noop}
      />,
    )
    expect(withError).toContain('data-new-session-error')
    expect(withError).toContain('exit 1')

    const clean = renderToString(
      <NewSessionPanel workspaces={[{ workspaceId: 'ws1' }]} selectedWorkspaceId={null} onCreate={noop} />,
    )
    expect(clean).not.toContain('data-new-session-error')
  })
})

describe('resolveCreateWorkspace · 工作区解析（单 auto / 多需选择）', () => {
  test('单 workspace 无选择 → auto 唯一项（空实例首屏死端消除的解析面）', () => {
    expect(resolveCreateWorkspace([{ workspaceId: 'ws1' }], null)).toBe('ws1')
  })

  test('多 workspace 无选择 → null（hint 面语义源）', () => {
    expect(resolveCreateWorkspace([{ workspaceId: 'ws1' }, { workspaceId: 'ws2' }], null)).toBeNull()
  })

  test('多 workspace 已选择 → 选择项', () => {
    expect(resolveCreateWorkspace([{ workspaceId: 'ws1' }, { workspaceId: 'ws2' }], 'ws2')).toBe('ws2')
  })

  test('空列表 → null（面板零渲染由 gate 承担，解析不杜撰）', () => {
    expect(resolveCreateWorkspace([], null)).toBeNull()
  })
})
