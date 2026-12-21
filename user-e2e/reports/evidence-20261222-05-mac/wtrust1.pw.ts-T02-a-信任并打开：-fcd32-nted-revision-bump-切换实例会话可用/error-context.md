# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: wtrust1.pw.ts >> T02-a 信任并打开：真实落盘 granted + revision bump + 切换实例会话可用
- Location: e2e/wtrust1.pw.ts:173:1

# Error details

```
Test timeout of 180000ms exceeded.
```

```
Error: locator.click: Test timeout of 180000ms exceeded.
Call log:
  - waiting for locator('[data-trust-grant]')

```

# Test source

```ts
  78  |     mkdirSync(join(home, '.atlas'), { recursive: true })
  79  |     const projects: Record<string, { hasTrustDialogAccepted: boolean }> = {}
  80  |     if (opts.parentTrusted) projects[realpathSync(parent)] = { hasTrustDialogAccepted: true }
  81  |     if (opts.childDirectTrusted) projects[canonical] = { hasTrustDialogAccepted: true }
  82  |     writeFileSync(join(home, '.atlas', '.atlas.json'), JSON.stringify({ projects, trustRevision: 3 }))
  83  |   }
  84  |   const handle = await launchInstalledBinPersonal(installed, { home, ...(opts.envPath !== undefined ? { envPath: opts.envPath } : {}) })
  85  |   const dataDir = join(home, '.atlasweb')
  86  |   return {
  87  |     home, candidate, canonical, decoy, handle,
  88  |     trustFile: join(personalPaths(dataDir, decoy).cfgDir, '.atlas.json'),
  89  |     nestedTrustFile: join(personalPaths(dataDir, canonical).cfgDir, '.atlas.json'),
  90  |   }
  91  | }
  92  | 
  93  | /** 统一入口：redeem → 工作台 → 菜单 → 最近行（域内点击）→ 三选对话框。
  94  |  *  返回 boot origin（打开导航 = 跨端口到切换实例——expectOpened 需此判离）。 */
  95  | async function openTrustDialog(page: Page, env: TrustEnv): Promise<string> {
  96  |   await page.goto(env.handle.redeemUrl)
  97  |   const trigger = page.locator('[data-workspace-option="main"]')
  98  |   await expect(trigger).toBeVisible({ timeout: 30_000 })
  99  |   const bootOrigin = new URL(page.url()).origin
  100 |   await trigger.click()
  101 |   const menu = page.locator('dialog.project-menu[open]')
  102 |   await expect(menu).toBeVisible()
  103 |   // 当前行保留徽标（F4 UX 裁 2026-12-21）：当前工作区行标「当前」+ 信任管理
  104 |   // 入口可达（最近列表 = re-open/撤销同面）。
  105 |   await expect(menu.locator('.project-row').filter({ hasText: 'decoy' }).locator('.project-current-badge')).toHaveText('当前 ', { timeout: 15_000 })
  106 |   await menu.locator('.project-row button').filter({ hasText: basename(env.canonical) }).first().click()
  107 |   await expect(page.locator('[data-trust-dialog]')).toBeVisible()
  108 |   return bootOrigin
  109 | }
  110 | 
  111 | /** 再入对话框（boot 页保持时）：菜单 → 最近行 → 对话框。 */
  112 | async function reopenTrustDialog(page: Page, env: TrustEnv): Promise<void> {
  113 |   await page.locator('[data-workspace-option="main"]').click()
  114 |   const menu = page.locator('dialog.project-menu[open]')
  115 |   await expect(menu).toBeVisible()
  116 |   await menu.locator('.project-row button').filter({ hasText: basename(env.canonical) }).first().click()
  117 |   await expect(page.locator('[data-trust-dialog]')).toBeVisible()
  118 | }
  119 | 
  120 | /** 打开断言：导航**离开 boot origin**（跨端口切换实例）→ 新实例工作台就绪。
  121 |  *  两页新建表单同选择器——origin 判离在前，防 boot 页假阳性（run3 实勘：
  122 |  *  assign → 8942 兑换 → 新工作台数秒窗，boot 页同名表单先可见）。 */
  123 | async function expectOpened(page: Page, bootOrigin: string): Promise<void> {
  124 |   await expect.poll(() => new URL(page.url()).origin, { timeout: 30_000 }).not.toBe(bootOrigin)
  125 |   await expect(page.locator('[data-new-session-input]')).toBeVisible({ timeout: 30_000 })
  126 | }
  127 | 
  128 | /** 首条消息 = PONG 探针：新建会话（同步全回合）→ 会话页回执显文。 */
  129 | async function sendPong(page: Page): Promise<void> {
  130 |   const input = page.locator('[data-new-session-input]')
  131 |   await input.fill(PONG_PROMPT)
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
> 178 |     await page.locator('[data-trust-grant]').click()
      |                                              ^ Error: locator.click: Test timeout of 180000ms exceeded.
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
  232 |     await expect(page.locator('[data-trust-grant]')).toBeVisible({ timeout: 15_000 })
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
```