import { test, expect } from 'bun:test'
import { groupActivities } from '../src/views/ConversationView'
import { fileSummary, receiptFiles } from '../src/views/TurnReceipt'
import type { MessageVM } from '../src/projection'

test('连续活动归组，不修改原消息，保留搜索和错误边界', () => {
  const inputs = Array.from({ length: 30 }, (_, index): MessageVM => ({
    id: String(index), role: 'assistant', createdAt: null,
    blocks: [{ kind: 'activity', label: 'TaskUpdate' }],
  }))
  expect(groupActivities(inputs)).toHaveLength(1)
  expect(groupActivities(inputs)[0]?.blocks).toHaveLength(30)
  expect(inputs[0]?.blocks).toHaveLength(1)
  expect(groupActivities(inputs, '10').map(m => m.id)).toEqual(['0', '10', '11'])
  inputs[8]!.blocks = [{ kind: 'activity', label: 'Bash', status: 'failed' }]
  inputs[12]!.role = 'user'
  expect(groupActivities(inputs).map(m => m.id)).toEqual(['0', '8', '9', '12', '13'])
})

test('交付核实保留缺失约定项，删除、未知、空内容均不算可用', () => {
  const names = receiptFiles({ started: 0, ended: 1, requested: ['index.html', 'README.md'],
    changes: [{ path: 'index.html', kind: 'added' }, { path: 'gone.md', kind: 'deleted' }], limited: false })
  expect(names).toEqual(['index.html', 'README.md'])
  expect(fileSummary(names, new Map())).toContain('正在核实')
  expect(fileSummary(names, new Map([['index.html', 'available'], ['README.md', 'missing']]))).toContain('部分')
  expect(fileSummary(names, new Map([['index.html', 'empty'], ['README.md', 'unknown']]))).toContain('尚未核实')
})
