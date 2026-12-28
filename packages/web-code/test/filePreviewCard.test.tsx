// W47 首卡 T2（工单 v1.0 §2——CD0 臂卡面消费腿）：
// FilePreviewSection 渲染分列如实（complete diff 可展开/sensitive 零内容材料
// + reason 显文）+ readFilePreviewCardView 形状门（违形零渲染 fail-closed）。
// DOM-free SSR 形（executionViews.test 同族——renderToString）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { FilePreviewSection, readFilePreviewCardView } from '../src/views/ApprovalCard.tsx'

const completeView = {
  kind: 'file_preview' as const, operation: 'edit' as const, pathDisplay: 'src/app.ts',
  preSha256: 'b'.repeat(64), postSha256: 'a'.repeat(64), contentState: 'complete' as const,
  diff: '-old\n+new', canApprove: true,
}
const sensitiveView = {
  kind: 'file_preview' as const, operation: 'write' as const, pathDisplay: '.env',
  preSha256: 'absent', contentState: 'sensitive' as const, canApprove: false, reason: 'sensitive_path',
}

describe('W47 T2 file_preview 卡面', () => {
  test('complete 形：路径/操作/状态分列 + diff 折叠 + 摘要短显', () => {
    const html = renderToString(<FilePreviewSection view={completeView} />)
    expect(html).toContain('data-file-preview-arm')
    expect(html).toContain('data-file-content-state="complete"')
    expect(html).toContain('src/app.ts')
    expect(html).toContain('编辑现有文件')
    expect(html).toContain('data-file-diff')
    expect(html).toContain('-old')
    expect(html).not.toContain('data-file-reason')
  })

  test('sensitive 形：零 diff 零 post 摘要 + reason 显文（内容材料分界）', () => {
    const html = renderToString(<FilePreviewSection view={sensitiveView} />)
    expect(html).toContain('data-file-content-state="sensitive"')
    expect(html).toContain('敏感路径——内容不预览')
    expect(html).not.toContain('data-file-diff')
    expect(html).toContain('data-file-reason="sensitive_path"')
    expect(html).not.toContain('批准后摘要')
  })

  test('readFilePreviewCardView 形状门：kind/operation/contentState 违形零渲染', () => {
    expect(readFilePreviewCardView(undefined)).toBeUndefined()
    expect(readFilePreviewCardView({ kind: 'plan' })).toBeUndefined()
    expect(readFilePreviewCardView({ ...completeView, operation: 'delete' })).toBeUndefined()
    expect(readFilePreviewCardView({ ...completeView, contentState: 'garbage' })).toBeUndefined()
    // 不可批形透传（canApprove false 面零内容材料强制）。
    const view = readFilePreviewCardView({ ...sensitiveView, diff: 'LEAK', postSha256: 'a'.repeat(64) })
    expect(view?.diff).toBeUndefined()
    expect(view?.postSha256).toBeUndefined()
    expect(view?.canApprove).toBe(false)
  })
})
