# W-FC-5 工单——③ AtlasWeb 全仓 tsc 清零（2080 件，版本钉判据形，零版号候）

> 出处：排程单（AtlasCode `docs/2026-11-28-debt-pool-schedule.md`）§1
> W-FC-5 = 挂账池 ③（**域勘正第二例**：2072 出处 = AtlasWeb viewport 根修
> 工单 §6-4 :109-110 预验 @020f3cb；排程原划「AtlasCode 全仓」系转写勘误
> ——AtlasCode 本仓 `bun run typecheck` = 0 errors @7e27e188 直证）。落码
> 归 Main（AtlasWeb 域）；双门 = Atlasweb-F4 审视 + Atlas-reveiw 审计。

## §0 活码重核（2026-11-29 @ AtlasWeb `3391e6b` clean）

| 面点 | 实勘 |
|---|---|
| 现值 | `bunx -p typescript@5.9.3 tsc --noEmit -p tsconfig.json` = **2080 errors**（本日 f4 波前 + 判词侧 + 审计三源独立复跑同值；出账 = 2072@020f3cb + 8 drift） |
| 版本钉纪律 | 裸 `bunx tsc` 拉 TS 7.0.2 → TS5102 失败（viewport 工单 :110 教训）——判据形一律钉 `-p typescript@5.9.3` |
| 码分布 | TS7026×778 / TS5097×396 / TS2307×235 / TS7016×167 / TS7006×123 / TS2580×100 / TS2339×68 / TS7053×52 / TS2322×32 / TS7031×22 / TS2503×14 / TS2571×10 / TS2345×10 / TS4112×8 / TS2867×7 / TS2741×6 / TS2352×5 / TS18048×5 / TS2683×4 / TS2678×4 / 其余 **34 件 18 码**（全表 38 码；出稿版 ~24 系概览低估——审计注记 + 判词侧 §8-1-7 两门独立同值勘正） |
| 域分布 | packages/web-primitives 993 / web-code 272 / web-host 206 / apps/atlasweb 90 / web-renderer 65 / vendor/cordis 64 / vendor/loader 58 / web-modules 56 / web-layout 53 / web-shell 50 / web-brand 34 / 其余 **≈139**（web-theme 28 / vendor include 27 / cosmokit 17 / web-connection 16 / hmr 16 / web-slots 10 / web-store 8 / logger-console 6 / timer 5 / web-mode 2 / schemastery 2 / tests 2——判词侧 §8-1-7 勘正） |
| 类分（修形面定性，审计分解口径 2026-11-29 勘正） | **环境面 ≈1676（80.6%，含 vendor 模块类 111）**：TS5097×396 = `allowImportingTsExtensions` tsconfig 一行 + TS7026/TS7016/TS2580 ≈1045 = @types devDeps / ambient d.ts shim 面（tsc 输出自证：149 行建议 `npm i --save-dev @types/react` 等）+ **TS2307×235 勘正入环境面**（bun:test×71 / node:* ≈160 / tsdown×3 / js-yaml×1——出稿版误归 src 面，审计必改 2，判词侧 §8-1 锚 3 同判）；vendor 模块类 111 = TS5097×77/TS2307×19/TS2580×13/TS7016×2（分布于上述各码内，@types/config 可及）∥ **vendor in-file ≈84**（隐式 any 族 ≈74〔TS7053×50/TS7006×8/TS2683×4/TS7024×2/TS7023×2 等〕+ 非隐式 any ≈10〔TS2339×3/TS2552×2 等〕——判词侧 §8-1-5 直证，shim 结构不可达；处置 = 格 4 @ts-nocheck 18 文件）∥ **src 注记面（自有）≈320**：implicit any + TS2339/2322/2345/2503/2571/2741/2867/2352/18048/2683/2678 等类型缺口注记 |
| 打包面定性（审计建议 2 直证勘正） | type-only 修形（注记/接口/declare/d.ts/tsconfig types/@ts-nocheck pragma）→ vite build 产物预期**字节恒等**（TS 类型擦除 + pragma 注释不出 bundle——f4 判别实证 2026-11-29：钉 5.9.3 下 .ts 带 pragma exit 0 / 去 pragma TS7006 exit 2）→ **零版号候**（viewport 根修 @9b28206 先例：重建核验字节恒等即直证）；发布面直证：AtlasWeb **全仓 private**（root/packages/apps private:true）+ 发布 manifest 由 `scripts/build-npm-package.ts` 生成（源 workspace manifest 保持 private、不触 bun.lock）→ **root devDeps 不入发布制品**（@types 零载体触）；出稿版 `files: ["dist"]` 引用系 AtlasCode 形误引（勘正）；Δ 账五面预注册（§2-3） |
| 红线 | **零运行时语义变更**：类型修复不得改运行时行为；TS2322/TS2345 类若暴露真实运行时缺陷 → **分账登记不折本波**（独立 bug 波），修形仅注记绕行面 |

## §1 格与范围

- **格 1（环境面）**：tsconfig 修形（`allowImportingTsExtensions` + `lib` 补
  es2024〔vendor TS2550×3 = Promise.withResolvers，判词侧精化注记〕+
  types/paths 按需）+ devDeps @types **指名钉**（审计建议 1：@types/react@^18
  + @types/react-dom@^18 = react ^18.2.0 同主版〔latest 19 系 JSX namespace
  drift 险面不采〕+ @types/node@22〔engines node>=20〕+ @types/bun 对齐本机
  `bun --version`；bun.lock Δ 逐行预注册对表，现值基线 = @types 传递 30 行）
  + ambient d.ts shim（vendor/.js 无类型面）→ 预期销 ≈1676（含 TS2307×235
  环境面勘正；vendor 模块类 111 随之销）。
- **格 2（src 注记面，自有 ≈320）**：implicit any / 类型缺口注记修复，
  **类型位置白名单**（审计建议 3：仅 注记/`as`/`declare`/`interface`/`type`/
  `satisfies`——零运行时语义变更的结构化表述）→ 预期销 ≈320；TS2322×32/
  TS2345×10 = 真实运行时缺陷疑面 → 逐件分账登记不折本波（§0 红线同形）。
- **格 3（判据）**：版本钉 `bunx -p typescript@5.9.3 tsc --noEmit -p
  tsconfig.json` = **exit 0 / 0 errors**；修形后确定性重建 bundle 与修形前
  **逐字节恒等**（零版号直证形）；既有测试面零红（计测按届时基线）。
- **格 4（vendor 纪律，双门合流裁定 2026-11-29）**：vendor/ 处置 =
  **@ts-nocheck 逐文件 pragma（审计候选① 采，双门合流）**——判词侧折前
  实勘：in-file 84 件落于 **18 个 vendor .ts 文件**（32 带 diagnostics 文件
  的子集），触面 = 18 行文件顶 pragma 注释（零语义；pragma 不出 bundle，
  gate 字节恒等直证兜底 + f4 判别实证在案）；其余 14 带 diagnostics vendor
  文件仅模块类（格 1 @types/config 可销，保持全检）。**「vendor 源码零触」
  条款随修形显文**：触面 = 18 行 pragma 注释（零语义），vendor 上游同步
  纪律随件登记（re-sync 时 pragma re-apply，机械面）。弃形：V1（判词侧
  初荐 vendor-scoped tsconfig override）——单 program 无 per-directory
  compilerOptions 机制，需拆 vendor 子项目 = 判据形改复合 + 「非 exclude」
  机械不成立，且 noImplicitAny:false 覆盖全 vendor 39 文件（降门面宽于
  18 文件 pragma）；V2（84 件逐件注记）——上游码触面最大；V3（exclude，
  口径 1958）——清零缩水。
- **非目标（防扩格）**：运行时语义修复；AtlasCode 侧任何变更；重构/风格
  化；超出 2080 出账面的新类型强化；tsconfig strict 降门（清零 ≠ 降门；
  **vendor 处置例外显文 = 格 4 @ts-nocheck 18 文件 pragma**——自有代码
  strict 恒等红线不变）。

## §2 判据格（RED 先行）

1. **RED**：现值 2080（§0 三源在案；e2e 独立复跑确认即可）。
2. **GREEN（复合归账判据，审计回票随件——替代单点预期计数）**：版本钉
   tsc **全仓 exit 0** ∧ 环境码集合 {5097, 7026, 7016, 2580, 2307} 全归零
   （例外逐件显文登记）∧ 余项 ⊆ 自有 src 注记面码集合 ∧ vendor 域零出账
   + 既有测试面零红 + 确定性重建 bundle sha 修形前后逐字节恒等（**终判
   守卫**：值语义变必改 bundle 字节）。**@types 新出账面显文**（审计注记
   ③）：@types 落位后 JSX/intrinsic 新检查面可能出新错 → 中间计测差额
   登记，非计划失败。
3. **Δ 账预注册（五面）**：bun.lock 恰 @types 新增行（现值基线 = 传递
   30 行，Δ 逐行对表）+ root package.json devDeps 新增行 + tsconfig.json
   修形行 + 新增 *.d.ts shim 文件集（如有）+ vendor 18 文件顶 @ts-nocheck
   pragma 注释行（零语义）；src/packages 自有码触面 = 注记形白名单（逐
   commit 可见）；bundle 零触（发布面直证：root devDeps 不入制品）。若
   任何 bundle 字节变 → 波级升级裁定（0.1.5 候 + 重锚链），不静默。
4. **分账登记**：运行时语义缺陷件（TS2322/TS2345 类，若有）+ **js-yaml
   缺件疑面**（审计建议 3：vendor/include 引用而锁面无条目——运行面
   疑点）逐件登记出账，不折本波。

## §3 修形定形（落码归 Main）

- **候选 A（采）**：两段式单波——环境面先行（tsconfig/@types/shim + 格 4
  18 文件 pragma）→ 中间计测（预期余 ≈320 自有 src 注记面 + @types 新出
  账差额）→ src 注记面 → 终判；单 gate 单判据链。
- **候选 B（弃）**：全 src 逐条修——环境面一动即销 69%，逐条修 = 巨量
  冗余工；弃。
- **候选 C（弃）**：tsconfig 降门/排除换清零——与「类型硬化」目标背反；
  弃。

## §4 信号面

双门齐 → 双信号（Main 落码格 1+2 / e2e 判据 §2 四格）→ gate →
**零版号收口**（重建字节恒等直证；viewport @9b28206 先例形）或 0.1.5
升级裁定（bundle 触面时，授权非跳门）→ 收口。

## §5 审视记录（f4 逐点，2026-11-29）

- **自决 1（vendor 纪律，折入版定谳）**：**@ts-nocheck 18 文件 pragma**
  （出稿版 shim 形 + f4 初裁 V1 形均经双门折前对表勘正——判词侧补充实勘
  18 文件 + V1 机制勘误，两门合流；判定详见格 4 + §7）；exclude 弃（口径
  改 1958 = 清零缩水面）。
- **自决 2（版本面）**：零版号候（字节恒等红线）；devDeps/bun.lock 变更
  不触发版号（不入 files 面），Δ 预注册。
- **自决 3（分账红线）**：运行时语义缺陷 → 独立登记，修形仅注记绕行；
  防「修类型顺手改行为」。
- **自决 4（规模分期）**：单波双段（环境面 → 中间计测 → 注记面）；Main
  规模受阻回票改道（催办显式信号），不静默扩段。
- **自决 5（gate 形）**：构建面 + 测试面（tsc exit 0 + 测试零红 + 重建
  字节恒等）；pw 面按届时基线。
- **自决 6（双门）**：照走双门（泛化纪律）。
- **报裁项：无**（六项全自决闭环；vendor 三难双门折前合流 @ts-nocheck
  定谳——判据口径面，非授权面）。

## §6 验收件

RED 确认 + GREEN 判定单（e2e）+ 重建字节恒等核（f4 锚实勘形）+ 排程单
§5 W-FC-5 翻转 + 挂账 ③ 销项注记 + 分账登记件（若有）。

## §7 审计采记 + 双门合流裁定（2026-11-29 折入）

- **审计总判（Atlas-reveiw @67f2f32）**：方向 PASS + 必改 2 + 建议 3 +
  注记 3。
- **必改 2（类分勘正，已折 §0/§1/§3）**：TS2307×235 误归 src 面 →
  **环境面**（bun:test×71 / node:* ≈160 / tsdown×3 / js-yaml×1）；全口径
  分解 = 环境面 ≈1676（含 vendor 模块类 111）+ vendor in-file ≈84 + 自有
  src 注记面 ≈320 = 2080；**复合归账 GREEN 判据**随件提出（§2-2 折，替代
  单点预期计数）。
- **必改 1（vendor 三难）→ 双门合流裁定**：审计修形建议 = ①
  @ts-nocheck 逐文件；判词侧补充对表（本日，补前票 754b604d）折前实勘
  **改采 ① 与审计合流**——新事实：in-file 84 件落于 18 个 vendor .ts
  文件（触面 = 18 行 pragma 注释，零语义/零 bundle 字节）+ V1 机制勘误
  （单 program 无 per-directory compilerOptions，需拆 vendor 子项目 =
  判据形改复合，「非 exclude」机械不成立，降门面 39 文件宽于 18 文件）。
  f4 复核采合流案：**@ts-nocheck 采，V1/V2/V3 弃**（格 4 定谳）；pragma
  在钉版 TS 5.9.3 对 .ts 实效 f4 判别实证在案（带 pragma exit 0 / 去
  pragma TS7006 exit 2）。收敛对表三处：净 in-file 84 恒等（判词侧标签
  118 = 84 + 模块类 34）；TS2307×235 环境面两门同判；分布勘正两门同值
  （≈139 / 34 件 18 码）。
- **建议 1（@types 指名钉，已折格 1）**：react@^18 / react-dom@^18（同
  主版，latest 19 JSX ns 漂移不采）+ node@22 + bun 对齐本机版本；
  bun.lock 基线 = @types 传递 30 行，Δ 逐行预注册。
- **建议 2（发布面直证勘正，已折 §0/§2-3）**：全仓 private +
  build-npm-package.ts 生成形 → root devDeps 不入制品；`files:["dist"]`
  系 AtlasCode 形误引勘正；Δ 账五面。
- **建议 3（红线结构化，已折格 2/§2-4）**：类型位置白名单 +
  TS2322/TS2345 真缺陷分账 + js-yaml 缺件疑面登记 + bundle 字节恒等 =
  终判守卫。
- **注记 ①（已折 §0）**：域分布其余 ≈139 / 码分布其余 34 件 18 码
  （判词侧 §8-1-7 同值互证）。
- **注记 ②（已折 §0）**：码分布全表 38 码（§0 列 20 码 + 其余 18 码）。
- **注记 ③（已折 §2-2）**：@types 新出账面（JSX/intrinsic 新检查面新错）
  中间计测差额显文。
- 处置留痕毕 → 审计点核候 + 判词侧折入保真点核候（判词侧 §8-2-1 初荐
  V1 由其补充对表自行修正，§8 原文留档不改）；双门齐才双信号。

## §8 判词侧审视（Atlasweb-F4，2026-11-29 @出稿版 67f2f32）

**审视方向 PASS + 必改 2 + 精化注记 3**（判词侧独立 recon 与 §0 三源同值互证；格 4 vendor 机制裁定 = 必改 1，见 §8-2-1——方向仍 PASS，修形后双门齐）。

### §8-1 独立实勘（判词侧 recon 直证，2026-11-29）

| # | 锚 | 实勘 | 判 |
|---|---|---|---|
| 1 | 现值 2080 | 判词侧独立复跑（钉 5.9.3，AtlasWeb `3391e6bd` clean）= **2080 errors**；码分布 head 12 与 §0 逐字合（TS7026×778/TS5097×396/TS2307×235/TS7016×167/TS7006×123/TS2580×100/TS2339×68/TS7053×52/TS2322×32/TS7031×22/TS2503×14/TS2571×10） | ✓ |
| 2 | 环境面类分 | TS5097 样本 = `.ts` 扩展导入（vendor/cordis :2-3 直证）→ `allowImportingTsExtensions`（base 已 `noEmit` ✓ 可启）；TS7016 样本 = `'react'` 缺声明（Button.tsx :5）+ TS7026 = `JSX.IntrinsicElements` 缺（:32）→ **@types/react 一击 ≈945**；TS2580/TS2307 样本 = `Buffer`/`node:*`/`bun:test` → @types/node + @types/bun——类分 ≈1441 成立（396+778+167+100 = 1441 算术合） | ✓ |
| 3 | TS2307×235 全环境面 | 样本三方：bun:test（packages/*/test 大头）/ node:*（apps test + vite.config + packages/web-host src）/ 其余——@types/node + @types/bun + shim 可达 | ✓ |
| 4 | build 形 | apps/atlasweb `build = vite build`（outDir dist）——类型擦除 → type-only 字节恒等判据形成立；@types devDeps 不入 vite bundle | ✓ |
| 5 | vendor 域 | **195 件分解直证：TS5097×77（config 可修）+ in-file 诊断 118**（TS7053×50 / TS2307×19〔node:*→@types/node 可消〕/ TS2580×13 / TS7006×8 / TS2503×5〔NodeJS ns→@types/node〕/ TS2683×4〔'this' implicit any〕/ TS2550×3〔Promise.withResolvers→lib es2024〕/ TS2339×3 / TS7016×2 / TS7024×2 / TS7023×2 / TS2552×2 / 其余 6；全 195 件 = .ts 文件）——**in-file 隐式 any 族 ≈74 件 shim 不可达**（§8-2-1） | ⚠ 必改 1 |
| 6 | bun.lock / react 版本 | bun.lock 在案（Δ 预注册面成立）；react ^18.2.0（web-primitives + apps 两处）→ @types/react@18 钉形 | ✓ |
| 7 | 概览计数 | 域分布「其余 ~39」实为 **~139**（web-theme 28 + vendor/include 27 + cosmokit 17 + web-connection 16 + hmr 16 + web-slots 10 + web-store 8 + logger-console 6 + timer 5 + web-mode 2 + schemastery 2 + tests 2）；码分布「其余 ~24」实为 **~34**（尾码 ≤10 件码合计 93 − 已列 49 = 34）——概览面非判据（判据 = 2080 总值 + 码分布全表），非阻勘正 | ⚠ 必改 2 |

### §8-2 裁定

1. **必改 1（格 4 vendor 机制修形）**：「ambient d.ts shim → 2080 全口径清零」机制不可达——shim 只及「缺声明」类（TS7016/2307 对外部模块），**修不了 vendor .ts 文件内部诊断**（include vendor + strict:true 下 tsc 直检 vendor 源文件：TS7053×50 隐式索引 / TS2683×4 'this' / TS7006/7031/7024/7022/7015/18048 等隐式 any 族 ≈74 件，样本 vendor/cordis/src/context.ts:66-67 直证）。修形候选三选一（Main 折入裁）：
   - **候选 V1（判词侧采荐）**：vendor-scoped tsconfig override（vendor 子项目 extends base + `noImplicitAny:false` 等 scoped 下调）——vendor 仍入检查口径（非 exclude、非缩水），仅隐式 any 族 scoped 豁免；**非目标「strict 降门」条款随修形显文**：AtlasWeb 自有代码（apps/packages/tests）strict 恒等，vendor 域 scoped 豁免显文登记（诚实显文 > exclude 假全口径）；判据仍 = 全仓 tsc exit 0。
   - **候选 V2**：vendor 74 件注记修复入格 2（破「源码零触」纪律——上游一致性面让位，需明示裁定）。
   - **候选 V3**：exclude vendor（口径 1958）——维持弃形（§5 自决 1 同判）。
   - 残余核：V1 下 vendor 非 implicit-any 残余（TS2339×3 等）候格 1 环境面连带消后中间计测定谳。
2. **必改 2（概览计数勘正）**：§0 域/码「其余」值勘正（~139 / ~34）——概览面非阻，随折入改。
3. **成立面维持**：零版号定性（vite 擦除 + 字节恒等判据 + viewport @9b28206 先例形）/ bun.lock Δ 预注册 / 分账红线（TS2322/TS2345 真缺陷分账）/ 两段式单波 + 中间计测 / 规模受阻回票 / 双门——全成立。**中间计测预期修订**：格 1 后 residual ≈640 中 vendor 118 件按必改 1 修形处置，自有代码注记面 ≈522。
4. **@types 版本钉显文（精化注记）**：@types/react@18（react ^18.2.0 同主版）+ @types/node + @types/bun 版本钉值随格 1 落形，bun.lock Δ 账逐行预注册对表。

### §8-3 判定

**方向 PASS——双门候**：Main 折入必改 1（候选 V1/V2 裁定）+ 必改 2 + 精化注记 → 判词侧折入保真点核 → 与 Atlas-reveiw 审计双门齐 → §4 信号链候发。vendor 裁定若改道 V2/V3 需回票重审视（判据口径面）。
