import { resolveMode } from '@atlasweb/web-mode'
// T6-A Task 9: AtlasWeb shell boot 装配。顺序（cordis 依赖序）：
// ① web-renderer client plugin（建 SlotRegistry + install renderer + 提供
//    uiRenderer.mount）；② theme runtime（brand durable transport = Task 8
//    ThemeSettingsStore，浏览器 storage 适配）；③ brand face；④ layout
//    plugin（inject ['slots','theme','brand']，AppFrame 入 root 槽）；⑤
//    web-code apply（连接 + 四视图注册 + 根 sessions 供给）；⑥ mount。
// 连接配置：baseUrl = 同源；launch token 走 URL ?token= 自动 redeem
// （web-host launchCli ready JSON 的 token 面），redeem 后剥除查询参数。
import { Context } from '@deepseek-ai/cordis'
import { apply as applyUiRenderer } from '@atlasweb/web-renderer/client'
// 挂载默认面（G-A，2026-11-20 实机定谳）：html/body/#root height 链 + margin 0
// + 字体/颜色/背景 + button font-inherit——dsh 桌面壳由 boot.ts 携带，AtlasWeb
// web 装配链（renderer→theme→brand→layout→code）此前零引用 → 8px 边距 +
// height 链塌 + UA 字体 = 裸文档形。
import '@atlasweb/web-shell/base.css'
import { provideThemeRuntime, installThemeStyles } from '@atlasweb/web-theme/client'
import { createThemeSettingsStore, provideBrand } from '@atlasweb/web-brand'
import { apply as applyLayout } from '@atlasweb/web-layout'
import { apply as applyCode, createHttpExecutionTransport, LaunchRecoveryScreen } from '@atlasweb/web-code'
import { createRoot } from 'react-dom/client'
import type { WebCodeConfig } from '@atlasweb/web-code'
import { connect } from '@atlasweb/web-connection'
import type { ThemeSettingsStorage } from '@atlasweb/web-brand'

/** Browser storage adapter (durable theme settings transport backend). */
const browserStorage: ThemeSettingsStorage = {
  getItem: key => (typeof localStorage === 'undefined' ? null : localStorage.getItem(key)),
  setItem: (key, value) => { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value) },
}

/** Consume the launch token from the URL and strip it from the address bar. */
function takeLaunchToken(): string | undefined {
  if (typeof window === 'undefined') return undefined
  const url = new URL(window.location.href)
  const token = url.searchParams.get('token') ?? undefined
  if (token !== undefined) {
    url.searchParams.delete('token')
    window.history.replaceState(null, '', url.toString())
  }
  return token
}

declare const __ATLASWEB_VERSION__: string

async function boot(): Promise<() => void> {
  const mode = resolveMode()
  const ctx = new Context()

  await ctx.plugin({ apply: applyUiRenderer, inject: [] })
  const themeStore = createThemeSettingsStore({ storage: browserStorage })
  provideThemeRuntime(ctx, themeStore)
  installThemeStyles(ctx)
  provideBrand(ctx)
  await ctx.plugin({ apply: applyLayout, inject: ['slots', 'theme', 'brand'] })

  const container = document.getElementById('root')
  if (container === null) throw new Error('missing #root mount element')

  // 连接凭据双面：URL 有 token → redeem；无 token（F5 reload / 重入，token
  // 兑换后已剥）→ ambient cookie 面（credential ''，同源 fetch 随发 cookie；
  // 首访无 cookie → 401 报错面呈现，fail-closed 不 crash）。
  const launchToken = takeLaunchToken()
  // A3：URL ?session=<id> = 当前选择提示（读取不等于授权）；随会话切换
  // 由 web-code 回写。阅读锚 = sessionStorage（同标签页刷新恢复）。
  const params = new URL(window.location.href).searchParams
  const sideKey = params.get('side')
  const side = !!sideKey && /^[a-f0-9-]{36}$/.test(sideKey) && window.parent !== window ? sideKey : undefined
  if (side) document.documentElement.dataset.atlasSideConversation = ''
  const initialSessionId = params.get('session') ?? undefined
  const initialMessageId = params.get('message') ?? undefined
  // B1/B3 执行通道挂载（B 附表 §2「probe 后挂载写控件」——probe 本体在 web-code
  // ExecutionController.attach 内）：组合根 workspace 意图 = 打开链接
  // ?workspace=<id> hint（深链回退）OR discovery 列表选中项（增量①——列表
  // 选择面在 web-code，选中项优先于 hint）。缺省（无 hint 且列表空）= 纯只读，
  // 执行面零渲染（合同 §10）。授权不在客户端裁决：服务端逐命令对表
  // workspaceAuth（E1），未授权 id 全命令 403。
  const executionWorkspace = params.get('workspace')
  const hasExecutionHint = executionWorkspace !== null && executionWorkspace.length > 0
  try {
    // 预建连接（增量①）：组合根自己 connect 一次 → credential 预解析传
    // applyCode（launch token 单次性—— redeem 已在预建连接消费，二次
    // redeem 必炸；E2E Node Bearer lane 无 ambient cookie 兜底）。
    const connection = await connect({
      baseUrl: window.location.origin,
      ...(launchToken !== undefined ? { launchToken } : { credential: '' }),
    })
    // B3 增量① discovery 预取：GET /execution/workspaces（已授权集，launch
    // 期冻结）。执行面未启用（404）/网络错误 → 空列表 fail-closed（不阻塞
    // 首屏，不猜测授权）。无 ambient 凭据的失败同走空列表——hint 深链仍在。
    let projectId: string | undefined
    let workspaces: Array<{ workspaceId: string }> = []
    try {
      const discovery = await connection.listWorkspaces()
      workspaces = discovery.workspaces
      projectId = discovery.projectId
    } catch { /* fail-closed：空列表 = 零列表选择面 */ }
    const execution = hasExecutionHint || workspaces.length > 0
      ? {
          transport: createHttpExecutionTransport({ baseUrl: window.location.origin }),
          binding: () => (hasExecutionHint ? { workspaceId: executionWorkspace as string } : null),
          fetchPlanArm: (workspaceId: string, sessionId: string, planArmId: string) => connection.fetchPlanArm(workspaceId, sessionId, planArmId),
          ...(projectId ? {projectId} : {}),
          ...(workspaces.length > 0 ? { workspaces } : {}),
        }
      : undefined
    await ctx.plugin({
      apply: applyCode as (ctx: Context, config: WebCodeConfig) => Promise<void>,
      inject: ['slots'],
    }, {
      connection: {
        baseUrl: window.location.origin,
        // credential 预共享（预建连接已解析）；不再传 launchToken（单次性）。
        credential: connection.credential ?? '',
      },
      ...(initialSessionId !== undefined ? { initialSessionId, initialMessageId } : {}),
      // W1/243 意图预选豁免信号：mount URL 带 token = redeem 深链（一次性 token
      // 消费 = 授权本体）→ web-code 侧 session 意图立即消费（不暂存）。token 已
      // 在此剥取（takeLaunchToken），web-code 侧 launchToken 恒空——信号须显式
      // 传递。
      ...(launchToken !== undefined ? { initialSessionImmediate: true } : {}),
      anchorStorage: typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      // B3 设置注入（F9）：产品唯一受支持设置族 = 主题；store 结构面满足
      // web-code ThemeSettingsLike（fail-closed 校验在 web-brand host）。
      // W-FC-5 缺陷（包裹形 vs 直出形断裂，main.tsx:110 as-unknown-as cast
      // 掩盖）已 @W-UI-1 T1 契约对齐修复：ThemeSettingsLike.getSnapshot 改
      // 包裹形 ≅ store 真线形——结构满足由 tsc 执法，cast 摘除。
      modeId: mode.id,
      side,
      settings: { themeHost: themeStore, version: typeof __ATLASWEB_VERSION__ === 'string' ? __ATLASWEB_VERSION__ : undefined, mode: { current: { id: mode.id, label: 'Code' } } },
      ...(execution !== undefined ? { execution } : {}),
    })
  } catch (error) {
    // W-USE-1 格 3（②b 未授权恢复屏）：兑换失败（打开链接无效/已过期且无
    // ambient cookie）→ 交互恢复屏（说明 + launch token 输入 /auth/redeem
    // 重试 + 新链接指引），不崩空、不自动授权。A1 词汇族连续（role=alert/
    // AtlasWeb——'expired link explains recovery' 腿兼容）。
    renderLaunchRecovery(container, error)
    return () => {}
  }

  return ctx.uiRenderer.mount(container)
}

/** 格 3 未授权恢复屏：token 重兑换成功 → reload 续 boot（cookie 面；URL 残
 * token 已被 takeLaunchToken 预剥，无死 token 再炸循环）。 */
function renderLaunchRecovery(container: HTMLElement, error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error)
  container.replaceChildren()
  createRoot(container).render(
    <LaunchRecoveryScreen
      detail={detail}
      redeem={async token => {
        let res: Response
        try {
          res = await fetch(`/auth/redeem?token=${encodeURIComponent(token)}`)
        } catch {
          return false
        }
        if (!res.ok) return false
        // 成功：会话 cookie 已种 → reload 续 boot（cookie 面；URL 残 token
        // 已被 takeLaunchToken 预剥，无死 token 再炸循环）。
        window.location.reload()
        return true
      }}
    />,
  )
}

const dispose = await boot()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => { dispose() })
}
