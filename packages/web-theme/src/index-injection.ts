// Adapted from dsh@dsh-v0.2.2-rc.2 (T6-A Task 4): dsh-host-webserver `IndexInjection`
// 局部化副本（webserver 边剥离，R5）。形状逐字自 dsh@tag；消费面 = shell boot
// （Task 7）与 vite 入口（Task 9）。W-FC-5：初版误收窄为 2-kind 形——与
// web-modules verbatim 副本（6-kind）及 apply-injections 解释器（全 6-kind，
// 逐字移植自 dsh）对表勘正扩回原形（type-position，零运行时变更）。

/** Document region a rendered row lands in: after the opening head or body tag. */
export type IndexInjectionPlacement = 'head' | 'body'

/** One injection row rendered into the served index document. */
export type IndexInjection =
  /** Assign a JSON-serializable value to a `globalThis` property, ahead of later script rows. */
  | { kind: 'global'; name: string; value: unknown }
  /** Inline classic script. `text` must not contain `</script`, which would close the element early. */
  | { kind: 'script'; placement: IndexInjectionPlacement; text: string }
  /** External classic script, executed in table order. */
  | { kind: 'script-src'; placement: IndexInjectionPlacement; src: string }
  /** Advisory preload for an external classic script; static workers may ignore it. */
  | { kind: 'script-preload'; src: string }
  /** A `<style>` element in the head. `text` must not contain `</style`, which would close the element early. */
  | { kind: 'style'; text: string }
  /** Raw markup fragment. */
  | { kind: 'html'; placement: IndexInjectionPlacement; html: string }
