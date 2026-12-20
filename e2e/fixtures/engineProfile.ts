/**
 * 最小剖面 engine settings（W-USE-1 V3 gate 环境红收口，F4 2026-12-02 委托单）。
 *
 * 判别实证（2026-12-02 双腿探针，--verbose stream-json 形，沙箱 ATLAS_CONFIG_DIR）：
 * - 引擎 pin 0.1.131（repo node_modules/.bin）× 真 ~/.atlas settings（mcpServers
 *   stdio 面 msprof-mcp）→ 回合完成（result 行已产出）但进程不退（exit=124
 *   timeout 杀）→ host creator close 不 fire → POST /execution/sessions 悬挂
 *   → pw 引擎真跑腿全环境红（:174/:243/:289/:379/:460/:506/:614 同形）。
 * - 同引擎 × 去 mcpServers → exit=0 绿。
 * F4 2026-12-01 终判同形（腿注记 :564-567）：环境剖面×引擎代差，非制品
 * 缺陷；最小剖面/新引擎收口环境绿。
 * pin 演进注记（2026-12-04）：上列判别实证为 0.1.131 时点记录；现 pin
 * 0.1.143 热修波（增量 = approval-channel stdin 门控 + 收尸），mcpServers
 * 悬挂剖面不在修形面——最小剖面纪律不变。
 *
 * 消费形 = env 门控（launchInstalledBinExecution：ATLASWEB_E2E_MINIMAL_PROFILE=1
 * 时 settings.json 经本函数落 cfgDir）。模型角色/提供商/env/凭据面逐字不动
 * ——引擎回合语义不变，仅去 MCP 附件面（seeded 会话与判据腿零 MCP 消费）。
 * 时点注记（2026-12-21，T0-pw mock 种子裁定）：上列「真 ~/.atlas settings」
 * 为 2026-12-02 判别时点记录；现行 canon 种子 = mock 合成形（零真实
 * ~/.atlas 读取），本函数现消费对象 = mock 形 settings（mcpServers 本就
 * 缺席，门控保留 = 幂等安全网）。
 */
export function minimalProfileSettings(raw: string): string {
  const parsed = JSON.parse(raw) as Record<string, unknown>
  parsed.mcpServers = {}
  return JSON.stringify(parsed)
}
