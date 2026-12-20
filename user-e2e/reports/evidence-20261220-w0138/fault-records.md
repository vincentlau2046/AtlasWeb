# 02 故障定位卡 · 两条最小故障记录（脱敏证据）

- 日期：2026-12-20 / 执行：atlasweb-main（测试实施，F4 派单）/ 平台：Ubuntu Desktop 本机
- 环境形 A（正确对照件）：@atlaswork/atlasweb 0.1.37 隔离安装 + @atlaswork/atlascode 0.1.156 隔离安装（宿主 PATH 前插隔离 bin，消除全局 atlas 0.1.146 错配）+ **inferfabric 真实网关模型 `inferfabric/fabric-lite`**（用户明示指定；端到端真回合 PONG 通，回执「实际模型 inferfabric/fabric-lite」）+ 隔离 HOME/ATLAS_CONFIG_DIR + 测试项目（非真实仓库）
- 环境形 B（错配复现参照，F4 预建）：同宿主但 PATH 落全局 atlas 0.1.146 + mock 模型端点

## 故障①「确认后仍不能发送」

| 字段 | 记录 |
|---|---|
| 入口 | Web 工作台 NewSessionPanel / 会话内 Composer：本轮权限选 Bypass → 出现「我确认本轮跳过工具审批」checkbox → 勾选 → 发送 |
| 期待 | 确认勾选后发送成功（Bypass 轮执行直过） |
| 实际（环境形 A + 好模型） | **不复现**：发送成功、无审批卡、命令直过执行（文件系统实证）、回执「实际生效 · Bypass」 |
| 实际（环境形 A + 模型不可用构造形） | **复现循环面（用户指定形 `inferfabric/fabric-nonexistent`）**：Bypass 确认勾选 → 发送被宿主前置校验拒绝（错误码 `atlasModelRequired`，引擎零调用）→ **确认勾被清 + 权限选择回退「审批」** + 发送钮瞬时 disabled 后可重试 + alert「模型尚未配置…」+「刷新模型」入口 + **草稿保留**——模型不可用期间每轮失败均重置权限选择，用户须重走 Bypass+确认流（循环感成立；0.1.37 下非永久阻断，F4 错配环境曾现持续 disabled 形） |
| 实际（环境形 B，F4 预复现） | alert「所选模型已不可用，请重新检测后选择…」+ 确认勾清 + **发送复 disabled**（用户描述的全阻断循环形）；引擎端点零调用 |
| 首个偏差层 | **R2（请求拒绝/会话未建）**：模型可用性判定在引擎 HTTP 调用之前形成（宿主 createSession 前置校验；错配形为引擎 400 invalidModel）——权限确认 UI 状态被模型类失败连带重置 |
| 定性 | 环境依赖形：模型不可用/版本错配时必现循环；0.1.37 呈现已改善（显式错误码 alert + 刷新入口 + 草稿保留 + 可重试），**残留缺陷候选 = 模型类失败不应清 Bypass 确认勾/回退权限选择**（权限状态与模型状态正交，清零制造重复确认与循环感） |
| 脱敏证据位 | `snap-02-modelfail-alert-details.yml`（构造形 alert + atlasModelRequired 错误详情展开）+ `snap-02-bypass-confirm-enabled.yml`（Bypass 确认勾选 + 发送解禁，失败前态对照）；错误码 atlasModelRequired（宿主安全码，明文可记） |
| 对应回归测试 | e2e 权限腿（本卡新增）：Bypass 确认后发送成功形（好模型）+ 模型失败时草稿保留且错误显式形；**残留缺陷回归腿 = 模型失败后 Bypass 选择与确认勾不被重置**（现 RED，候修） |

## 故障②「执行仍要求审批」

| 字段 | 记录 |
|---|---|
| 入口 | 同会话：权限选 Bypass + 勾确认 + 发送含 Bash 工具调用的任务 |
| 期待 | Bypass 轮工具执行直过（无审批卡） |
| 实际（环境形 A + 好模型） | **不复现**：无审批卡、直过执行、回执「实际生效 · Bypass」、任务交付「本轮 1 个文件」 |
| 实际（环境形 A，审批模式对照轮） | 审批卡正确前置（待批 1 项）、拒绝后待批清零 + 标记文件不存在（审批链正常） |
| 首个偏差层 | 未定位到产品缺陷——两形均正确 |
| 已排除 | ① Bypass 主路径直过（0.1.155 fail-closed 门不波及普通 Bash 轮）；② 审批链误伤（审批轮行为正确）；③ Auto 不可用为 workspace 未信任真投影（与 Mac 侧查询证据一致，非缺陷） |
| 待补证据（不影响本卡结论） | ① Auto 模式需测试工作区 trust 授权后方可测（本环境未做 trust，红线内未动）；② 强制检查（安全检查）在 Bypass 下仍审批属 0.1.153+ 设计形——用户如将此类感知为故障，需以测试策略构造强制检查腿辨义（候后续卡） |
| 定性 | 正确环境（0.1.37 + 0.1.156 + 好模型）下未复现；用户端故障形与模型不可用/版本错配环境面强相关（同故障①根因族），或属 Bypass 下强制检查设计形的感知差 |
| 脱敏证据位 | `snap-02-bypass-direct-pass-reverify.yml`（复验补采：Bypass 直过终态 + 「实际生效 · Bypass」回执 + marker 文件实证；02 原环境好配置复验形）+ `snap-02-bypass-confirm-enabled.yml` / `snap-02-bypass-sent-processing.yml`（原执行时点序列）；文件系统实证（marker-reverify.txt 存在性两核） |
| 对应回归测试 | e2e 权限腿：Bypass 轮无审批卡直过形 + 审批轮待批/拒绝形（两条守卫腿防回归） |

## 环境错配发现（独立记档，非用户故障本体）

F4 预建复现环境的宿主 PATH 解析到**全局 atlas 0.1.146**（非对照件 0.1.156）——宿主引擎/capabilities 全部走错配版本：capabilities 双 disabled（Bypass 也 disabled，与 Mac 侧「Bypass 可用」矛盾）+ createSession HTTP 400 invalidModel（0.1.146 不识 0.1.37 配置 schema）。**消错配（PATH 前插隔离 bin）后两形即现正常**。教训入档：宿主类复现环境必须显式钉引擎 PATH/--cli-path，不能依赖 shell PATH（全局同名 bin 污染）。
