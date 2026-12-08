// W-SHARE-1 F4 回票 §5-8：MarkdownText remoteImages 选择性 prop——缺省（live
// 语义不变）绝对 HTTP(S) 图照渲染；false（静态导出面）零 <img>，alt 文本兜底
// （renderImage 既有 fallback 通路，MarkdownImage src 不可得即出 alt span）。
import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { MarkdownText } from '../src/markdown/MarkdownText.tsx'
import type { MarkdownLabels } from '../src/markdown/render.tsx'

const LABELS: MarkdownLabels = {
  code: { copyLabel: 'Copy', copiedLabel: 'Copied' },
  footnotes: 'Footnotes',
}

describe('MarkdownText remoteImages prop (F4 §5-8 导出剥离)', () => {
  test('缺省：绝对 HTTP(S) 图照渲染 <img>（live 语义零变面）', () => {
    const html = renderToString(<MarkdownText text="![cat](https://example.com/cat.png)" labels={LABELS} />)
    expect(html).toContain('<img')
    expect(html).toContain('src="https://example.com/cat.png"')
  })

  test('remoteImages=false：零 <img>，alt 文本兜底在场', () => {
    const html = renderToString(
      <MarkdownText text="看图：![atlas cat](https://example.com/cat.png)" labels={LABELS} remoteImages={false} />,
    )
    expect(html).not.toContain('<img')
    expect(html).not.toContain('example.com')
    expect(html).toContain('atlas cat')
  })
})
