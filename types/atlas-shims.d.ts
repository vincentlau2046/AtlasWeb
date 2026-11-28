// AtlasWeb ambient module shims (W-FC-5 格 1) — declaration-only, zero runtime surface.
// Covers dependency modules that ship no type declarations. Each entry is a
// shorthand ambient module (implicit any) — the minimal type-level bridge.
// js-yaml: vendored include references it, but it is absent from bun.lock —
// the runtime-resolution concern is registered as a separate ledger item.
declare module 'tsdown';
declare module 'js-yaml';
declare module 'picomatch';
declare module '@babel/code-frame';
declare module 'use-sync-external-store/shim/with-selector';
