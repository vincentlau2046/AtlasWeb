// W-MAINT-2 T2：负腿错值构造单点化 + 全域性（total）契约。
//
// 既有缺陷（勘察讫，SDD ledger）：32B → base64url = 43 字符，末位仅编码
// 4 bit（值域 0-15 = 'A'-'P'）——旧形 `t.slice(0,-1)+'A'` 在 t 末位='A'
// 时 ≡ t（no-op），负腿自呈正值，宿主 fail-closed 正确回 200 → 断言爆 =
// 既账 flake 本相（P ≈ 1/16）。
//
// 修形：首位换成必异字符（'B'，原首位恰为 'B' 时换 'C'）——对任意输入
// 恒 ≠ 原值 ∧ 恒等长（宿主 timingSafeEqual 等长比较臂覆盖不变）。
// 全域性契约由 launchCliControl.test.ts property 腿钉死（末位 A-P 全域 +
// 首位边界）。
export function wrongControlToken(t: string): string {
  return (t[0] === 'B' ? 'C' : 'B') + t.slice(1)
}
