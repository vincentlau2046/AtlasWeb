# #15 联网搜索波前跨仓勘察（F4，2026-12-08）

- 性质：波前勘察报告（只读源证，零产品改动）；候用户亲选定序 + 工单化。
- 队列关系：与 W-MAINT-2 候批草案 @3f260c2 零冲突（不同文件域）。

## 0. 结论先行

- **载体倾向：A = 引擎工具透传**（引擎改动 ≈ 零；AtlasWeb 侧 = 批准卡富化 + 端到端验证腿 + 可选设置面）。
- 机制全链已在场：引擎无条件注册 WebSearch/WebFetch + 客户端 provider（G-2 既裁）+ 结构化审批通道（stream-json → kernel 权威 → ApprovalCard → stdin 回写）。
- 红线面清点：**零新 host 路由**（B 候选否决理由）；引擎 egress 已有先例（LLM 网关），搜索增量 = 搜索端点 GET + WebFetch 任意 URL GET，且逐调用权限门控默认在场（auth 栅语义保留）。

## 1. 引擎侧事实（AtlasCode，源证逐条）

1. **注册面**：`src/engine/tools/web/index.ts` 头注——「web 族无专属门控槽 = 无条件注册面，49 口径 20/49 → 22/49（§8.59.4）」。
2. **WebSearch 权限**：`webSearchTool.ts:165` checkPermissions → `'WebSearchTool requires permission.'`——逐调用门控（非免批）。
3. **Provider（G-2，2026-09-30 R1 裁定）**：`webSearchProvider.ts`——bing 缺省（`cn.bing.com` SERP 抓取，零 key，best-effort 反爬方差 → SearchProviderError 带指引）｜tavily（Bearer key = env `TAVILY_API_KEY` > settings.json `search.tavilyApiKey`，组合根注入缝已备）；旧 Anthropic 服务端工具车道（web_search_20250305）在 OpenAI 协议网关恒死 = 客户端化为既裁架构。
4. **WebFetch**：`preapproved.ts` ~90 域 GET 白名单 + blocklist 预检（G-3 R2 整裁）；sandbox 网络限制**不继承** preapproved 表（安全注记原文在场——防任意 POST 外联渗出）。
5. **env 面**：`WEB_SEARCH_PROVIDER` / `WEB_SEARCH_ENDPOINT` / `TAVILY_API_KEY`（第三方引擎语义，非 ATLAS_ 命名空间，R1 用户裁定）。
6. 测试缝：`setWebSearchTransportForTesting` / `setWebFetchTransportForTesting`——fixture 回放形零外网依赖可钉。

## 2. AtlasWeb 侧事实

1. **执行 spawn**：`packages/web-host/src/execution/upstream.ts:159` 常带 `--approval-channel stream-json`（W1-a 0.1.129 呈批批复 @af5684e9 形）。
2. **审批链**：approval_request 形 = `{approval_id, tool_name, input_digest, session_id}`（引擎 C1-c 预注册；upstream.ts:264-295 防御解析出 toolName/inputDigest）→ `deps.requestApproval` 透传（executionUpstream.test.ts:286-299 实证 toolName/actionDigest 面场）→ kernel 权威四值决策 → stdin 回写 `approval_response`；创建回合 fail-closed deny（upstream.ts:405-414）。
3. **UI 缺口（T2 候）**：ApprovalCard 在场（批准/拒绝）但**只渲染 approvalId+turnId，不渲染 tool_name/input_digest**——对 WebSearch 用户将见不可辨卡；payload 已有 toolName/actionDigest 可直用，富化近零引擎涉。
4. **转录渲染**：activity 块 = label Pill + status（projection.ts:103，BlockRow 渲染）；工具调用以 activity 面现、工具结果以文本面现（引擎 mapToolResult = Links + REMINDER 文本形）——WebSearch 全链「能用但朴素」。
5. **设置面**：引擎读 settings.json `search.tavilyApiKey` 缝已备；AtlasWeb 执行 cfg 由宿主拷贝 `~/.atlas`（既有形）——key 走文件面即可用；UI 面候裁定。

## 3. 载体候选

| 候选 | 形 | 裁定 |
|---|---|---|
| **A 引擎工具透传** | T1 端到端验证腿（执行会话真跑 WebSearch → 审批卡 → 批准 → 命中入转录，fixture 回放形）＋ T2 ApprovalCard 富化（tool_name + input digest）＋ T3（可选）设置 UI provider/key 面 ＋ T4 e2e/docs | **倾向**；引擎改动 ≈ 零（T2 仅消费既有 payload） |
| B host 侧搜索路由 | host 新路由发起外联 | 否——违零新路由方向 + auth 栅新面 |
| C gateway 服务端工具 | wire 注入服务端工具 | 否——OpenAI 协议车道恒死（G-2 既裁） |

## 4. 风险/审视点

1. **egress 披露**：引擎进程新增搜索端点 + 任意 URL GET 出网；逐调用权限门控保留（批准卡或预授权规则）——工单须显文披露面。
2. **bing 缺省方差**：SERP 反爬/可达性 best-effort——验证腿必须 fixture 回放形（测试缝已备），禁真网依赖判绿。
3. **浏览器事件 schema 复核**：勘察止于 deps.requestApproval 透传面；toolName/actionDigest 是否已达浏览器 SSE 事件面，候工单 §0 一行复核（若缺则 T2 增 kernel 事件透传一件）。
4. 创建回合 deny 形对搜索无涉（正常回合审批链在场）。

## 5. 定序（候用户亲选）

- F4 建议：**W-MAINT-2 = 0.1.18 先行**（零产品 src 面 + M3 golden 仪器先行利 #15 新地板跨日恒等），**#15 = 0.1.19**（本报告 + 亲选 → 工单 → Atlas-reveiw 审计 → 双信号既例全序）。
- 折入顺手项形亦可（M4 已系 docs 面），但 T1/T2 成波面不建议拆散。
