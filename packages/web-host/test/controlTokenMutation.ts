// W-MAINT-2 T2：负腿错值构造单点化 + 全域性（total）契约。
//
// 既有缺陷（勘察讫，SDD ledger；域形 Atlas-reveiw Buffer 枚举勘正）：
// 32B → base64url = 43 字符，末字节低 4 bit 左移 2 进尾 sextet ⇒ 末位
// 合法域 = 16 项 'AEIMQUYcgkosw048'——旧形 `t.slice(0,-1)+'A'` 在 t 末位
// ='A' 时 ≡ t（no-op，真域概率 1/16；Buffer 全枚举 64/1024 实证），负腿
// 自呈正值，宿主 fail-closed 正确回 200 → 断言爆 = 既账 flake 本相。
//
// 修形：首位换成必异字符（'B'，原首位恰为 'B' 时换 'C'）——对实际非空
// token（mint 形 43 字符 base64url；≥1 字符即满足首位必异语义）恒 ≠ 原值
// ∧ 恒等长（宿主 timingSafeEqual 等长比较臂覆盖不变）。全域性契约由
// launchCliControl.test.ts property 腿钉死（末位真域 Buffer 生成全枚举 +
// 首位边界）。
export function wrongControlToken(t: string): string {
  return (t[0] === 'B' ? 'C' : 'B') + t.slice(1)
}
