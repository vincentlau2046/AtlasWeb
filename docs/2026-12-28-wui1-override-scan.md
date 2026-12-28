# W-UI1 收官勘察报告——token 消费规则同选择器全变体遮蔽扫描

- 成文：2026-12-28；勘察令：F4（波收官条件——覆盖块三形全扫，禁第三轮活体惊雷）
- 扫描器：平正则全规则提取（420 规则，token 消费规则 15→16 修复后）× 同元素三形
  判定（归一恒等 / 无引号变体 / 作用域前缀后位）× 同属性冲突检测（九属性面）
- 对象：packages/web-code/src/views/views.css（W-UI1 token 消费主域）

## Findings 与处置

1. **nav 激活 pill（新敛——修复随推）**：`.web-code-nav-row[data-selected]`
   thread-era 无引号后位块（1650 行）tint+inset 压 T3 首勘 670 引号块 muted
   pill（inset 条弃）——同特异性后位覆盖第三笔（thread-radius/无引号气泡/
   nav pill 同根因族）。处置：background → var(--atlas-color-muted,
   var(--tint)) + box-shadow none（T3 审定形归一）+1 腿 RED→GREEN。
2. **user 气泡 border:0（已裁形——非缺陷）**：thread-era flat 形（0.1.44 css
   裁定 refit——border 0/shadow none/padding 几何面，F4 采认）；填充已归一
   muted（@4bdcdb8）。本件 = 几何裁形与 token 填充正交， accepted。
3. **重复选择器清单（38 组）**：层叠渐进 restyle 面全览——逐组核非 token
   遮蔽（findings 1/2 外零 token 冲突）；dsh 存量域 raw hex 26 处 =
   review 独立对照既认（裁 B 界内零新增）。

## 结论

**扫描后树 = CLEAN**（唯一残 finding = 已裁 flat 几何形，非 token 遮蔽）。
修复随 0.1.51（@4bdcdb8 + 本件同车——波后残项两件）。
