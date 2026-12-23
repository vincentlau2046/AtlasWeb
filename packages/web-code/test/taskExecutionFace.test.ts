/**
 * W-0144 CE2 卡 3 —— launch 失败显文映射（409→显文落位；web-code 侧正典
 * 镜像——宿主 packages/web-host/src/execution/taskExecution.ts
 * launchFailureText 同表，reason 封闭枚举 = schema v1 §2 冻结面，双向注记
 * 互指；枚举变化 = schema 版本协商事件）。
 */
import { describe, expect, test } from 'bun:test'
import { launchFailedFace } from '../src/execution/taskExecutionFace'

describe('launchFailedFace · taskExecutionLaunchFailed:<reason> 显文映射', () => {
  test('五 reason 各显文（与宿主 launchFailureText 同表）', () => {
    expect(launchFailedFace('taskExecutionLaunchFailed:revision_conflict')).toContain('已被其他操作更新')
    expect(launchFailedFace('taskExecutionLaunchFailed:already_claimed')).toContain('其他执行')
    expect(launchFailedFace('taskExecutionLaunchFailed:already_resolved')).toContain('已完成')
    expect(launchFailedFace('taskExecutionLaunchFailed:blocked')).toContain('前置依赖')
    expect(launchFailedFace('taskExecutionLaunchFailed:task_not_found')).toContain('不存在')
  })

  test('detail 后缀保留（blocked 依赖清单透传）', () => {
    const face = launchFailedFace('taskExecutionLaunchFailed:blocked (blockedBy: 3, 7)')
    expect(face).toContain('前置依赖')
    expect(face).toContain('blockedBy: 3, 7')
  })

  test('fail-closed：非 launch 失败 message / 未知 reason → null（走通用显文）', () => {
    expect(launchFailedFace('atlasModelRequired')).toBeNull()
    expect(launchFailedFace('turn failed')).toBeNull()
    expect(launchFailedFace(undefined)).toBeNull()
    expect(launchFailedFace('taskExecutionLaunchFailed:unknown_reason')).toBeNull()
  })

  test('trust_required 显文（宿主分立面镜像）', () => {
    expect(launchFailedFace('taskExecutionTrustRequired')).toContain('信任')
  })
})
