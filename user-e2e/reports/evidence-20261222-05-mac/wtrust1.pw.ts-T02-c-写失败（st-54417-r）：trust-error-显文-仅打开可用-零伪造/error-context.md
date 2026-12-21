# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: wtrust1.pw.ts >> T02-c 写失败（storage_error）：trust_error 显文 + 仅打开可用 + 零伪造
- Location: e2e/wtrust1.pw.ts:223:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: locator('[data-trust-grant]')
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 15000ms
  - waiting for locator('[data-trust-grant]')

```

```yaml
- text: AtlasWeb Code
- button "设置"
- textbox "搜索会话":
  - /placeholder: 搜索会话…
- text: 暂无会话记录 工作区
- button "decoy"
- dialog "打开目录确认":
  - banner:
    - strong: 打开目录
    - button "关闭": ×
  - group:
    - strong: /private/var/folders/ld/6qfk2xv55q51lshw8l1lvkc00000gn/T/wtrust1-D9n270/candidate
    - text: 信任允许 AtlasCode 在此目录及子目录按其策略执行；默认不授予，可随时在此撤销（仅影响本目录直接授权）。 此授权作用于当前实例的 AtlasCode 配置根；其他实例需在其内另行授权。
    - alert: 当前 AtlasCode（0.1.156）不支持目录信任管理，可仅打开。
    - button "仅打开"
    - button "取消"
  - status
- text: 今天想完成什么任务？ 首轮模型
- combobox "首轮模型":
  - option "跟随 AtlasCode 默认 · inferfabric/MockModel-1" [selected]
  - option "inferfabric/MockModel-1"
- button "附加文件": ＋
- textbox "首条消息":
  - /placeholder: 描述任务，或粘贴代码和日志…
- status: Shift + Enter 换行
- text: 会话权限
- combobox "本轮权限":
  - option "审批" [selected]
  - option "自动（工作区未在 AtlasCode 信任）" [disabled]
  - option "Bypass"
- button "发送"
- group:
  - strong: 文件与交付
  - text: 查看
```

# Test source

```ts
  132 |   const submit = page.locator('[data-new-session-submit]')
  133 |   await expect(submit).toBeEnabled({ timeout: 30_000 })
  134 |   await submit.click()
  135 |   await expect(page.getByText('PONG', { exact: true }).first()).toBeVisible({ timeout: 60_000 })
  136 | }
  137 | 
  138 | test('T01-a 切换→取消：零跳转零记最近零写信任', async ({ page }) => {
  139 |   test.setTimeout(120_000)
  140 |   const env = await personalTrustEnv()
  141 |   try {
  142 |     const bootOrigin = await openTrustDialog(page, env)
  143 |     void bootOrigin
  144 |     await expect(page.locator('[data-trust-grant]')).toBeVisible({ timeout: 15_000 })
  145 |     await page.locator('[data-trust-cancel]').click()
  146 |     await expect(page.locator('[data-trust-dialog]')).toBeHidden()
  147 |     expect(new URL(page.url()).pathname).toBe('/')
  148 |     expect(existsSync(env.trustFile), '取消 = 零信任写入（boot cfg .atlas.json 不存在）').toBe(false)
  149 |     const rows = JSON.parse(readFileSync(join(env.home, '.atlasweb', 'workspaces.json'), 'utf8')) as unknown[]
  150 |     expect(rows).toEqual([{ path: env.decoy }, { path: env.canonical }])
  151 |   } finally {
  152 |     env.handle.close()
  153 |     rmSync(env.home, { recursive: true, force: true })
  154 |   }
  155 | })
  156 | 
  157 | test('T01-b 仅打开：切换实例会话可用（mock PONG）+ 信任零写入', async ({ page }) => {
  158 |   test.setTimeout(180_000)
  159 |   const env = await personalTrustEnv()
  160 |   try {
  161 |     const bootOrigin = await openTrustDialog(page, env)
  162 |     await page.locator('[data-trust-open-only]').click()
  163 |     await expectOpened(page, bootOrigin)
  164 |     await sendPong(page)
  165 |     expect(existsSync(env.trustFile), '仅打开 = 零信任写入').toBe(false)
  166 |     expect(existsSync(env.nestedTrustFile), '切换实例 = 零信任写入').toBe(false)
  167 |   } finally {
  168 |     env.handle.close()
  169 |     rmSync(env.home, { recursive: true, force: true })
  170 |   }
  171 | })
  172 | 
  173 | test('T02-a 信任并打开：真实落盘 granted + revision bump + 切换实例会话可用', async ({ page }) => {
  174 |   test.setTimeout(180_000)
  175 |   const env = await personalTrustEnv()
  176 |   try {
  177 |     const bootOrigin = await openTrustDialog(page, env)
  178 |     await page.locator('[data-trust-grant]').click()
  179 |     // 导航竞速：notice 与 assign 同帧（run3 实勘）——落盘证据在文件断言，导航
  180 |     // 本体 = expectOpened；notice 显文断言归 T02-b（拦导航后页面保持）。
  181 |     await expectOpened(page, bootOrigin)
  182 |     const trust = readTrust(env.trustFile)
  183 |     expect(trust, '信任配置根落盘（boot 实例 cfg）').toBeTruthy()
  184 |     expect(trust!.projects?.[env.canonical]?.hasTrustDialogAccepted, '直接授权 = true（键 = 绝对路径归并键）').toBe(true)
  185 |     expect(trust!.trustRevision, 'trustRevision bump ≥1').toBeGreaterThanOrEqual(1)
  186 |     await sendPong(page)
  187 |   } finally {
  188 |     env.handle.close()
  189 |     rmSync(env.home, { recursive: true, force: true })
  190 |   }
  191 | })
  192 | 
  193 | test('T02-b 撤销：仅直接授权移除（父级继承 effective 保持）+ revision 再 bump + 最近不变', async ({ page }) => {
  194 |   test.setTimeout(180_000)
  195 |   // child 直接授权 + 父级继承**预置**（真实 CLI 同款配置面种子 + 随拷传播）：
  196 |   // 对话框 = direct+inherited 并存形；撤销仅移除直接授权，父级继承 effective
  197 |   // 保持（预注册 T02 族语义）。信任状态机全程锚 boot 实例（revoke 非消费零
  198 |   // 导航）。run5 实勘：registry.list 剔除当前工作区自身 → candidate 行在其
  199 |   // 自己实例的菜单不存在（同实例 UI 无 re-open 行）→ grant-then-revoke 同腿
  200 |   // 链不可驱，改预置授权面。
  201 |   const env = await personalTrustEnv({ parentTrusted: true, childDirectTrusted: true })
  202 |   try {
  203 |     const parentKey = realpathSync(join(env.home, 'parent'))
  204 |     await openTrustDialog(page, env)
  205 |     await expect(page.locator('[data-trust-source]')).toHaveText('直接授权 + 父级继承并存', { timeout: 15_000 })
  206 |     await expect(page.locator('[data-trust-revoke]')).toBeVisible()
  207 |     await page.locator('[data-trust-revoke]').click()
  208 |     // revoke 非消费零导航——notice 与继承面均可断言。
  209 |     await expect(page.locator('[data-trust-notice]')).toHaveText('已撤销此目录的直接授权。', { timeout: 30_000 })
  210 |     await expect(page.locator('[data-trust-source]')).toHaveText(`继承自 ${parentKey} 的信任`, { timeout: 15_000 })
  211 |     const trust = readTrust(env.trustFile)
  212 |     expect(trust!.projects?.[env.canonical]?.hasTrustDialogAccepted, '撤销 = 置 false 非删键（A-T14）').toBe(false)
  213 |     expect(trust!.projects?.[parentKey]?.hasTrustDialogAccepted, '父级授权零串（仅目标直接记录变更）').toBe(true)
  214 |     expect(trust!.trustRevision, '撤销 revision 再 bump（种子 3 → ≥4）').toBeGreaterThanOrEqual(4)
  215 |     const rows = JSON.parse(readFileSync(join(env.home, '.atlasweb', 'workspaces.json'), 'utf8')) as unknown[]
  216 |     expect(rows.some(row => (row as { path: string }).path === env.canonical), '撤销不动最近记录').toBe(true)
  217 |   } finally {
  218 |     env.handle.close()
  219 |     rmSync(env.home, { recursive: true, force: true })
  220 |   }
  221 | })
  222 | 
  223 | test('T02-c 写失败（storage_error）：trust_error 显文 + 仅打开可用 + 零伪造', async ({ page }) => {
  224 |   test.setTimeout(180_000)
  225 |   // F4 裁定（2026-12-21）T02-c 替代腿：配置根只读 → 真实 CLI 写失败
  226 |   // storage_error rc0 → 宿主 trust_error 显文 + 仅打开可用 + 零伪造。
  227 |   // conflict 升浮 e2e 不设腿（竞态窗不可确定 = 禁 flaky；语义 = 宿主 bun
  228 |   // 确定性测试 + A 卡 A-T09 CLI 侧双层覆盖）。
  229 |   const env = await personalTrustEnv()
  230 |   try {
  231 |     const bootOrigin = await openTrustDialog(page, env)
> 232 |     await expect(page.locator('[data-trust-grant]')).toBeVisible({ timeout: 15_000 })
      |                                                      ^ Error: expect(locator).toBeVisible() failed
  233 |     chmodSync(dirname(env.trustFile), 0o555)
  234 |     try {
  235 |       await page.locator('[data-trust-grant]').click()
  236 |       await expect(page.locator('[data-trust-notice]')).toHaveText('信任写入失败，可改选仅打开。', { timeout: 30_000 })
  237 |       expect(existsSync(env.trustFile), '写失败零伪造（.atlas.json 不存在）').toBe(false)
  238 |       await expect(page.locator('[data-trust-dialog]')).toBeVisible()
  239 |     } finally {
  240 |       chmodSync(dirname(env.trustFile), 0o755)
  241 |     }
  242 |     // 仅打开可用：写失败 ref 不消费（run() consumed:false），同一引用改选打开。
  243 |     await page.locator('[data-trust-open-only]').click()
  244 |     await expectOpened(page, bootOrigin)
  245 |     await sendPong(page)
  246 |   } finally {
  247 |     env.handle.close()
  248 |     rmSync(env.home, { recursive: true, force: true })
  249 |   }
  250 | })
  251 | 
  252 | test('T03-a 父级继承：inherited_from 显文 + 打开零新增写入', async ({ page }) => {
  253 |   test.setTimeout(180_000)
  254 |   const env = await personalTrustEnv({ parentTrusted: true })
  255 |   try {
  256 |     const bootOrigin = await openTrustDialog(page, env)
  257 |     await expect(page.locator('[data-trust-source]')).toContainText(`继承自 ${realpathSync(join(env.home, 'parent'))}`, { timeout: 15_000 })
  258 |     await expect(page.locator('[data-trust-grant]')).toBeVisible()
  259 |     await page.locator('[data-trust-open-only]').click()
  260 |     await expectOpened(page, bootOrigin)
  261 |     await sendPong(page)
  262 |     const trust = readTrust(env.trustFile)
  263 |     expect(trust!.trustRevision, '仅打开（继承有效）零 revision 变更').toBe(3)
  264 |     expect(Object.keys(trust!.projects ?? {}), '子目录零新增信任键').toEqual([realpathSync(join(env.home, 'parent'))])
  265 |   } finally {
  266 |     env.handle.close()
  267 |     rmSync(env.home, { recursive: true, force: true })
  268 |   }
  269 | })
  270 | 
  271 | test('DEG-a 旧引擎（0.1.156）：降级显文 + 仅打开可用 + 零伪造写入', async ({ page }) => {
  272 |   test.setTimeout(180_000)
  273 |   const oldTgz = process.env.ATLASCODE_156_TGZ
  274 |   test.skip(!oldTgz || !oldTgz.startsWith('/') || !existsSync(oldTgz), 'ATLASCODE_156_TGZ 缺席（旧引擎锚件不在场——腿侧按需条件 skip，w0138 引擎钉同例）')
  275 |   // 旧引擎解包 + 隔离 bin（PATH 前插——personalMode argv 面严格，--cli-path 不
  276 |   // 可走 argv；envPath 首段位 = 生产缺省 'atlas' 解析面同构）。stage 存活全腿。
  277 |   const stage = mkdtempSafe('wtrust1-deg-')
  278 |   const scope = join(stage, 'code156')
  279 |   mkdirSync(scope, { recursive: true })
  280 |   const tar = spawnSync('tar', ['-xzf', oldTgz!, '-C', scope, '--strip-components=1'], { stdio: 'ignore' })
  281 |   expect(tar.status, '旧引擎 tgz 解包成功').toBe(0)
  282 |   const binDir = join(stage, 'bin')
  283 |   mkdirSync(binDir, { recursive: true })
  284 |   writeFileSync(join(binDir, 'atlas'), `#!/bin/sh\nexec node ${JSON.stringify(join(scope, 'dist', 'cli.js'))} "$@"\n`, { mode: 0o755 })
  285 |   const env = await personalTrustEnv({ envPath: binDir })
  286 |   try {
  287 |     await page.goto(env.handle.redeemUrl)
  288 |     const trigger = page.locator('[data-workspace-option="main"]')
  289 |     await expect(trigger).toBeVisible({ timeout: 30_000 })
  290 |     const bootOrigin = new URL(page.url()).origin
  291 |     await trigger.click()
  292 |     const menu = page.locator('dialog.project-menu[open]')
  293 |     await expect(menu).toBeVisible()
  294 |     await menu.locator('.project-row button').filter({ hasText: 'candidate' }).first().click()
  295 |     await expect(page.locator('[data-trust-unavailable]')).toBeVisible({ timeout: 15_000 })
  296 |     await expect(page.locator('[data-trust-unavailable]')).toContainText('0.1.156')
  297 |     await expect(page.locator('[data-trust-grant]')).toHaveCount(0)
  298 |     await page.locator('[data-trust-open-only]').click()
  299 |     await expectOpened(page, bootOrigin)
  300 |     await sendPong(page)
  301 |     expect(existsSync(env.trustFile), '旧引擎 = 零伪造信任写入（boot cfg）').toBe(false)
  302 |     expect(existsSync(env.nestedTrustFile), '旧引擎 = 零伪造信任写入（切换实例 cfg）').toBe(false)
  303 |   } finally {
  304 |     env.handle.close()
  305 |     rmSync(env.home, { recursive: true, force: true })
  306 |     rmSync(stage, { recursive: true, force: true })
  307 |   }
  308 | })
  309 | 
  310 | /**
  311 |  * 腿账与裁定（本波 real-form 重录）：
  312 |  *
  313 |  * - 预注册修正案 7 腿终形（F4 裁定 2026-12-21 收口）：T01-a/b、T02-a/b、
  314 |  *   T02-c（替代腿）、T03-a、DEG-a = **7 腿 canon 123@17**。原 T02-c（conflict
  315 |  *   升浮）不设 e2e 腿——竞态窗不可确定 = 禁 flaky（F4 裁）；冲突/升浮语义 =
  316 |  *   宿主 bun 确定性测试 + A 卡 A-T09 CLI 侧双层覆盖。替代腿 = 配置根只读
  317 |  *  （chmod 555）→ 真实 CLI `{"v":1,"error":"storage_error"}` rc0 → 宿主
  318 |  *   trust_error 显文「信任写入失败，可改选仅打开。」+ 仅打开可用 + 零伪造。
  319 |  *   当前行保留（F4 UX 裁）：registry.list 含当前行 isCurrent + UI「当前」徽标
  320 |  *  （openTrustDialog 域内断言）。
  321 |  * - trust 配置根 live 实证（run2）：`<ATLAS_CONFIG_DIR>/.atlas.json`，键 = 项目
  322 |  *   绝对路径字符串，grant receipt = {v:1,workspace_id,revision,result:'granted',
  323 |  *   operation_id}，继承 = inherited:true + inherited_from（父绝对路径）；personal
  324 |  *   模式 ATLAS_CONFIG_DIR = <data>/roots/<key(ws)>/cfg（per-workdir 配置根）→
  325 |  *   预置/既有信任态传播 = copyPersonalConfig 随拷 .atlas.json（本波产品修）。
  326 |  * - run2 产品修两件（RED→GREEN 在案）：①confirmTrustOpen 归一 IPC 裸 URL 字符串
  327 |  *   → {url}（对话框导航契约——裸串穿传 = 零导航静默，T02-a「信任已写入。」
  328 |  *   实证落盘但页面不跳）；②createTrustCli.status 不可用面挂版本探针（DEG 显文
  329 |  *   = 实际版本非「未知版本」）。
  330 |  * - 首跑勘误：①行点击裸 .first() 命中模态遮罩后的触发按钮（boot 工作区 = 注册
  331 |  *   表首项同名）→ dialog.project-menu[open] 域内 + decoy 首项；②personalMode
  332 |  *   argv 面严格（任一额外 flag 落回 launchCli parseArgs → --no-open unknown）→
```