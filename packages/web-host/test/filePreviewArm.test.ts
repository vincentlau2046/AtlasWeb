// W47 首卡 T2（工单 v1.0 §2——CD0 file_preview 臂 Web 消费宿主域）：
// readFilePreviewArm 校验族（planArm 镜像形——SDD review-delivery §CD0a/b）：
// - Write/Edit 产生臂消费；NotebookEdit 不产生（v1 fail-closed 不加臂）；
// - content_state 四态分列如实（sensitive/too_large/unavailable 零材料外泄）；
// - digest 守恒腿（complete ⇔ digest complete——引擎 digestFromFilePreviewArm
//   耦合不变式，矛盾 = 畸形 fail-closed）；
// - path/sha 形校验（POSIX 相对无 ..；64hex|absent）。
import { describe, expect, test } from 'bun:test'
import { readFilePreviewArm } from '../src/execution/filePreviewArm'
import { readApprovalPreview } from '../src/execution/approvalPreview'

const arm = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  operation: 'write', path_display: 'src/app.ts', pre_sha256: 'absent',
  post_sha256: 'a'.repeat(64), content_state: 'complete', binary: false, ...over,
})
const digest = (state: string) => ({ state, fields: {} })

describe('W47 T2 filePreviewArm 校验族', () => {
  test('Write/Edit + complete 臂 → canApprove true（diff 透传 ≤128KiB）', () => {
    const v = readFilePreviewArm('Write', digest('complete'), arm({ diff: '-a\n+b' }))
    expect(v?.canApprove).toBe(true)
    expect(v?.contentState).toBe('complete')
    expect(v?.pathDisplay).toBe('src/app.ts')
    expect(v?.diff).toBe('-a\n+b')
    expect(v?.operation).toBe('write')
  })

  test('NotebookEdit → 非 file 分支（readApprovalPreview 原形 canApprove false）', () => {
    const p = readApprovalPreview('NotebookEdit', 'file', digest('complete'), undefined, undefined, undefined, arm())
    expect(p.canApprove).toBe(false)
    expect(p.filePreview).toBeUndefined()
  })

  test('sensitive/too_large/unavailable → fail-closed 零 diff 材料外泄', () => {
    for (const state of ['sensitive', 'too_large', 'unavailable']) {
      const v = readFilePreviewArm('Edit', digest('unavailable'), arm({ content_state: state, diff: 'SECRET', post_sha256: 'a'.repeat(64) }))
      expect(v?.canApprove).toBe(false)
      expect(v?.diff).toBeUndefined()
      expect(v?.postSha256).toBeUndefined()
    }
  })

  test('digest 守恒腿：complete 臂 + digest unavailable = 畸形 fail-closed', () => {
    const v = readFilePreviewArm('Write', digest('unavailable'), arm())
    expect(v?.canApprove).toBe(false)
    expect(v?.reason).toBe('digest_mismatch')
  })

  test('path/sha 形违 → fail（前导 /、..、非 64hex、pre 非 absent|hex）', () => {
    expect(readFilePreviewArm('Write', digest('complete'), arm({ path_display: '/etc/passwd' }))?.reason).toBe('bad_path')
    expect(readFilePreviewArm('Write', digest('complete'), arm({ path_display: 'a/../b' }))?.reason).toBe('bad_path')
    expect(readFilePreviewArm('Write', digest('complete'), arm({ post_sha256: 'zz' }))?.reason).toBe('bad_sha')
    expect(readFilePreviewArm('Write', digest('complete'), arm({ pre_sha256: 'XY' }))?.reason).toBe('bad_sha')
  })

  test('集成：readApprovalPreview Write 分支 → filePreview view + canApprove 透传', () => {
    const p = readApprovalPreview('Write', 'file', digest('complete'), undefined, 'ordinary_ask', undefined, arm({ diff: '+line' }))
    expect(p.canApprove).toBe(true)
    expect(p.filePreview?.pathDisplay).toBe('src/app.ts')
    expect(p.filePreview?.canApprove).toBe(true)
  })

  test('臂缺失（Write/Edit 无臂）→ 原形 fail-closed（canApprove false 零 view）', () => {
    const p = readApprovalPreview('Write', 'file', digest('complete'), undefined, undefined, undefined, undefined)
    expect(p.canApprove).toBe(false)
    expect(p.filePreview).toBeUndefined()
  })
})
