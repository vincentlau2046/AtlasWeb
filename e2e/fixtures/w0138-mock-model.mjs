// 02b 回归腿 · 确定性假模型端点（node http，无依赖）。
// 行为形（02 卡 F4 mock 同源改造；T0-pw prompt 感知适配 2026-12-21——原
// 内容盲 Bash 默认形令 first-wave 族全数审批悬置/工具错配：每条首回合都
// 带 Bash 工具调用 → 默认审批态下审批卡无人应 → 回合不终；审批腿期待的
// Write 也不落。规则化分派如下，首条命中即应答）：
// 1. body.model ∉ [MockModel-1] → 400 unknown_model（W3 两形守卫臂，不变）。
// 2. 末条 user 消息含 'calc.js'（first-wave-deliverables 全程腿）→ 脚本化
//    工具链，按历史 tool 结果计数推进：0 → Bash 写修好 calc.js；1 → Bash
//    写 test.js；2 → Bash node test.js；≥3 → 文本 'PASS'。（全 Bash 形同
//    规则 4 注：Write 审批不可批，审批循环腿须 command 臂可批形。）
// 3. 含 tool 结果（非 calc 链）→ 终局文本 'done'（02 卡原形不变）。
//    续点判据（T06 多轮族）：末条非 user（= tool 结果续点）才入本规则；
//    末条 = 新 user prompt（新回合首发，历史 tool 结果属前回合）→ 落后序
//    规则重发工具调用（否则规则 3 遮蔽规则 5，多轮标记族轮 2+ 全数哑火）。
// 4. 末条 user 消息含 'approval-proof'（first-wave 审批正/拒腿）→ Bash
//    echo 写 approval-proof.txt（内容恰 APPROVED-PROOF，引擎 cwd 工作区）。
//    形注：不用 Write 工具——引擎 0.1.156 落钉 c（approvalChannel.ts）：
//    Write/Edit digest = unavailable/sensitive（变更内容事实不可批，可批化
//    须 wire 内容扩展先报审）→ Write 审批在 preview 门下结构性不可批
//    （run2 腿⑦ disabled 实证）；command 臂 canApprove:true（run1 实证）。
// 5. 含 '请用 Bash 工具'/'Use the Bash tool'（wperm1 族 + T06 腿）→ Bash
//    touch：prompt 显式「创建标记文件 marker-<名>」→ 同名文件落
//    $MOCK_MARKER 同目录（T06 逐轮编号 marker-t06-N =「各执行一次」fs 主
//    判据）；无显式名 → $MOCK_MARKER（02 卡原形；wperm1 族 prompt 名 =
//    markerPath 文件名，重建路径逐字同 $MOCK_MARKER，零波及）。
// 6. 默认 → 纯文本回合：/single word (\w+)/i → 该词（PONG/ONE/THREE…），
//    否则 'done'。文本回合前置 2500ms 时延（first-wave leg4 队列语义
//    「T1 运行中 T2 入队」+ leg6 断连窗口所需；wuse2 413 判据锚 = 首
//    delta 后 500ms，时延在其前零涉）。
// GET /v1/models → 恰 [{id: MockModel-1}]（C 腿坏模型形依赖此列表不含配置 id）。
// 中途取消（leg4 T3 形）：res 挂 error 吞纳（引擎 abort 后写零崩）。
import http from 'node:http'
import fs from 'node:fs'
import { dirname, join } from 'node:path'

const PORT = Number(process.env.MOCK_PORT || 0)
const COUNT_FILE = process.env.MOCK_COUNT_FILE ?? ''
const MARKER = process.env.MOCK_MARKER ?? '/tmp/w0138-default-marker'
const MODEL = 'MockModel-1'
const MODELS = [MODEL, process.env.MOCK_ALTERNATE_MODEL].filter(Boolean)
const TEXT_DELAY_MS = Number(process.env.MOCK_TEXT_DELAY_MS ?? 2500)
let n = 0
function record(kind, model) {
  if (!COUNT_FILE) return
  n += 1
  fs.appendFileSync(COUNT_FILE, JSON.stringify({ n, kind, model, ts: Date.now() }) + '\n')
}
const COMMAND = `touch ${JSON.stringify(MARKER)}`
const PROOF_COMMAND = 'echo APPROVED-PROOF > approval-proof.txt'
// 全 Bash 链（落钉 c：Write 审批不可批——见头注规则 2/4）。printf 多参 =
// 逐行输出；内容串只用双引号（shell 单引号包裹零冲突）。
const CALC_FIX_COMMAND = 'printf \'%s\\n\' \'function add(a, b) { return a + b }\' \'module.exports = { add }\' > calc.js'
const CALC_TEST_COMMAND = 'printf \'%s\\n\' \'const assert = require("node:assert")\' \'const { add } = require("./calc.js")\' \'assert.strictEqual(add(2, 2), 4)\' \'console.log("PASS")\' > test.js'

/** 末条 user 消息文本（string 或 content parts 拼接；引擎两形兼容）。 */
function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (!m || m.role !== 'user') continue
    if (typeof m.content === 'string') return m.content
    if (Array.isArray(m.content)) {
      return m.content.map(p => (p && typeof p === 'object' ? (p.text ?? '') : String(p ?? ''))).join('')
    }
  }
  return ''
}

function toolResultCount(messages) {
  return messages.filter(m => m.role === 'tool').length
}

function lastToolResultContent(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m?.role === 'tool') return typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')
  }
  return ''
}

function lastToolCallId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m?.role === 'tool') return m.tool_call_id ?? ''
  }
  return ''
}

function toolCall(id, name, args, description) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify({ command: undefined, description, ...args }) } }
}

function respond(res, body) {
  // 规则 1：引擎分类错误臂（W3 两形守卫条件 1）——body.model ∉ 列表 →
  // 400 OpenAI 错误形（message 含 "Unknown model"——引擎流内失败 → 宿主
  // startupIssue/cliHealth.ts:19 regex 归类 atlasModelRequired →「模型尚
  // 未配置」alert 形。02 复现 iff 形（真网关列表外 id）的 mock 同构）。
  if (body.model && !MODELS.includes(body.model)) {
    record('unknown_model_400')
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: `Unknown model '${body.model}'`, type: 'invalid_request_error', code: 'model_not_found' } }))
    return
  }
  const messages = body.messages || []
  const userText = lastUserText(messages)
  const toolResults = toolResultCount(messages)
  let kind
  let message
  let finish
  let delay = false
  if (userText.includes('child-run-proof-failed')) {
    record('agent_proof_failed')
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'The test agent could not finish', type: 'invalid_request_error' } }))
    return
  } else if (userText.includes('child-run-proof-waiting')) {
    kind = 'agent_proof_waiting'
    message = { role: 'assistant', content: '代理停止后的晚到内容。' }
    finish = 'stop'
    delay = 45000
  } else if (userText.includes('child-run-proof-completed')) {
    kind = 'agent_proof_completed'
    message = { role: 'assistant', content: '子代理检查结束。' }
    finish = 'stop'
  } else if (userText.includes('parallel-agent-proof')) {
    kind = toolResults ? 'agent_proof_join' : 'agent_proof_launch'
    if (toolResults) {
      message = { role: 'assistant', content: '后台检查已委派。' }
      finish = 'stop'
      delay = 9000
    } else {
      message = { role: 'assistant', content: null, tool_calls: [
        toolCall('call_agent_ok', 'Agent', { prompt: 'child-run-proof-completed', run_in_background: true }, '检查材料'),
        toolCall('call_agent_failure', 'Agent', { prompt: 'child-run-proof-failed', run_in_background: true }, '复核异常'),
        toolCall('call_agent_wait', 'Agent', { prompt: 'child-run-proof-waiting', run_in_background: true }, '核对待处理材料'),
      ] }
      finish = 'tool_calls'
    }
  } else if (userText.includes('work-trace-search-command-proof')) {
    kind = toolResults ? 'search_command_reply' : 'search_command_tools'
    if (toolResults) {
      message = { role: 'assistant', content: '检索和命令核对完成。' }
      finish = 'stop'
    } else {
      message = { role: 'assistant', content: null, tool_calls: [
        toolCall('call_search_match', 'Grep', { path: 'notes', output_mode: 'files_with_matches', pattern: 'MATCH-DETAIL-CANARY' }, 'find matching files'),
        toolCall('call_print_result', 'Bash', { command: 'printf PHASE12-COMMAND-PROOF' }, 'print a local test marker'),
      ] }
      finish = 'tool_calls'
    }
  } else if (userText.includes('work-trace-read-proof')) {
    kind = toolResults ? 'public_trace_reply' : 'public_trace_tools'
    if (toolResults) {
      message = { role: 'assistant', content: '已核对项目说明。' }
      finish = 'stop'
      delay = 1800
    } else {
      message = { role: 'assistant', content: null, tool_calls: [
        toolCall('call_public_read', 'Read', { file_path: 'brief.md', offset: 2, limit: 1 }, 'read project brief'),
      ] }
      finish = 'tool_calls'
    }
  } else if (userText.includes('phase12-stop-proof')) {
    kind = 'phase12_stop'
    message = { role: 'assistant', content: 'STOP-LATE-CANARY' }
    finish = 'stop'
    delay = 8000
  } else if (userText.includes('penguin-confirm')) {
    const last = messages.at(-1)?.role === 'tool' ? lastToolCallId(messages) : ''
    if (last === 'call_readme') {
      kind = 'penguin_end'
      message = { role: 'assistant', content: '已结束本次操作，请核对交付文件。' }
      finish = 'stop'
    } else {
      const second = last === 'call_index'
      kind = second ? 'penguin_readme' : 'penguin_index'
      message = { role: 'assistant', content: null, tool_calls: [
        toolCall(second ? 'call_readme' : 'call_index', 'Write', {
          file_path: 'penguin-dash/' + (second ? 'README.md' : 'index.html'),
          content: second ? 'Open index.html' : '<title>Penguin fixture</title>',
        }, 'create deliverable'),
      ] }
      finish = 'tool_calls'
    }
  } else if (userText.includes('ask-proof') && userText.includes('penguin') && toolResults > 0) {
    kind = 'penguin_plan'
    message = { role: 'assistant', content: '方案为创建网页和说明文件。请确认。' }
    finish = 'stop'
  } else if (userText.includes('calc.js')) {
    // 规则 2：deliverables 全程腿脚本化工具链（Bash/Bash/Bash/文本）。
    if (toolResults === 0) {
      kind = 'calc_fix'
      message = { role: 'assistant', content: null, tool_calls: [toolCall('call_mk_c1', 'Bash', { command: CALC_FIX_COMMAND }, 'fix add(2,2) off-by-one')] }
      finish = 'tool_calls'
    } else if (toolResults === 1) {
      kind = 'calc_test'
      message = { role: 'assistant', content: null, tool_calls: [toolCall('call_mk_c2', 'Bash', { command: CALC_TEST_COMMAND }, 'create task test')] }
      finish = 'tool_calls'
    } else if (toolResults === 2) {
      kind = 'calc_run'
      message = { role: 'assistant', content: null, tool_calls: [toolCall('call_mk_c3', 'Bash', { command: 'node test.js' }, 'run task test')] }
      finish = 'tool_calls'
    } else {
      kind = 'calc_final'
      message = { role: 'assistant', content: 'PASS' }
      finish = 'stop'
    }
  } else if (lastToolResultContent(messages).includes('approved your plan')) {
    // W-0143 卡 4：计划批准续点（引擎 approve tool_result 判据字面——
    // exitPlanModeV2Tool 'User has approved your plan. You can now start
    // coding...' 非 agent 带文形）→ 终局文本（pw 终局断言源）。
    kind = 'plan_continue'
    message = { role: 'assistant', content: 'PLAN-CONTINUE' }
    finish = 'stop'
  } else if (userText.includes('plan-proof') && lastToolCallId(messages) !== 'call_plan1') {
    // W-0143 卡 4：计划链态机（引擎 plan-mode 前置——exitPlanModeV2Tool 非
    // 规划态拒绝「You are not in plan mode」；实勘 shikan script 同序
    // EnterPlanMode → ExitPlanMode）。链终（deny 后 call_plan1 结果在）不再
    // 发臂——落 rule 3 'done' 终局（拒绝终止）。
    // input = {plan}（引擎 buildPlanArm 源字段；内联构造 tool_calls 不走
    // helper——ask 臂同形 strict schema）。
    kind = lastToolCallId(messages) === 'call_plan0' ? 'plan_proof_exit' : 'plan_proof_enter'
    const planCall = { id: 'call_plan1', type: 'function', function: { name: 'ExitPlanMode', arguments: JSON.stringify({ plan: '第一步：建立基线\n第二步：收口并交付 PLAN-PROOF-MARKER' }) } }
    const enterCall = { id: 'call_plan0', type: 'function', function: { name: 'EnterPlanMode', arguments: JSON.stringify({}) } }
    message = { role: 'assistant', content: null, tool_calls: [kind === 'plan_proof_exit' ? planCall : enterCall] }
    finish = 'tool_calls'
  } else if (userText.includes('review-seed-fixture') || /review-(?:one|two)-fixture/.test(userText)) {
    const currentTool = messages.at(-1)?.role === 'user' ? '' : lastToolCallId(messages)
    const id = userText.includes('review-one-fixture') ? 'one' : userText.includes('review-two-fixture') ? 'two' : 'seed'
    const toolId = 'review_fixture_' + id
    const file = 'review.txt'
    kind = 'review_fixture_' + id
    if (currentTool === toolId) {
      message = { role: 'assistant', content: 'REVIEW-' + id.toUpperCase() + '-DONE' }
      finish = 'stop'
    } else {
      const name = id === 'seed' ? 'Write' : currentTool === toolId + '_read' ? 'Edit' : 'Read'
      const args = { file_path: file, ...(name === 'Write' ? { content: 'First draft\nSecond draft\n' }
        : name === 'Edit' ? { old_string: id === 'one' ? 'First draft' : 'Second draft',
          new_string: id === 'one' ? 'First revised' : 'Second revised' } : {}) }
      message = { role: 'assistant', content: null, tool_calls: [{
        id: name === 'Read' ? toolId + '_read' : toolId,
        type: 'function', function: { name, arguments: JSON.stringify(args) },
      }] }
      finish = 'tool_calls'
    }
  } else if (userText.includes('w47-write-preview')) {
    // W47 T5b：CD0 file_preview 臂活体源——Write tool_use（engine 0.1.177+
    // file_preview 臂装配 → Web 卡面消费判据源；0.1.156 落钉 c 的「Write
    // 结构性不可批」已被 CD0 wire 内容扩展解除——头注规则 4 注记沿袭史）。
    // 两态链：首发 Write tool_use；tool 结果后续点 = 终局文本。
    if (toolResults === 0) {
      kind = 'w47_write'
      message = { role: 'assistant', content: null, tool_calls: [toolCall('call_w47w1', 'Write', { file_path: 'hello-w47.txt', content: 'wui1-liveness' }, 'w47 file preview liveness')] }
      finish = 'tool_calls'
    } else {
      kind = 'w47_final'
      message = { role: 'assistant', content: 'W47-WRITE-DONE' }
      finish = 'stop'
    }
  } else if (toolResults > 0 && messages[messages.length - 1]?.role !== 'user') {
    // 规则 3：工具结果后终局（02 卡原形）——续点判据：末条为 tool 结果
    // （回合续点）。末条 = 新 user prompt（多轮族新回合首发）不入本规则。
    kind = 'final_after_tool'
    message = { role: 'assistant', content: 'done' }
    finish = 'stop'
  } else if (userText.includes('approval-proof')) {
    // 规则 4：审批正/拒腿 Bash echo 形（Write 不可批——见头注）。
    kind = 'write_proof'
    message = { role: 'assistant', content: null, tool_calls: [toolCall('call_mk2', 'Bash', { command: PROOF_COMMAND }, 'create approval proof file')] }
    finish = 'tool_calls'
  } else if (userText.includes('ask-draft-proof')) {
    kind = 'ask_draft_recovery'
    message = {
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'call_ask_draft', type: 'function', function: {
        name: 'AskUserQuestion',
        arguments: JSON.stringify({ questions: [
          { question: '交付采用哪种格式？', header: '格式', multiSelect: false,
            options: ['概要', '明细'].map(label => ({ label, description: '输出' + label })) },
          { question: '需要复查哪些内容？', header: '范围', multiSelect: true,
            options: ['主流程', '文件', '配置'].map(label => ({ label, description: '核对' + label })) },
        ] }),
      } }],
    }
    finish = 'tool_calls'
  } else if (userText.includes('ask-proof')) {
    // W-0140 卡 1：AskUserQuestion 结构化 ask 臂（宿主答案通道活体——wire
    // ask_user_request questions 全量结构化载荷经宿主臂透传 → 卡片 → 答案
    // 回写 → 引擎续跑 rule 3 终局）。input = 引擎 AskUserQuestionToolInput
    // questions 全量（option.preview 面 review 注记①同形在场）。
    // 注意：内联构造 tool_calls 不走 toolCall helper——引擎 inputSchema
    // additionalProperties:false strict（顶层仅 questions），helper 注入的
    // description/command 键 = 校验拒 → tool error 终局（活体腿 RED 根因）。
    kind = 'ask_proof'
    message = {
      role: 'assistant', content: null,
      tool_calls: [{
        id: 'call_ask1', type: 'function',
        function: {
          name: 'AskUserQuestion',
          arguments: JSON.stringify({ questions: [{ question: '选哪个方案?', header: '方案', options: [{ label: '甲方案', description: '方案一', preview: 'cfg-A' }, { label: '乙方案', description: '方案二' }], multiSelect: false }] }),
        },
      }],
    }
    finish = 'tool_calls'
    // 取证窗（env 门——缺省零时延，pw 腿语义零变）：ask 臂响应悬挂 = 引擎
    // spawn 存活窗拉长，ps 采样宿主真实 argv。
    if (Number(process.env.MOCK_ASK_DELAY_MS ?? 0) > 0) delay = true
  } else if (userText.includes('请用 Bash 工具') || userText.includes('Use the Bash tool')) {
    // 规则 5：标记文件形（02 卡原形 + T06 逐轮编号扩展）——prompt 显式
    // 「创建标记文件 marker-<名>」→ touch 同名文件于 MOCK_MARKER 同目录；
    // 无显式名 → 原 $MOCK_MARKER 形不变。
    kind = 'tool_call'
    const named = /创建标记文件\s*(marker-[\w-]+)/.exec(userText)
    const cmd = named !== null ? `touch ${JSON.stringify(join(dirname(MARKER), named[1]))}` : COMMAND
    message = { role: 'assistant', content: null, tool_calls: [toolCall('call_mk1', 'Bash', { command: cmd }, 'create temp marker in test project')] }
    finish = 'tool_calls'
  } else {
    // 规则 6：默认纯文本回合（词回显 + 时延）。
    const w = /single word (\w+)/i.exec(userText)
    kind = w ? `text:${w[1]}` : 'text'
    message = { role: 'assistant', content: w ? w[1] : 'done' }
    finish = 'stop'
    delay = true
  }
  const model = body.model ?? MODEL
  record(kind, model)
  const emit = () => {
    res.on('error', () => {})
    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ id: 'mock-1', object: 'chat.completion', created: Math.floor(Date.now() / 1000), model, choices: [{ index: 0, message, finish_reason: finish }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }))
      return
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    const base = { id: 'mock-1', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model }
    const send = chunk => res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, ...chunk }] })}\n\n`)
    if (finish === 'tool_calls') {
      for (const [index, call] of message.tool_calls.entries()) {
        send({ delta: { role: 'assistant', content: null, tool_calls: [{ index, id: call.id, type: 'function', function: call.function }] } })
      }
      send({ delta: {}, finish_reason: 'tool_calls' })
    } else {
      send({ delta: { role: 'assistant', content: message.content } })
      send({ delta: {}, finish_reason: 'stop' })
    }
    res.write('data: [DONE]\n\n')
    res.end()
  }
  if (delay) setTimeout(emit, typeof delay === 'number' ? delay : TEXT_DELAY_MS)
  else emit()
}

const server = http.createServer((req, res) => {
  res.on('error', () => {})
  req.on('error', () => {})
  if (req.method === 'GET' && req.url === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ object: 'list', data: MODELS.map(id => ({ id, object: 'model' })) }))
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
