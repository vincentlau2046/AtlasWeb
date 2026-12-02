# @atlasharness/atlasweb + @atlaswork/atlasweb 0.1.5 — SRI 留档（发布步回执）

- 发布日期：2026-12-01（registry 传播核验 2026-12-02 UTC）
- registry：https://registry.npmjs.org（tag latest，public access）
- 消费件：build/anchor-archive/atlasharness-atlasweb-0.1.5-64e1fbe4.tgz +
  atlaswork-atlasweb-0.1.5-d27fa4da.tgz（禁重建面；现盘件/检疫件未消费）
- 授权：段 L 亲署实证「已经规划中的版本全部授权。根据节奏自己发布就可以
  了。」（docs/2026-11-30-wuse1-usability-ticket.md §6）+ 本会话直接授权
  （consent 线：公开近不可逆面须亲署，2026-12-02）

## @atlasharness/atlasweb@0.1.5（主面）

- sha256（本地锚件 = registry 实拉，逐字恒等）：`64e1fbe46f849be36aa3ce4b1d9b5ecbb8980f775670a6297a793ac10ec13f1c`
- registry dist.shasum：`ef119f0073bb4bb08331c9fd176150efbf148d4a`
- registry dist.integrity：`sha512-j+TUq6gTk98g2XOxLwFMJ1jizWQvXQXhUtGvi0NftGIFKVwa2u46mtBaYgTy+hEGwVfwoLw5RpjDuIEFbd14UA==`（≡ 本地 openssl sha512 SRI）

## @atlaswork/atlasweb@0.1.5（镜像面）

- sha256（本地锚件 = registry 实拉，逐字恒等）：`d27fa4da1dc2d250e8a93d73439ef908246d20a60210c4a196987b2e7ca2756d`
- registry dist.shasum：`d51e27ff46acaa97cb35d06f59dec19df3dddf55`
- registry dist.integrity：`sha512-rBuZpPA1qvEzrSwhdYR3i6Z4Rd2aV2Xl+CqL2UnE1snd9SFtY5b6XjgSChndECByBO0zQbVONT3VWkmu38HUfQ==`（≡ 本地 openssl sha512 SRI）

## round-trip 对表（registry 实拉双包解包 diff）

- 双 org 树差 = **仅 package.json name 一行对**（2 diff 行），其余逐字恒等。
- npm view 双 org version 同值 0.1.5（传播后实拉）。
