import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ModeSlot, modeDraftKey } from '../src/views/ModeSlot'

test('only registered destinations appear in the mode selector', () => {
  const current = { id: 'code', label: 'Code' }
  expect(renderToStaticMarkup(<ModeSlot current={current}/>)).not.toContain('<select')
  const html = renderToStaticMarkup(<ModeSlot current={current} destinations={[
    { ...current, open() {} },
    { id: 'test', label: 'Test mode', open() {} },
  ]}/>)
  expect(html).toContain('Test mode')
  expect(html.match(/value="code"/g)).toHaveLength(1)
})

test('draft keys preserve Code and isolate registered modes and workspaces', () => {
  expect(modeDraftKey('project')).toBe('atlasweb.drafts.project')
  expect(new Set(['code', 'test'].flatMap(mode => ['a', 'b'].map(project => modeDraftKey(project, mode)))).size).toBe(4)
})
