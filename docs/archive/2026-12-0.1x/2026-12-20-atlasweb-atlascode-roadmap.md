# Vince-PC 实施手册｜AtlasWeb × AtlasCode · 从 0.1.37 到商用候选

> 历史归档。文中的版本槽、先后次序与开工指令对应成稿时的状态。当前工作见 [实施入口](../../implementation-index.md)。

交接版 1.0 · 2026-12-20 · 实施负责人 Vince-PC，覆盖两仓。本文是联合任务入口。无需取得原聊天记录即可开始核对。已确认的会话级决策优先于[原单轮模式设计](../../2026-12-20-atlasweb-0137-permission-modes.md)。沿用[商用工作台](../../2026-12-14-commercial-workbench.md)、[用户旅程](../../2026-12-18-workbench-user-journeys.md)和[Coding Agent 清单](../../2026-12-18-coding-agent-gap.md)的未完需求。

## 00｜收到文件后先执行这一页

> 给 Vince-PC 的启动指令。你负责 AtlasCode 引擎和 AtlasWeb 工作台两边。先读 00 和产品边界，只做 01 的基线核对，列出双方已有工作和风险。下一项是 02 的两个故障复现。每次只做一张卡，先列复现和验证方法，再改最少文件，结束时按 08 留下证据及下一项。恢复会话先读最近回执，对照当前 Git 和实际测试产物，不要凭对话记忆跳步。

| 顺序 | 读哪一节 | 交付后才能往下走 |
|---|---|---|
| 1 | 01 开工检查，02 故障定位 | 两仓基线、真实安装版本、两个故障各自的最早失败点或未复现记录 |
| 2 | 03 引擎 A/B，04 Web W1–W5 | 先冻结缺口和用例，再分别实现。Web 可并行做交互和失败测试，正式联调必须用发布件 |
| 3 | 05 权限验收，07 构建与发布，08 回执 | 所有阻塞项通过才交付权限版本。Ubuntu 证据不能代替 macOS |
| 4 | 06 后续卡片 | 从第一个未完成编号开始，各版本重复 01、07、08。不得一口气开发所有波次 |

**决策等级**　“已确认”是用户裁决。“建议、拟议、示例”供制定单项方案，未代表已落地或已批准发布。0.1.38 等是排期标识，若已占用先对比实现，再确定下一个可用补丁号。先核对已有讨论和授权，未决边界集中报裁一次。尤其是跨宿主重启的 Bypass、信任与 TUI 是否共享、改变在途执行、持久写协议及提升到 0.2.0。未决时不扩大权限，继续独立的排查和测试准备。

**实施范围**　Vince-PC 负责两仓各自的方案、实现、验证和交接。PR 用于跨仓契约评审和追踪，不再默认等待另一台 Mac 上的会话开发 AtlasCode。每次写入前按仓库规则记录范围、允许改动的文件、测试、回退与授权。文档交接本身不授权操作真实用户目录、修改真实凭据或发版。

## 已确认

- 审批、Auto、Bypass 都在当前会话保持。Bypass 必须显式开启、显式退出。用户反馈为确认后仍不能发送，或执行仍要求审批。两条路径均按阻塞问题跟踪。
- 当前专注 AtlasCode。保留现有产品注册和隔离机制，AtlasOffice 暂不开发。macOS 与 Ubuntu Desktop 为验收平台。
- AtlasWeb 维护用户交互、会话选择及宿主授权。AtlasCode 负责执行判定、可信配置、规则和权威回执。跨仓缺口以契约 PR 交接，由 AtlasCode 对应 session 实施。

## 调研基线与已知边界

交接前 Web 本机、远端 main 和 Vince-PC 均已到 `6e42496`，产品实现仍为 `a923522`。Code 的远端 master 和 Vince-PC 为 `ab542620`，本次核查使用该主线。Mac 端以已安装的 @atlaswork/atlascode 0.1.156 在 Web 个人模式配置根只读查询 atlasweb 和 daily，两者均为 Auto 不可用（workspace_untrusted）、Bypass 可用。查询未复现用户的具体失败轮次。

**先复用，再补缺口。** Vince-PC 的[旧工单状态栏](../../2026-12-18-wmcppanel1-0.1.34-ticket.md#状态栏)已将以下实现归档。不要重新立项开发同一功能。单独的历史 F4 事后审视仍待用户决定，不把它与本手册的新增需求混为一项。

| 已发布基线 | 复用内容 | 首先查阅 |
|---|---|---|
| 0.1.34 · da3331e | MCP 只读清单和授权探测 | [MCP 记录](../../2026-12-17-atlasweb-0134-mcp.md) |
| 0.1.35 · 9fcdb19 | 供应商、密钥局部更新、角色与测试 | [配置记录](../../2026-12-18-atlasweb-0135-model-settings.md) |
| 0.1.36 · 591736c | 审批预览和 Task 私有快照 | [任务记录](../../2026-12-18-atlasweb-0136-approval-tasks.md) |
| 0.1.37 · a923522 | 单轮权限、实际回执、WebSearch 授权与撤销 | [联调记录](../../2026-12-20-atlasweb-0137-permission-modes.md) |

| 核对点 | 当前行为与影响 |
|---|---|
| [添加目录](../../../packages/web-code/src/views/ProjectMenu.tsx)和[个人模式](../../../packages/web-host/src/personalMode.ts) | 选择后跳转，缺少引擎信任确认。Web 任务配置与独立 TUI 可能分属不同配置根。不能假设一端信任另一端必然可用。 |
| [引擎信任读取](https://github.com/vincentlau2046/AtlasCode/blob/ab542620/src/cli/permissionsCapabilitiesCore.ts) | 逐级查祖先信任，capabilities v1 基于默认模型，只返回可用性与原因，不能管理信任。策略、模型、small 角色分类器等也会限制 Auto。 |
| [发送控件](../../../packages/web-code/src/views/Composer.tsx)与[宿主](../../../packages/web-host/src/execution/executionRoutes.ts) | 勾选只解除一个提交条件。提交开始清勾选，成功恢复审批，失败重试也要再勾选。连接、附件、模型和能力查询仍可能阻断。宿主还会检查本机来源与 CLI。 |
| [引擎判定顺序](https://github.com/vincentlau2046/AtlasCode/blob/ab542620/src/permissions/permissions.ts#L291-L330) | 显式 ask 和安全检查可以优先于 Bypass。当前审批通道缺少足以可靠区分这些原因的结构化字段。不能把所有待批都判为模式失效，也不能自动点击批准。 |
| [规则](https://github.com/vincentlau2046/AtlasCode/blob/ab542620/src/cli/approvalRulesStore.ts#L167-L174)与[任务](../../../packages/web-code/src/views/TaskListPanel.tsx) | 发布版 Always 仅 WebSearch 精确匹配。任务面为会话私有快照。规则不能替代模式，任务清单不能替代运行控制。 |

## 0.1.38 拟交付的操作流程

1. 打开文件夹 → 展示真实目录、信任来源与影响范围 → 选择「仅打开」「信任并打开」「取消」。默认不授予信任。已有项目、最近打开、命令行直开和 Auto 不可用提示均能进入同一管理页。仅打开不承诺只读或沙箱。继承父级信任时明确说明，不冒充可单独撤销。移出最近记录不改变信任。
2. 以任务实际配置根为准，经 AtlasCode 授权后重新读取信任和能力。若仍不可用，分别引导到模型、分类器或策略说明。撤销时只移除当前目录的直接授权，再读取实际状态。不得扩大到父级、写错配置根、启动 MCP、触发推理或自动提交草稿。
3. 输入区固定「会话权限」。选择 Bypass 打开确认对话框，显示工作区、作用时长、风险、例外和退出方式。取消保留原模式和草稿。确认开启独立于发送，不执行任务。开启后常驻「Bypass 已开启 · 退出」，按钮可用键盘访问。切回审批或 Auto 同样退出 Bypass。空会话的确认绑定当前草稿及工作区，建会话成功后只绑定新会话。
4. 会话选择、排队请求和执行回执分别展示。宿主按用户、工作区、会话管理带版本的授权，浏览器不保存越权凭据。每轮重新验证并传入引擎，普通审批沿用隐式 default 以匹配已有规则。队列入队固定选择，切换不升级旧请求。退出或失效后旧 Bypass 队列暂停待重新决定，已运行轮次标明仍按原模式执行并提供停止。若要即时改变在途执行，先停止并检查已有副作用。
5. 刷新、切换后回到同一会话恢复宿主状态。新建和派生默认审批，不继承高权限。建议宿主重启后保留选择记录，Bypass 暂停并要求重新确认。策略变化、信任失效、旧标签页或回执不符时明确阻断受影响的后续操作，不静默降级或自动重试。
6. 发送遇阻时就地显示原因和恢复按钮，保留草稿。已接收后展示「排队 / 等待引擎 / 实际模式 / 失败或未确认」。执行仍待批时显示工具、目标、触发原因和是否为强制检查。没有原因时只标未报告。授权规则分会话与工作区，保存结果与本次执行结果分开，撤销后重新查询。

### 复现和放行条件

- 使用原始安装方式，从空配置和原生目录选择开始，不预置信任、不改用户真实目录。分别在 macOS Safari、Chromium 和 Ubuntu 桌面 Chromium 测试，覆盖键盘、窄屏、附件、首轮、连续三轮、刷新、派生和双标签竞争。
- 路径一，确认后发不出。逐项模拟断线、能力刷新失败、非本机来源、限制环境、模型不可用、附件失败、重复提交。核对按钮原因、宿主拒绝码、恢复后只提交一次。
- 路径二，仍然待批。以审批模式下确实触发待批的无害操作为对照，核对选择、提交标识、入队模式、启动参数、引擎回执、审批事件与临时文件。Bypass 下普通操作连续成功且无普通审批；强制检查仍拦截，硬拒绝不得执行。退出后相同普通操作重回待批。诊断不记录原始命令、密钥或会话正文。
- Auto 测试从未信任到授权、重新检查、允许及拒绝、撤销，再测父级继承、同名目录和符号链接变化。被阻断的启动零推理，分类拒绝时目标工具零执行。Always 复测匹配、冲突、撤销和隔离。

## 双仓排期建议

| 目标 | AtlasWeb 可交付结果 | AtlasCode 配套及放行证据 |
|---|---|---|
| 0.1.38 权限闭环 | 上述两条故障、会话模式、目录信任与撤销、实际回执 | 优先评审下列 A/B，两端从零配置跑完权限场景 |
| 0.1.39 日常工作台 | 侧栏工作区与会话，顶栏项目与分支，中央对话和待处理操作，右栏任务、运行、文件、变更。设置独立页。修复模型、凭据后回到原草稿 | 复用供应商、角色、连接测试和 MCP 清单。核对实际 CLI、配置来源、续轮模型和角色覆盖。验证切换与刷新不丢附件、焦点和阅读位置 |
| 0.1.40 计划和任务 | 区分新会话与创建任务，支持先拆解、方案修订、提问、任务详情与依赖跳转，简单问答不强制建表 | 复用私有快照，核实 Plan 与 AskUserQuestion 的 Headless 往返、任务版本更新及冲突。批准计划不授予工具权限，任务被拒或回滚不报成功 |
| 0.1.41 执行和干预 | 按时序查看公开进度摘要、工具结果、后台作业与子代理。单独停止、重连、恢复，区分取消排队与停止运行 | 验证 Run 身份、父子关系、输出游标、停止回执和进程退出后的可查范围。并行两项只停止一项，断线不重复执行。无公开摘要只展示实际事件 |
| 0.1.42 审查和交付 | 文件写入前安全预览、本轮与全仓差异、测试证据、独立重跑、检查点与恢复预览 | 核实内容预览绑定、变更归属、退出码和回退能力。已有用户修改不丢失，未跑、失败、中断、通过分列。提交与外发独立授权 |
| 0.1.43 项目和扩展 | 目标续跑、上下文与用量、项目指令、插件、Skills、Hooks、MCP 生命周期分批交付 | 先读来源、范围、版本和权限，后核实授权变更与失败恢复。打开面板零启动，联网检测独立确认。跨目录和工作树单独授权 |
| 0.1.44 起至 0.2 候选 | 全链路复验与遗留项清理，必要时拆分补丁 | 复核上次记录的 32 条类型诊断、旧会话与跟随流、长会话与万级文件性能、差异边界、PDF 与外部应用、CLI 会话衔接、安装升级回退及数据保留 |

旧版能力按持续回归管理，包括搜索、派生、导出分享、附件、编辑重发、重新生成、外观、键盘及窄屏。每版均从真实用户入口复测。最终双端在含用户改动的临时仓库完成失败测试复现、计划、四项带依赖任务、拒绝无关安装、并行作业单停、刷新、独立重验和差异审阅。另跑一次普通只读问答。权限、隔离、恢复、安装或交付证据有阻塞，不进入 0.2。

## AtlasCode 拟议契约，尚未提 PR

- **A 工作区信任管理**。建议 permissions trust status/grant/revoke。仅接受宿主已授权的 cwd，返回版本、工作区标识、直接和继承状态、实际作用域、可执行动作与 revision。写入绑定目标、expected_revision 和 operation_id，原子更新，重复请求幂等，冲突重新读取。覆盖路径被替换、配置损坏与父目录继承，禁止通过状态查询产生副作用。复用 TUI 的判定和存储规则。
- **B 权限预检与审批解释**。按实际选择的模型与恢复会话核对能力，启动时同源重验，保留 v1 调用方式。补齐各模式失败原因、实际生效值与工具级强制审批来源。明确区分显式 ask、安全检查、策略拒绝、普通审批、无法判定。预注册枚举、版本、脱敏边界和旧消费者测试。会话记忆由 Web 宿主管理，不要求引擎全局保存 Bypass。
- **后续先验证再立项**。按计划与提问、任务写入、运行控制、文件审批与交付证据、配置和扩展分组。逐项对照正式包 TUI 与 Headless。已有接口直接复用，缺口才提最小契约，写明输入、输出、错误码、作用域、版本兼容和可复现实例。未证明跨进程可控前只显示最后已知状态。

每版实施前核对两端 main、远端分支和 AtlasCode 正式包。出现领先实现先协调。方案确认后开发，双端安装品验收再提交 main、打标签和双组织发布。下载以 @atlaswork 为准，核对校验值、空缓存安装与实际命中的 CLI。分别记录源码、候选包和线上安装的证据，不能以版本号或模拟测试代替实际体验。

## 01｜开工检查和恢复现场

下文 W 表示 AtlasWeb 根，C 表示 AtlasCode 根。命令在 Vince-PC 上用 Bash。每段独立执行，先读结果再执行下一段。读操作可先做。准备依赖、写工单、跑测试、切换分支或发布前，先按当前任务授权和项目规则列方案。

```bash
W="$HOME/projects/AtlasWeb"
C="$HOME/projects/AtlasCode"
for repo in "$W" "$C"; do
  git -C "$repo" rev-parse --show-toplevel || break
  git -C "$repo" status -sb --untracked-files=normal
  git -C "$repo" remote
  git -C "$repo" worktree list
  git -C "$repo" log -3 --format='%h %as %s'
  git -C "$repo" ls-remote --heads origin
done
node --version
bun --version
npm --version
command -v atlascode && atlascode --version
command -v atlasweb
for p in atlascode atlasweb; do
  npm view "@atlaswork/$p@latest" version dist.integrity --registry=https://registry.npmjs.org
done
```

1. 工作目录大小写敏感。Web 目标为 `origin/main`，Code 目标为 `origin/master`。核对所在仓、用户指令、仓内 AGENTS.md（若有）、Code 的 ATLAS.md / AGENT.md、当前发布与测试规则。Node 至少 20。CLI 全局版本、Web 声明依赖、运行时实际启动的 CLI 路径和版本分别记，不能互相替代。
2. 完成上述检查后按同步方案分别 `git -C "$W" fetch origin` 与 `git -C "$C" fetch origin`。在各仓执行 `git rev-list --left-right --count HEAD...origin/main` 及 `git branch -a --no-merged origin/main`，Code 两处 main 换为 master。左数本机独有、右数远端独有。只在干净、同名主分支且仅落后时用 `git merge --ff-only origin/main` 或 Code 对应命令。禁止强推或重置他人工作。交接后 Web 应比 a923522 至少多本手册提交，不能回切旧锚。
3. 对未合并分支检查 `git log --left-right --cherry-pick --oneline 主线...候选`（替换真实引用）和 PR 合并、关闭、内容吸收情况。Code 有旧契约提案分支，不能仅靠分支名称判定落后或擅自合入。若另有领先实现、同题在途或主线分叉，列 SHA、重叠文件及推荐处理，请用户协调或等合入再基于最新主线开发。只有一个 Web main，禁止另建长期主线。
4. 交接时 Vince-PC 的 Code master 存在 `user-e2e/k5-bridge-proxy-v2.py` 本地修改及未跟踪的报告、包、截图。重新检查，全部保留。不执行 clean、reset --hard、全仓 add、自动 stash。若仍不干净，核实修改是否涉及本题，优先使用单独干净检出或按仓规基于最新主线建立隔离 worktree，后续 C 变量改为实际位置。不能把脏文件带进验收或提交。
5. 记录包版本、锁文件、命令退出码、平台和已有失败。检查磁盘、安装依赖、浏览器、桌面会话及测试服务是否可用。已有安装就先验证，缺依赖按锁文件在隔离目录安装，禁止通过升级全部依赖解决测试缺失。Ubuntu 必须有实际桌面，SSH 只证明命令可执行。无桌面用户走 AtlasCode TUI。
6. 同一工作项只能有一个写入者。两仓各维护自己的变更，不互相复制源码。先列现有测试、预期变化与不动范围。仓内已有同题工单则更新其状态，避免开重复工单。后续阶段重新查询最新主线和 npm，过期示例按符号定位，不能按旧行号贴补丁。

## 02｜先找出 Bypass 故障发生在哪一层

**输入**　正式 Web 0.1.37 + Code 0.1.156 为复现对照；若已有更新，再以同一剧本对照当前正式版。仅在临时 HOME、配置、项目和本地可控模型端点测试。不要改真实 daily、真实仓库的信任或规则。先建两个不同父目录下的同名项目，其中一个含空格，另建符号链接别名。测试前核对 cwd 和配置根均在临时范围。用无真实密钥的本机脚本化模型返回固定工具调用，模型服务记录调用次数，不记录请求正文。

**对照用例**　先用审批模式请求一条只在测试项目创建临时标记的无害命令。必须先看到待批，拒绝后标记不存在。若默认直接通过，换一条确实会触发普通审批的无害操作，不能靠删安全规则制造成功。然后重置临时标记，以同一命令复测 Bypass。强制检查单独用测试策略构造，禁止拿真实敏感目录做写入实验。

| 编号 | 观察点和代码入口（相对 W） | 失败时下一步 |
|---|---|---|
| R1 勾选后仍无法发送 | `packages/web-code/src/views/Composer.tsx` 的 blockedByPermission、pending、disabled、上传状态和 requestSubmit，`NewSessionPanel.tsx` 的 health、modelAvailable，`views.css` 的网格占位 | 记录是否看得见、键盘可达、按钮禁用原因、是否发出请求。分别测试鼠标、Enter、中文输入法、窄屏和能力查询慢响应。无请求先修前端，不能删掉禁用判定 |
| R2 请求被拒或没创建会话 | `packages/web-code/src/execution/executionController.ts` → `packages/web-host/src/httpHost.ts` → `execution/executionRoutes.ts` 的 permissionSelection / createSession | 记 HTTP 状态、安全错误码、是否本机同源、工作区授权、受限环境和实际引擎版本。检查模型和附件错误是否误报权限问题。确认失败后草稿还在 |
| R3 请求接受后仍待批 | `packages/web-host/src/execution/upstream.ts` 的 handleSubmit、turn.accepted、queuedModes、首轮/恢复/派生两类启动路径、readPermissionReceipt | 对齐 submitId → turnId → CLI 模式参数 → 回执 requested/effective → 审批事件 → 工具结果。先找首次不一致。确认轮次和会话正确，不能拿上一轮回执 |
| R4 回执确为 Bypass 仍待批 | C 的 `src/cli/print.ts` → `src/engine/permissions/permissionGate.ts` → `src/permissions/permissions.ts` → `src/cli/approvalChannel.ts` | 同一输入对照纯 CLI，区分普通 ask、显式 ask、安全检查和硬拒绝。不能把工具描述 purpose 或预览缺失原因当策略判定。缺证据记 unknown，转 B 契约 |
| R5 显示错误或跳回审批 | W 的 `packages/web-code/src/index.tsx`、`execution/permissionMode.ts` 和 ComposerInput 提交成功/失败路径 | 对照引擎回执和下一轮选择。0.1.37 成功回到 default 是已知旧行为，不能据此倒推上一轮实际模式。测试快速连续发两轮、切会话和刷新 |

每个故障写一条最小记录。包含平台、两包版本、入口、操作、期待、实际、首个偏差、脱敏证据、对应回归测试。若无法复现，列已排除和待补证据，仍可推进已确认的会话级需求，不能宣称旧问题已修好。

## 03｜AtlasCode 实施卡 A、B

**共同前提**　先用正式包与 TUI、Headless 做最小对照，在两份契约 PR 中列已有能力、缺口、请求响应、错误码、旧版兼容和测试。已有相同 PR 就续用。以下结构是供审议的提案，不可把示例命令当作 0.1.156 已有命令。双方冻结字段后才写生产适配。协议要从真实输出取样，文档与发布版不一致时先登记差异。

### A｜AC-01 工作区信任

- **定位**　C 的 `src/atlascode/cli.ts` 分派、`src/cli/handlers/permissionsCapabilities.ts`、`src/cli/permissionsCapabilitiesCore.ts` 的 readPersistedWorkspaceTrust、`src/permissions/workspaceIdentity.ts`、`src/tui/utils/config.ts`、`src/tui/components/TrustDialog/TrustDialog.tsx`。先画一张表，对齐 TUI、独立 CLI、Web 任务子进程的 cwd、配置根、祖先查找及异常行为。路径字符串 normalize 不等于 realpath，稳定 ID 不等于写入授权。
- **先写失败测试**　空配置无信任、直接授权、父级继承、直接和继承同时存在、撤销后仍继承、同名不同目录、链接换目标、配置损坏、并发修改、重复操作、策略拒绝。读和改均不创建会话、不触发模型、工具、MCP、Hooks 或网络。
- **再实现**　复用统一的配置路径解析、锁及原子写入逻辑，读改写只变当前目录授权，保留其他用户字段及其他项目。只读查询、写入、实际执行读同一有效状态。不要从 CLI 直接导入 TUI 组件。配置损坏不得重建覆盖。禁止浏览器传任意路径或指定配置根，禁止借信任修改权限模式或 Always。
- **候选协议**　`permissions trust status|grant|revoke --json --version-contract 1`，当前目录由宿主指定。写请求通过约定的结构化输入传入 `workspace_id, expected_revision, operation_id`。成功返回 `v, workspace_id, revision, direct, inherited, effective, allowed_actions`。仅对授权对象返回必要范围说明，勿回传配置全文。若沿用现有管理命令惯例，业务失败返回 JSON error，参数错误和内部异常分别退出 2、1，stdout 不混杂诊断。具体输入通道、revision 覆盖范围、幂等期、错误枚举和退出码必须在 PR 写明。
- **验收**　授权后另起进程查询并实际运行，撤销后再次另起进程验证。直接授权撤销而父级仍信任时 effective 仍为真。并发同版本写至多一笔生效，过期不写，重复 operation 不产生第二次变更。确认后目录或配置身份变化必须拒绝。TUI 与 Web 配置根不同时展示差异，不跨根偷偷写两份。

### B｜AC-02 能力预检、AC-03 强制审批解释、AC-04 执行回执

1. 在 C 的 `src/modelprovider/modelConfigQuery.ts`、`src/cli/permissionsCapabilitiesCore.ts`、`src/cli/permissionsAutoClassifier.ts`、`src/permissions/resolvePermissions.ts` 和 `src/cli/print.ts` 对照默认模型、显式覆盖及 resume 的真实解析顺序。预检不触发推理，启动前同源重验，配置漂移不允许沿用旧的通过结果。
2. 保留 `permissions capabilities --json --version-contract 1` 及现有规则接口。旧调用无新增必填项。v1 的 session_id 为 null，不能用它假装查到了续轮配置。新增选定模型、恢复上下文或改变输出语义时先确定新版本协商方式。明确引擎可用、宿主允许、本轮执行三者的差异。
3. 在 permissionGate 保留判定的受控类别，沿 print 的审批通道传给界面。建议枚举 `ordinary_ask | explicit_ask | safety_check | policy_denied | unknown`，分别定义用于 ask 或拒绝事件的集合。硬拒绝不能变为可批准。禁止回传原始规则、环境变量、提示词和未经脱敏的路径。保持既有强制检查和工具拒绝的优先级。
4. 回执核对 v、workspace_id、session_id、requested、effective。0.1.156 的结构化失败主要覆盖 Auto，不可猜测其他模式失败原因。补齐可判定的拒绝和失败面，明确无会话前失败、零工具轮、重连、非零退出与旧消费者行为。禁止无提示降级。校验在引擎副作用之前完成，不能靠 Web 事后看到回执补救。
5. 测试老 Web + 新 Code、新 Web + 旧 Code、新新配对。原消费者逐字段验证，禁止擅加不兼容事件种类。保留原审批规则 wire，新增字段/事件需按仓库 schema 规则预注册并运行完整检查。每项交付标出正式包版本、已冻结契约、最小可运行示例和错误样本。

**0.1.156 接入陷阱**　普通审批匹配已保存规则依赖 CLI 未显式传 `--permission-mode`，不要擅自改成 `--permission-mode default`。Always 的 offer 位于 approval_request 内，实际决策行是 `approval_decide_and_save`，结果是 `approval_rule_result`。按当前包验证 offer、operation、approval、revision 和 scope 的绑定。保存失败时本次操作仍可能执行，禁止自动重发。不要根据早期草稿扩大工具白名单。

## 04｜AtlasWeb 实施卡 W1–W5

相对 W，H 代表 `packages/web-host/src`，U 代表 `packages/web-code/src`。先按符号确认当前实现。只将本卡涉及的路径列入变更范围，新增模块先查是否已有同职责实现。

### W1｜目录选择与信任，依赖 A

1. 从 `U/views/ProjectMenu.tsx`、`H/projectActions.ts`、`H/projectRegistry.ts`、`H/personalMode.ts`、`H/desktop.ts` 追到实际启动进程。当前 pick 会直接 switchProject 并返回 url，必须把选择和确认拆成两步。取消不得跳转、记入最近或写信任。
2. 宿主暂存系统选择的候选目录及身份，给页面短期、单次、绑定当前用户和来源的选择引用及可核对的显示信息。仅在授权范围内调用引擎查询。确认时重新核对真实目录与选择引用，过期或变化让用户重选。所有写操作检查已有宿主认证、本机同源和目标授权。
3. 对话框提供「仅打开」「信任并打开」「取消」，展示规范化路径、当前来源、对子目录的影响及撤销入口。仅打开不写信任，不把未信任说成隔离执行。信任写入失败不自动切换，允许用户改选仅打开。成功后按执行进程真实配置根回读，信任持久化成功与打开工作区成功分别反馈。
4. 最近项目、直接指定 workdir、已打开项目和 Auto 原因旁复用同一管理入口。撤销和移出最近记录分开。弹窗取消后焦点归位，保留草稿。旧引擎没有接口时仍可仅打开，显示缺失能力及实际版本。

### W2｜会话权限状态和排队，复用既有 CLI，B 完成后联调

- 在 `H/httpHost.ts`、`H/execution/{executionRoutes,permissionMode,upstream,queue}.ts` 追踪授权与队列。优先复用已授权的会话对象。建议由宿主保存 `用户 + 产品 + 工作区 + 会话` 下的模式、修订号及 Bypass 授权状态。选择变更与消息提交分开，服务端检查旧版本、并发标签及本机确认，旧客户端单一布尔值不能授予持续 Bypass。
- 还没有 session 的首轮用宿主绑定的草稿引用。建会话成功只转移一次；取消、切目录、派生、新草稿不能复用确认。重试用同一个提交标识查结果，不能重复启动。草稿正文和授权记录分开存。
- 每次 submit 将所选模式和授权版本固定到请求，turn.accepted 后绑定真实 turnId。排队期间切高权限不升级旧轮。运行前重新校验。退出即阻断未开始的旧 Bypass 轮，暂停并提示重新确认或取消；若现有队列无法暂停，先提出队列契约，不得默默按另一模式执行。正在运行的轮次不能靠修改下拉框改变。
- 检查首轮实时启动、非实时创建、续轮、派生和重连。终态按 turnId 查回执，不能只覆盖会话最后一条。模型和能力查询失败时保留最后已确认信息并标明过期，禁止发起未证实的高权限操作。不能用 localStorage 或客户端标志位作授权依据。

| 当前状态 | 触发 | 下一状态与禁止行为 |
|---|---|---|
| 审批或 Auto | 选择 Bypass | 待确认，原模式仍有效。关闭或取消不提交、不切换 |
| 待确认 | 确认开启 | 等宿主确认后进入 Bypass，失败保留原选择并显示原因，不自动发送 |
| 三种已选状态 | 发送成功或失败 | 会话选择不清零。分别记录接收结果与实际执行模式。失败保留草稿 |
| Bypass | 退出或切至其他模式 | 拒绝复用旧授权并处理队列，显示当前运行是否仍在旧模式。切换目标不可用时提供明确退出到审批 |
| Auto | 信任或模型变更 | 展示不可用原因及修复入口，用户自行选择恢复或转审批 |
| 任意 | 同会话刷新或多标签冲突 | 从宿主查最新 revision，陈旧写入失败。鉴权失效或状态无法确认时暂停高权限 |
| 任意 | 新建、派生、切其他工作区 | 默认审批或恢复目标自身的合法状态，绝不继承源会话授权 |

### W3｜输入框、确认和回执

改 `U/views/{Composer,NewSessionPanel}.tsx`、`U/execution/{executionController,permissionMode}.ts`、`U/index.tsx`、`U/views/views.css`。新会话与续聊使用同一权限控件。移除单轮自动复位及旧勾选交互，保留防重复提交、中文输入法、粘贴附件与禁用条件。

- 输入框工具栏独立安排附件、模型、会话权限和发送。窄屏允许换行，权限操作不能被输入框、滚动容器或发送按钮遮挡。加载中、不可用和已开启分别显示。禁用时旁边必须有可读原因和下一步，不能只靠灰色选项或鼠标悬停。
- 对话框标题「开启 Bypass」，写清目录、当前会话、普通命令和写入可直接执行、强制例外、退出位置。取消为安全焦点，Esc 可关闭，回车不能顺带发送。确认按钮调用真实授权请求，处理中防双击，成功后常驻「Bypass 已开启 · 退出」。切换模式本身零推理。
- 分区展示「会话权限」「此轮正在使用」「下一条排队请求」。收到绑定正确的引擎回执才显示「实际生效」。旧轮、空回执、串会话、失败不能显示成功。退出时若尚有在途执行，明确可停止及已发生的修改不会回滚。

### W4｜审批详情与 Always

改 `H/execution/{approvals,approvalPreview,upstream}.ts`、`U/views/{ApprovalCard,PermissionRules}.tsx`。审批卡列出操作目的、引擎要求确认的原因、工具、目标、命令完整预览、范围、待批状态及过期处理。缺字段显示未报告。无法安全核验关键操作只可拒绝。强制审批标明即使 Bypass 也需要确认。禁止前端自动批准。

仅收到可验证 offer 时展示「仅本次」「本会话始终允许」「此工作区始终允许」，另有明确拒绝。工作区规则二次确认，显示匹配内容和撤销位置。只允许引擎给的范围。列表按当前授权范围查询，撤销前重新核对目标，撤销后回读。并发 stale、已消费、过期、存储错误分别反馈。保存失败单独显示本次执行状态或未知。预览敏感内容不进入分享、历史、日志或诊断。

### W5｜适配正式包

A/B 未发布时可以先用固定协议样本开发 W1–W4，样本只放测试。上线前用正式包重录，删除任何生产假数据。检查根 `package.json`、`packages/web-host/package.json` 精确依赖及 `bun.lock`、`package-lock.json` 实际解析。核实 `H/launchCli.ts`、`H/execution/spawnTarget.ts` 和实际 PATH，单靠 pin 不能证明运行命中。旧版本缺能力要能回到普通审批，绝不伪造信任写入、回执、已保存规则或自动模式。

## 05｜0.1.38 阻塞验收清单

每行分别记录 macOS Safari、macOS Chromium、Ubuntu Desktop Chromium 的实际结果。引擎层用例按操作系统记录，不用伪造浏览器记录。首轮、续聊、派生都进入验收。先给未读本手册的使用者从正常安装入口走一遍，再跑自动化。仅用脚本设置元素值无法证明真实可点击。

| ID | 操作 | 通过条件 |
|---|---|---|
| T01 | 原生选目录，取消，再仅打开 | 取消无变化，仅打开不新增信任，Auto 有原因和入口，能正常审批对话 |
| T02 | 已有项目授权、重新进入、撤销 | 实际进程回读一致；Auto 再检查，撤销影响下一次启动；最近记录不变 |
| T03 | 直接授权与父级继承并存，路径别名、同名目录、替换链接并发操作 | 只改目标直接记录，继承如实显示，路径变更拒绝，其他项目不串 |
| T04 | Auto 未信任、策略拒绝、模型不匹配、无 small、分类器拒绝和超时 | 启动前拒绝时零推理；分类拒绝时目标工具零执行；恢复后用户手动重试，允许路径有实际证据 |
| T05 | 无正文先开启 Bypass，再取消或确认，键盘、Tab、Esc、中文输入法和鼠标操作 | 取消不切换，确认不发送，状态和退出入口可见。附件错误、断线、受限宿主、模型失效均解释且可恢复 |
| T06 | 审批对照 → 同一操作 Bypass 连续三轮 → 刷新 → 切回会话 → 退出再发 | 每轮回执正确，普通操作在 Bypass 无普通审批且各执行一次，退出后再待批。审批和 Auto 各连续三轮保持 |
| T07 | Bypass 内触发强制 ask、受保护操作和硬拒绝 | 强制原因可辨，拒绝后无副作用，硬拒绝不能批准；同一普通操作不误报强制 |
| T08 | 排队后切换或退出、双标签竞争、重复提交、旧回执晚到 | 不升级旧请求，不恢复已退出授权，不重复执行，不用旧回执覆盖当前轮 |
| T09 | 新会话、派生、刷新、断线、宿主重启、切换产品测试槽位 | 模式按已确认的生命周期恢复，隔离成立；未确认的重启策略不得以猜测结果放行 |
| T10 | WebSearch 会话与工作区 Always、换参数、换项目、撤销、版本冲突 | 精确匹配才免批，作用域正确，撤销后再待批，保存失败和本次执行分列 |
| T11 | 旧引擎、新引擎，缺字段、零工具、超时、受限来源 | 旧功能仍可用，未验证能力不开放，未知不报成功，敏感内容不出现在日志或导出 |
| T12 | 375、768、1280 和宽屏，缩放 200%，浅色、深色及长路径 | 入口、取消、确认、发送、退出、错误修复均可见可达；无横向截断、重叠和焦点丢失 |

提交证据至少包括原生入口截图、脱敏回执、工具调用计数或独立文件结果。测试中有任何误授权、真实写错目录、重复执行，立即停止受影响测试，保存脱敏证据并报告，先加复现再修复。

## 06｜后续实施卡与需求对照

追踪号沿用 [36 项审计](../../2026-12-18-coding-agent-gap.md)，AC-01～04 见 03。下列 AC 编号是待验证的能力需求，不是已存在的命令。每张卡先对照正式包 TUI、Headless 和 Web 三列，逐项标记可复用、部分、缺失、未测。缺口按 03 的标准提小型契约，未确认字段不要接入生产。后续功能不阻断 0.1.38 独立交付。

### P39｜日常工作台与配置（A01、A02、A03、G03）

1. **布局**　从 W 的 `packages/web-layout`、`packages/web-shell`、U 的 `index.tsx`、`views/SidebarColumnView.tsx`、`views/ConversationView.tsx`、`views/ModeSlot.tsx` 和样式入手。桌面左栏按项目筛选会话和待处理事件，顶栏显示项目、完整路径入口、Git 分支和信任。中央保留当前问题、结果和固定输入区。右栏按已交付能力放任务、运行、文件、变更，可调宽、收起、最大化。窄屏转抽屉或独立页，关闭后回到原位置。创建聊天入口改为「新会话」，不能假称创建了 Task。新能力未接入时不放空按钮。
2. **设置页**　将 `U/settings/settingsPanel.tsx` 扩展为独立页面和分类导航，复用 `ProviderSettingsPanel.tsx`、`McpPanel.tsx`。先交付通用、工作区、模型与供应商、权限、MCP、诊断。设置打开不测试连接。诊断显示运行时实际 CLI 和配置来源，错误直接跳往可修复项，返回原目录、会话、草稿、已验证附件、滚动及焦点。
3. **C 配套**　对照 `src/cli/providerSettingsCore.ts`、`src/modelprovider/modelConfigQuery.ts` 与 W 的 `H/execution/{modelChoices,providerSettings}.ts`。核对默认、项目、角色、显式模型、Agent 和 effort、环境及策略覆盖的有效次序。复用脱敏读取、带版本局部保存和独立授权连接测试；无可验证凭据状态时显示未验证。核实续轮实际模型及回退，缺口补契约。旧密钥不回显、不入草稿。
4. **过关**　修改测试配置后从另一端读回，外部并发修改出现冲突且不丢输入。未确认测试零请求，确认仅请求一次并提示可能计费。首轮与续轮对照实际模型。附件失效可重选，选择区、图片和日志可先审阅。完成切换目录、重开、设备宽度、深浅色和键盘检查。

### P40｜计划、提问与工作项（B02、B03、B04、C01、C02、C03、C04、C05、C06、C07）

| 先后 | AtlasCode 检查及缺口 | AtlasWeb 实施和验收 |
|---|---|---|
| AC-05 Plan | 从 `src/engine/tools/plan/exitPlanModeV2Tool.ts` 对照 TUI。核实计划正文、版本、待决身份、修改与批准、取消和超时 | 会话内可展开版本、提出修改或批准当前版。改版后旧批准失效，批准不额外授予工具权限。计划状态与权限模式分开 |
| AC-06 提问 | `src/engine/tools/askUser/askUserQuestionTool.ts`，验证 Headless 是否能结构化等待并接收答案 | 选项、自由补充、取消、刷新后恢复，一次性答复。无默认代选，不把答案写入审批 stdin |
| AC-07 Task | `src/cli/handlers/taskSnapshot*.ts`、`src/engine/tasks/tasks.ts`、`src/engine/tools/tasks/taskCreateTool.ts` 和同目录 taskUpdateTool。核验 private / 不可用、revision、依赖、负责人、Hook 拒绝及跨端隔离 | 先扩展 `H/execution/taskSnapshot.ts` 和 `U/views/TaskListPanel.tsx` 做列表、过滤、详情、阻塞和跳转。再做「先拆解」，仅显示真正创建成功的项。手工增删改、拆分排序、认领释放、指定执行和继续就绪项逐项验证写契约后开放 |

Task 只认引擎给的 ID、owner、blockedBy 和状态。pending / in_progress / completed 为状态，阻塞与就绪由依赖决定，deleted 是操作。不得把 Todo、会话、排队消息和后台作业伪装成 Task。写入明确 scope、revision 和幂等标识，冲突回读，不能覆盖其他窗口或 TUI 修改。无契约时只读，禁止 Web 自建任务库。

**过关**　构造四项依赖，1 复现，2 修复与 3 补用例都依赖 1，4 回归依赖 2 和 3。2 完成但 3 未完成时 4 仍阻塞。模拟 Hook 拒绝完成、循环依赖、两人认领、刷新、续聊与派生，逐项对表。简单问答不强制建计划或任务。

### P41｜运行观察、干预与恢复（D01、D02、D03、D04、D05、D07、E01、E02、E05、G01）

1. **AC-08**　从 C 的 `src/engine/coordinator/tasks/sdkEventQueue.ts`、`src/engine/tools/tasks/taskOutputTool.ts`、`taskStopTool.ts` 和 print 启动/退出路径验证作业 ID、类型、输出游标、停止回执和退出后可达性。逐类测试进程存活与关闭。不能按裸 PID 停止，不能把停止命令塞给审批通道。
2. **AC-09**　子 Agent 展示父子关系、当前作业、输出、终态及返回主会话入口。Task 与 Run 仅按引擎显式引用关联。缺关联时分别列出。不能按名称、时间或相同数字猜测关系。
3. **AC-10**　W 的 `H/followPump.ts`、`H/execution/{upstream,delivery}.ts`、`U/projection.ts`、`U/views/{ConversationView,QueueList}.tsx` 做真实时间线，显示当前操作、耗时、最近事件，连续读取可折叠，失败和待批保持可见。按需显示引擎允许公开的摘要和脱敏结果；无摘要时只展示事件，不输出私有推理。无总量不显示百分比，历史截断须标范围。
4. **恢复**　分别标识停止某作业、停止本轮、移除排队项和拒绝一次。重连先取快照再按事件标识去重补齐。找不到进程时显示最后已知状态，不自动重放。逐轮进程无法满足跨轮运行时单独评审常驻方案，不能自行引入新调度器。
5. **过关**　同时运行两个受控作业，仅停其一，验证另一项继续。刷新、断网、宿主重启、重复事件均不重复执行。首次输出、历史长会话、上滚阅读及回到底部正常。搜索、派生、导出与 CLI 会话衔接不混入其他工作区。

### P42｜审批预览、代码审阅与交付（E03、E04、F01、F02、F03、F04、F05）

- **AC-11 文件审批**　C 查 `src/cli/approvalChannel.ts` 和具体写工具。旧协议无法完整展示写内容时维持拒绝。新契约绑定工具、目标、原版本、补丁和一次性操作，预览变化必须重批。W 的 `ApprovalCard.tsx` 显示新增、删除、修改和越界风险。脱敏或截断影响关键判断时不可批准。不得为写工具放开通配 Always。
- **AC-12 交付证据**　W 的 `H/execution/{turnDiff,delivery}.ts`、`U/views/{WorkspaceFiles,PatchView,DeliverablesCard}.tsx` 并列本轮磁盘净变化、当前 Git 暂存/未暂存/未跟踪、可归属的工具记录和测试证据。覆盖重命名、删除、新建、二进制、超限、权限位和纯索引变化。无法确认作者或无法读取要明确说明。回归 PDF、Markdown、图表、VS Code、Obsidian 及系统默认应用。
- **AC-13 恢复**　核实检查点及回退边界。恢复前先预览文件与版本冲突，用户另行确认，遇到并发修改阻断，保留用户原有改动。跨目录授权、工作树创建、提交、推送、PR 和分享分别确认，不能绑定到「批准计划」。
- **过关**　用含原有修改的真实临时 Git 仓库，构造一项失败、一项未跑、一项中断和一项通过的测试。记录独立退出码，重跑是新授权动作。任务已全部完成仍显示失败。回退冲突不破坏原改动。缺失证据不得标为通过。

### P43｜项目上下文和扩展（A04、A05、B01、G02）

1. **AC-14**　核实 Goal 的查看、续跑、暂停与清除，Context、压缩、用量、费用、项目指令和记忆来源。目标不等于会话结束，压缩后保留任务引用。用量没有回执显示未知，不能填零。配置或记忆内容默认收起，敏感字段不可分享。
2. **AC-15**　按插件、Skills、Hooks 分开做只读清单，显示来源、版本、作用域、权限、生效时点和错误。再逐项核实安装、更新、启停、卸载的授权和失败恢复能力。显示一个插件带来的工具及权限，打开页面不加载插件代码、不执行 Hook。
3. **AC-16**　复用 C 的 `src/mcp/{mcpInventory,mcpProbe,mcpProbeRemote}.ts`、W 的 `H/execution/mcpPanel.ts` 与 `U/settings/McpPanel.tsx`。区分已配置、已连接、当前可用。打开清单不启动服务，主动探测单独确认。核对版本、策略和实际连接使用同一有效配置，密钥不可传给 MCP 子进程。配置写入与启停有正式契约后再开放。
4. **过关**　隔离服务计数器验证打开面板零启动、取消零请求、确认探测仅一次。版本过期不连接，故障可恢复，卸载前展示影响范围，切换工作区不串授权。

**D06 单列跟踪**　团队消息、协作、工作流与定时任务保留为后续增强，先核实 Headless 支持、后台寿命、身份和取消语义。未单独裁决不加入当前初版，也不得登记为已完成。AtlasOffice 同样不进入实现。

### P44+｜质量收敛及候选资格

- 回看上次记录的 32 条 TypeScript 诊断，以当前基线重测，按根因消除。禁止全局关闭检查、跳过既有失败或改断言迎合错误。复核真实浏览器安装套件和旧会话跟随流。
- 建立固定长会话与万级文件测试集，记录硬件、样本数、冷/热首屏、输入响应、峰值内存和事件积压，对比同机同数据的旧版。先冻结可接受指标再判定，不能只写“性能正常”。
- 两台桌面从空缓存安装，完成 P40 的四项修复。保留一处已有用户修改，审核计划、拒绝无关安装、执行授权命令、并行单停、刷新、切项目再返回、独立重验、核对最终 Git 差异。另跑一次只读问答。回归历史搜索分组、重发、重新生成、引用附件、复制、分享和脱敏。
- 用隔离数据副本演练旧版升级、失败恢复、降级读取。不得回退生产目录或真实用户数据。列出遗留项、影响、负责人和下一步。未经用户明确决定不得自行切到 0.2.0。

## 07｜执行命令、验收和发布顺序

以下命令是可复查的入口，基于交接锚点。先按 01 确认变量、实际脚本和依赖，按卡选择，在隔离检出分段执行。每段先确认前置条件，退出非零先分类处理，不能只看最后一条退出码。测试只用临时配置与明确授权的端点，禁止将 token、含认证的 URL、Cookie、真实用户消息、配置全文或未脱敏录屏写进报告。

### 引擎侧

```bash
(
  set -eu
  cd "${C:?先设置 C}"
  bun test --isolate tests/unit/permissions-capabilities.test.ts tests/unit/permissions-auto-classifier.test.ts tests/unit/cli-approval-channel.test.ts tests/unit/cli-approval-rules-store.test.ts tests/unit/cli-permissions-rules.test.ts tests/unit/permissions-approval-rules.test.ts
)
```

加入本次新测试，随后按 C 当前 gate 运行 `bun run lint`、`bun run typecheck`、`bun run test`、`bun run build` 和适用的契约、边界、运行时、carrier、实际 CLI 与安装验证。参考 C 的 `docs/2026-12-20-wapprovalrules1-ticket.md`，不得沿用旧工单的发布授权。协议、产物或行为变化按 C 完整发布要求处理，不能只跑上面的定向用例。检查产物差异，按 C 自身流程验收、合入、发布、记录正式版本和 SRI 后，W 才能将其作为正式依赖。

### 工作台侧

```bash
(
  set -eu
  cd "${W:?先设置 W}"
  bun test packages/web-host/test/executionRoutes.test.ts packages/web-host/test/executionUpstream.test.ts packages/web-host/test/executionQueueApprovals.test.ts packages/web-host/test/executionWorkspaceAuth.test.ts packages/web-host/test/upstreamCreateSessionFork.test.ts
  bun test packages/web-code/test/executionController.test.ts packages/web-code/test/executionViews.test.tsx packages/web-code/test/newSessionPanel.test.tsx packages/web-code/test/composerAttach.test.tsx packages/web-code/test/taskListPanel.test.tsx
  ATLASCODE_ROOT="${C:?先设置 C}" bun scripts/verify-kernel-boundary.ts
  bun run build
)
```

上面的测试不能覆盖 T01–T12。补齐宿主授权、UI 交互、真实包浏览器和引擎拒绝的自动化用例，再运行仓库完整测试和类型检查。W 根脚本为 `bun run test`、`bun run build`，无名为 typecheck 的根脚本。核实沿用的 TypeScript 编译器和版本后用本地 `tsc --noEmit -p tsconfig.json` 或等效固定版本命令，前后使用同一工具链。记录每个已知基线失败及本次差异，新增错误必须清理；旧失败要有明确处置，不能算绿。

### 双组织候选与浏览器

仅在进入补丁交付、版本和依赖确认后执行。W 根与 `apps/atlasweb/package.json` 的 version 必须一致。两个包要从同一候选源码、锁文件和环境生成，各自记录完整性。使用绝对临时输出目录，保留已验收字节。

```bash
(
  set -eu
  cd "${W:?先设置 W}"
  OUT="$(mktemp -d)"
  printf 'candidate directory: %s\n' "$OUT"
  bun scripts/build-npm-package.ts --name @atlaswork/atlasweb --out "$OUT"
  bun scripts/build-npm-package.ts --name @atlasharness/atlasweb --out "$OUT"
  V="$(node -p "require('./package.json').version")"
  TGZ="$OUT/atlaswork-atlasweb-$V.tgz"
  test -s "$TGZ"
  test -s "$OUT/atlasharness-atlasweb-$V.tgz"
  ATLASWEB_TGZ="$TGZ" ./node_modules/.bin/playwright test --config=e2e/playwright.config.ts --list
)
```

最后一行仅枚举用例。先读 W 的 `e2e/globalSetup.ts` 和 `e2e/fixtures/installedApp.ts`。既有部分测试要求凭据，新增权限测试使用隔离假模型和正式 CLI，不从个人目录复制真实密钥。将实际候选包绝对路径设为 ATLASWEB_TGZ，核实依赖后执行同一命令去掉 `--list`。按当前配置新用例使用 `e2e/*.pw.ts`，单 worker。无法跑的腿列出原因和替代证据，不能将 Chromium 或 WebKit 模拟结果记为真实 Safari。安装品还需验证启动路径命中预期 CLI，W 依赖 pin 不能替代独立 CLI 安装。

**长任务**　启动前记录测试集、预计产物、超时、进程与日志位置。运行中检查进程、输出和产物更新时间。超时或无进展时记录最后成功项、退出码、异常和待恢复编号，及时报告。进程消失但没有终态报告按未完成处理。只结束本轮自己启动的临时进程，不动用户服务。

### 发布检查（单独获得相应授权后）

1. 复核两端分支、远端 HEAD、同题工作和 staged diff。若期间主线前进，先协调合入并在最新树重测受影响项。只提交本题文件。Web 按 [版本契约](../../version-contract.md) 和 [SRI 示例](../../sri/v0.1.37.md) 记录两个 scope 各自的 SHA-256、SHA-512 与版本，区分候选和上线结论。
2. 双端安装候选验收通过再提交、推送 main 和对应 v 标签。发布已验收的两个本地 tarball，按仓库现行规范用 `npm publish ./文件名.tgz`，不重新构建。确认两组织版本与 registry integrity 分别一致。两包名字不同，不能要求二者的哈希彼此相等。
3. 用户侧只下载 `@atlaswork`。用空缓存分别拉取明确版本的 Web 和配套 Code，核对 registry、发布记录和下载件，隔离安装后查实际运行版本，至少重跑启动、选目录、模式切换、真实工具及退出验证。若线上 404，记录元数据与下载结果，有限重试并报告，不能以 latest 可见代替安装通过，禁止重复发布相同版本。
4. 仅一组织成功时停止下一补丁，保存已成功的版本和校验值，查明失败原因，按授权只补未发布的一侧。线上回归失败先停推广，按已验证的上一对版本在隔离环境恢复，保留用户数据。不得擅自删除 npm 版本、重打标签、强推或覆盖配置。

## 08｜停工条件、回执与接班

| 遇到的情况 | 必须做的事 | 可以并行做的事 |
|---|---|---|
| 有同题领先实现或他人未提交工作重叠 | 停止相关写入，列出证据与协调方案 | 核读接口、整理复现步骤 |
| 行为边界未裁决或字段不一致 | 提交最小差异、风险、选项与推荐，冻结前不写越权逻辑 | 做负向用例和不依赖字段的界面 |
| 缺正式引擎包、无另一桌面或缺少授权 | 标为阻塞并写明缺哪一项，不代签通过 | 本机定向检查、已具备的另一平台验收 |
| 复现权限串用、错误写入、密钥暴露、重复执行 | 停相关链，保护现场，脱敏报告，先做回归测试 | 只做不扩大风险的核查 |
| 任务中断或交给下一会话 | 保存真实最后产物和失败项，重新读基线、diff 和回执 | 从最早未通过的卡继续，避免重复写入和发布 |

每张卡结束在对应仓的当前工单或验收记录追加以下内容。短上下文只需重读 00、当前卡、最近回执和该卡涉及的验收行。所有状态用「未开始 / 进行中 / 阻塞 / 已实现待验 / 已验收 / 已发布待线上验证 / 线上通过」中的一个。只有发布项才使用最后两种状态。

```text
卡号 / 负责人 / 状态 / 日期
Web 主线 SHA、候选 SHA 或工作树差异、版本
Code 主线 SHA、候选 SHA、正式包版本、实际启动路径与版本
已批准的范围 / 尚未裁决的行为 / 依赖 PR
复现步骤 / 期待 / 实际 / 首次偏差
修改文件与原因 / 未动的用户文件 / 回退办法
测试命令、退出码、通过数、失败数、跳过数、基线差异
用例 ID | 平台与浏览器 | 候选或线上 | 期待 | 实际 | 脱敏证据位置
发布记录与校验值（未发布写未发布）
阻塞项 / 风险 / 需要谁决定什么
下一张卡和第一条可执行动作
```

**本次交接起点**　已有 0.1.37 和 0.1.156 发布记录。尚未实施本手册的新需求，未在本次交接中复现用户失败轮次。第一步为 01，首个工程结果是 02 的两条故障报告与回归用例。不要从修改版本号、全量重构或直接发布开始。
