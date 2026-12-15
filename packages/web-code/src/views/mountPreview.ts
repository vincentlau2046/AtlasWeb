type Options = {
  extension: string; line?: number; markdown: boolean; page: number; zoom: number
  setPageCount: (count: number) => void; signal: AbortSignal
}

export async function mountPreview(target: HTMLElement, response: Response, options: Options) {
  if (options.extension === 'pdf') {
    const pdf = await import('pdfjs-dist')
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdf.GlobalWorkerOptions.workerSrc = worker.default
    options.signal.throwIfAborted()
    const task = pdf.getDocument({ data: await response.arrayBuffer(), isEvalSupported: false })
    const dispose = () => { void task.destroy().catch(() => {}) }
    options.signal.addEventListener('abort', dispose, { once: true })
    try {
      const document = await task.promise
      options.signal.throwIfAborted()
      options.setPageCount(document.numPages)
      const page = await document.getPage(Math.min(options.page, document.numPages))
      const viewport = page.getViewport({ scale: options.zoom })
      const canvas = target.ownerDocument.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      if (canvas.width * canvas.height > 16000000) throw new Error('此 PDF 页面尺寸超出预览范围。')
      await page.render({ canvas, viewport }).promise
      options.signal.throwIfAborted()
      target.replaceChildren(canvas)
      return () => { options.signal.removeEventListener('abort', dispose); dispose() }
    } catch (error) {
      dispose()
      throw error
    }
  }
  const reader = response.body?.getReader()
  if (!reader) throw new Error('文件内容不可用。')
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  let truncated = false
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      const remaining = 1024 * 1024 - size
      text += decoder.decode(value.subarray(0, remaining), { stream: true })
      size += value.length
      if (size > 1024 * 1024) { truncated = true; await reader.cancel(); break }
    }
    text += decoder.decode()
  } finally { reader.releaseLock() }
  if (options.markdown) {
    const [{ marked }, { default: purify }] = await Promise.all([import('marked'), import('dompurify')])
    const html = await marked.parse(text)
    options.signal.throwIfAborted()
    target.innerHTML = purify.sanitize(html, { FORBID_TAGS: ['img', 'a', 'style', 'form'] })
    return () => {}
  }
  const [{ EditorState }, view, language, search] = await Promise.all([
    import('@codemirror/state'), import('@codemirror/view'), import('@codemirror/language'), import('@codemirror/search'),
  ])
  const modes = []
  if (/^[cm]?[jt]sx?$/.test(options.extension)) {
    const { javascript } = await import('@codemirror/lang-javascript')
    modes.push(javascript({ jsx: options.extension.endsWith('x'), typescript: options.extension.startsWith('ts') }))
  } else if (options.extension === 'py') modes.push((await import('@codemirror/lang-python')).python())
  else if (options.extension === 'json') modes.push((await import('@codemirror/lang-json')).json())
  else if (/^(md|markdown)$/.test(options.extension)) modes.push((await import('@codemirror/lang-markdown')).markdown())
  options.signal.throwIfAborted()
  const state = EditorState.create({ doc: text, extensions: [
    EditorState.readOnly.of(true), view.EditorView.editable.of(false), view.lineNumbers(),
    view.keymap.of(search.searchKeymap), language.syntaxHighlighting(language.defaultHighlightStyle, { fallback: true }), ...modes,
  ] })
  const editor = new view.EditorView({ state, parent: target })
  if (options.line) {
    const line = state.doc.line(Math.min(state.doc.lines, Math.max(1, options.line)))
    editor.dispatch({ effects: view.EditorView.scrollIntoView(line.from, { y: 'center' }) })
  }
  if (truncated) {
    const note = target.ownerDocument.createElement('p')
    note.textContent = '仅显示前 1 MiB。'
    target.prepend(note)
  }
  return () => editor.destroy()
}
