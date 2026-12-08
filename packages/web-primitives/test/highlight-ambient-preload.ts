// W-MAINT-2 T1 判别腿夹具（test-only；非 *.test.* 命名，不入套件发现）。
//
// ambient-preload 形判别：在任一测试文件求值前把共享 highlight 单例装载到
// 'typescript'，复现「别处先行装载 ⇒ highlight.test.ts:33 未装载断言假绿」
// 的耦合类本身。确定性由构造保证（顶层 await：preload 求值完成才放行测试
// 文件），与 runner 调用形/文件序正交（bun test 参序仅在 ./ 前缀/绝对路径
// 调用形下受控，bare/目录限定形走 readdir 发现序——Atlas-reveiw 判别矩阵，
// 判定单记「runner 调用形敏感面」）。
//
// 用法（判别 invocation，非 gate canon；flag 必须在 test 子命令之后——
// 前置形 `bun --preload X test file` 不接线，preload 静默不生效）：
//   bun test --preload ./packages/web-primitives/test/highlight-ambient-preload.ts \
//       packages/web-primitives/test/highlight.test.ts
// 加固前：:33 toBeUndefined 确定性 RED（6 pass/1 fail）；加固后（每腿
// ?hl-<leg> 自有实例）：全绿（7/0）——同命令对拍，RED→GREEN 同仪器。
import { ensureHighlighterLoaded } from '../src/markdown/highlight.ts'

await ensureHighlighterLoaded('typescript')
