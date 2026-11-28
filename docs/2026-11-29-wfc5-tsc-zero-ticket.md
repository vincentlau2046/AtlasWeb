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
| 码分布 | TS7026×778 / TS5097×396 / TS2307×235 / TS7016×167 / TS7006×123 / TS2580×100 / TS2339×68 / TS7053×52 / TS2322×32 / TS7031×22 / TS2503×14 / TS2571×10 / TS2345×10 / TS4112×8 / TS2867×7 / TS2741×6 / TS2352×5 / TS18048×5 / TS2683×4 / TS2678×4 / 其余 ~24 |
| 域分布 | packages/web-primitives 993 / web-code 272 / web-host 206 / apps/atlasweb 90 / web-renderer 65 / vendor/cordis 64 / vendor/loader 58 / web-modules 56 / web-layout 53 / web-shell 50 / web-brand 34 / 其余 ~39 |
| 类分（修形面定性） | **环境面 ≈1441（69%）**：TS5097×396 = `allowImportingTsExtensions` tsconfig 一行 + TS7026/TS7016/TS2580 ≈1045 = @types devDeps / ambient d.ts shim 面（tsc 输出自证：149 行建议 `npm i --save-dev @types/react` 等）∥ **src 注记面 ≈640**：implicit any 家族（TS7006/7053/7031 = 197）+ TS2339/2322/2345/2503/2571/2741/2867/2352/18048/2683/2678 等类型缺口注记 |
| 打包面定性 | type-only 修形（注记/接口/declare/d.ts/tsconfig types）→ bun build 产物预期**字节恒等**（TS 类型擦除）→ **零版号候**（viewport 根修 @9b28206 先例：重建核验字节恒等即直证）；@types devDeps 不入 bundle（external 面）；`files: ["dist"]`（W-FC-2 已核）→ 载体面零触；**bun.lock 变更 = 预注册 Δ 面**（devDeps 新增行，不触载体、不触发版号） |
| 红线 | **零运行时语义变更**：类型修复不得改运行时行为；TS2322/TS2345 类若暴露真实运行时缺陷 → **分账登记不折本波**（独立 bug 波），修形仅注记绕行面 |

## §1 格与范围

- **格 1（环境面）**：tsconfig 修形（`allowImportingTsExtensions` + types/paths
  按需）+ devDeps @types（版本钉）+ ambient d.ts shim（vendor/.js 无类型面
  ——vendor 源码零触）→ 预期销 ≈1441。
- **格 2（src 注记面）**：implicit any / 类型缺口注记修复（零运行时语义
  变更）→ 预期销 ≈640。
- **格 3（判据）**：版本钉 `bunx -p typescript@5.9.3 tsc --noEmit -p
  tsconfig.json` = **exit 0 / 0 errors**；修形后确定性重建 bundle 与修形前
  **逐字节恒等**（零版号直证形）；既有测试面零红（计测按届时基线）。
- **格 4（vendor 纪律）**：vendor/ 源码零触（上游一致性）——处置 =
  ambient d.ts shim（采，保 2080 全口径清零）；排除式（exclude，口径改
  1958）为弃形。
- **非目标（防扩格）**：运行时语义修复；AtlasCode 侧任何变更；重构/风格
  化；超出 2080 出账面的新类型强化；tsconfig strict 降门（清零 ≠ 降门）。

## §2 判据格（RED 先行）

1. **RED**：现值 2080（§0 三源在案；e2e 独立复跑确认即可）。
2. **GREEN**：版本钉 tsc exit 0 + 既有测试面零红 + 确定性重建 bundle
   sha 修形前后逐字节恒等。
3. **Δ 账预注册**：bun.lock 恰 @types 新增行；src/packages 触面 =
   注记形（逐 commit 可见）；bundle 零触。若任何 bundle 字节变 →
   波级升级裁定（0.1.5 候 + 重锚链），不静默。
4. **分账登记**：运行时语义缺陷件（若有）逐件登记出账，不折本波。

## §3 修形定形（落码归 Main）

- **候选 A（采）**：两段式单波——环境面先行（tsconfig/@types/shim）→
  中间计测（预期余 ≈640）→ src 注记面 → 终判；单 gate 单判据链。
- **候选 B（弃）**：全 src 逐条修——环境面一动即销 69%，逐条修 = 巨量
  冗余工；弃。
- **候选 C（弃）**：tsconfig 降门/排除换清零——与「类型硬化」目标背反；
  弃。

## §4 信号面

双门齐 → 双信号（Main 落码格 1+2 / e2e 判据 §2 四格）→ gate →
**零版号收口**（重建字节恒等直证；viewport @9b28206 先例形）或 0.1.5
升级裁定（bundle 触面时，授权非跳门）→ 收口。

## §5 审视记录（f4 逐点，2026-11-29）

- **自决 1（vendor 纪律）**：源码零触 + ambient d.ts shim（2080 全口径
  清零保形）；exclude 弃（口径改 1958 = 清零缩水面）。
- **自决 2（版本面）**：零版号候（字节恒等红线）；devDeps/bun.lock 变更
  不触发版号（不入 files 面），Δ 预注册。
- **自决 3（分账红线）**：运行时语义缺陷 → 独立登记，修形仅注记绕行；
  防「修类型顺手改行为」。
- **自决 4（规模分期）**：单波双段（环境面 → 中间计测 → 注记面）；Main
  规模受阻回票改道（催办显式信号），不静默扩段。
- **自决 5（gate 形）**：构建面 + 测试面（tsc exit 0 + 测试零红 + 重建
  字节恒等）；pw 面按届时基线。
- **自决 6（双门）**：照走双门（泛化纪律）。
- **报裁项：无**（六项全自决闭环；vendor shim 形双门有异议随折入）。

## §6 验收件

RED 确认 + GREEN 判定单（e2e）+ 重建字节恒等核（f4 锚实勘形）+ 排程单
§5 W-FC-5 翻转 + 挂账 ③ 销项注记 + 分账登记件（若有）。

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
