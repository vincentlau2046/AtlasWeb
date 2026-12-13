/**
 * 引擎 sanitizePath 等价复刻——fixture 薄转发（W-USE-1 格 1 → W-START-1 T1 升位）。
 *
 * 算法本体已升位为产品副本 `packages/web-host/src/sanitizePath.ts`
 * （W-START-1 工单 §0.5：个人模式监督器合成 scope 目录须与引擎落盘
 * project 目录逐字对齐 → 产品侧需要同一编码函数；本 fixture 改为 re-export
 * 消双源，单一事实源归产品副本，golden parity 判别测试
 * `e2e/fixtures/sanitizePath.test.ts` 原封守恒）。
 *
 * **事实源钉（复刻须随引擎再核）**：AtlasCode `src/shared/path.ts:89-97`
 * + `src/shared/hash.ts` `djb2Hash`（MAX_SANITIZED_LENGTH = 200 @path.ts:76；
 * djb2 无条件形依据 = 引擎消费形 npm bin shebang node，判词必改 1）——
 * 全部随迁产品副本头注。五样本锚 = e2e lane 判定单
 * r-20261130-wuse1-red-sanitizepath §3 权威锚（实盘取证形双轨互证 5/5）。
 */

export { sanitizePathLikeEngine } from '../../packages/web-host/src/sanitizePath'
