// 02b 回归腿 · 确定性假模型端点（node http，无依赖）。
// 行为形（02 卡 F4 mock 同源改造；只计调用、不记正文）：
// - 带 tools 且无 tool 结果的首轮 → 固定 Bash 工具调用（touch $MOCK_MARKER）
// - 含 tool 结果 → 终局固定文本
// - 其余 → 文本
// GET /v1/models → 恰 [{id: MockModel-1}]（C 腿坏模型形依赖此列表不含配置 id）。
import http from 'node:http'
import fs from 'node:fs'

const PORT = Number(process.env.MOCK_PORT || 0)
const COUNT_FILE = process.env.MOCK_COUNT_FILE ?? ''
const MARKER = process.env.MOCK_MARKER ?? '/tmp/w0138-default-marker'
const MODEL = 'MockModel-1'
let n = 0
function record(kind) {
  if (!COUNT_FILE) return
  n += 1
  fs.appendFileSync(COUNT_FILE, JSON.stringify({ n, kind, ts: Date.now() }) + '\n')
}
const COMMAND = `touch ${JSON.stringify(MARKER)}`

function respond(res, body) {
  // 引擎分类错误臂（W3 两形守卫条件 1）：body.model ∉ [MockModel-1] →
  // 400 OpenAI 错误形（message 含 "Unknown model"——引擎流内失败 → 宿主
  // startupIssue/cliHealth.ts:19 regex 归类 atlasModelRequired →「模型尚
  // 未配置」alert 形。02 复现 iff 形（真网关列表外 id）的 mock 同构）。
  if (body.model && body.model !== MODEL) {
    record('unknown_model_400')
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: `Unknown model '${body.model}'`, type: 'invalid_request_error', code: 'model_not_found' } }))
    return
  }
  const messages = body.messages || []
  const hasToolResult = messages.some(m => m.role === 'tool')
  const wantsTool = Array.isArray(body.tools) && body.tools.length > 0 && !hasToolResult
  record(wantsTool ? 'tool_call' : hasToolResult ? 'final_after_tool' : 'text')
  if (!body.stream) {
    const message = wantsTool
      ? { role: 'assistant', content: null, tool_calls: [{ id: 'call_mk1', type: 'function', function: { name: 'Bash', arguments: JSON.stringify({ command: COMMAND, description: 'create temp marker in test project' }) } }] }
      : { role: 'assistant', content: 'done' }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ id: 'mock-1', object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: MODEL, choices: [{ index: 0, message, finish_reason: wantsTool ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }))
    return
  }
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
  const base = { id: 'mock-1', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: MODEL }
  const send = chunk => res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, ...chunk }] })}\n\n`)
  if (wantsTool) {
    send({ delta: { role: 'assistant', content: null, tool_calls: [{ index: 0, id: 'call_mk1', type: 'function', function: { name: 'Bash', arguments: JSON.stringify({ command: COMMAND, description: 'create temp marker in test project' }) } }] } })
    send({ delta: {}, finish_reason: 'tool_calls' })
  } else {
    send({ delta: { role: 'assistant', content: 'done' } })
    send({ delta: {}, finish_reason: 'stop' })
  }
  res.write('data: [DONE]\n\n')
  res.end()
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ object: 'list', data: [{ id: MODEL, object: 'model' }] }))
    return
  }
  let raw = ''
  req.on('data', c => { raw += c })
  req.on('end', () => {
    let body = {}
    try { body = JSON.parse(raw || '{}') } catch { body = {} }
    respond(res, body)
  })
})
server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(JSON.stringify({ ready: true, port: server.address().port }) + '\n')
})
