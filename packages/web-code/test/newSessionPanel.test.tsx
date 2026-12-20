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
    // T0 收窄（0.1.31 模型/权限面引入合法 disabled option——「自动（当前
    // 不可用）」等）：按钮可用语义改断提交按钮本体 tag 无 disabled。
    expect(html).toMatch(/<button[^>]*data-new-session-submit[^>]*>/)
    expect(html.match(/<button[^>]*data-new-session-submit[^>]*>/)?.[0]).not.toContain('disabled')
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
    // T0 收窄（同上：0.1.31 面合法 disabled option；按钮本体语义断言）。
    expect(html).toMatch(/<button[^>]*data-new-session-submit[^>]*>/)
    expect(html.match(/<button[^>]*data-new-session-submit[^>]*>/)?.[0]).not.toContain('disabled')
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

// —— W-USE-2 T4（S5 Enter 提交）：form submit 形（对齐 Composer 既有形——
// Enter 经 form 原生提交，提交钮 type=submit）；IME 防误发 = observeComposition
// 守卫（runtime 事件面，SSR 无从观测 → composition 模拟腿归 pw，工单 pw 行同文）。
describe('NewSessionPanel · W-USE-2 T4 Enter 提交形', () => {
  test('S5: input+submit 包 form（data-new-session-form），submit 钮 type=submit（Enter 原生提交形）', () => {
    const html = renderToString(
      <NewSessionPanel workspaces={[{ workspaceId: 'ws1' }]} selectedWorkspaceId={null} onCreate={noop} />,
    )
    expect(html).toMatch(/<form[^>]*data-new-session-form/)
    // 提交钮在 form 内且 type="submit"（Enter 键在 input 聚焦时触发 form submit）。
    const formStart = html.indexOf('<form')
    const formEnd = html.indexOf('</form>')
    const formHtml = html.slice(formStart, formEnd)
    expect(formHtml).toContain('data-new-session-input')
    expect(formHtml).toMatch(/data-new-session-submit[^>]*type="submit"|type="submit"[^>]*data-new-session-submit/)
  })

  test('S5: form 内恰一提交钮（直调 onClick 面移除，提交链单道防双发）', () => {
    const html = renderToString(
      <NewSessionPanel workspaces={[{ workspaceId: 'ws1' }]} selectedWorkspaceId={null} onCreate={noop} />,
    )
    const formStart = html.indexOf('<form')
    const formHtml = html.slice(formStart, html.indexOf('</form>'))
    expect(formHtml.match(/<button/g)?.length).toBe(1)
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
