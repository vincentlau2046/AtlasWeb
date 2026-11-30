// W-USE-1 格 3（②b 未授权恢复屏，工单 §1-V1）：throw 面人读恢复屏——
// 说明 + launch token 输入（提交 = /auth/redeem 重试，调用方组装 fetch）+
// 获取新链接指引（重启实例/向运营方索取 = token 面唯一正解路径显文——
// token 系不透明随机串纯内存 Set 成员判据（auth.ts:65/:74），进程生命
// 周期绑定，重启必作废，复活形不存在）。401 JSON API 面零变（机器消费
// 面不动）；静态面 auth 前服务零变（本屏经静态面 boot 路径可达）。词汇
// 族连续：role=alert + AtlasWeb 措辞（A1 'expired link explains recovery'
// 腿与 NavigationColumnView 会话 401 指引同族）；零自动授权显文。
import { useState, type FormEvent } from 'react'

export interface LaunchRecoveryScreenProps {
  /** boot 失败 detail（error message 原文；说明面）。 */
  detail: string
  /** 兑换重试（调用方组装 /auth/redeem fetch）；true = 成功（调用方续 boot）。 */
  redeem(token: string): Promise<boolean>
}

/** 未授权恢复屏（格 3 三件套：说明 / token 输入重兑换 / 新链接指引）。 */
export function LaunchRecoveryScreen({ detail, redeem }: LaunchRecoveryScreenProps) {
  const [token, setToken] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const trimmed = token.trim()
  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (submitting || trimmed === '') return
    setSubmitting(true)
    setInvalid(false)
    let ok = false
    try {
      ok = await redeem(trimmed)
    } catch {
      ok = false
    }
    setSubmitting(false)
    if (!ok) setInvalid(true)
  }
  return (
    <div
      role="alert"
      data-recovery-notice=""
      style={{
        maxWidth: 560,
        margin: '15vh auto 0',
        padding: '0 16px',
        fontFamily: 'system-ui, sans-serif',
        lineHeight: 1.5,
      }}
    >
      <h1>AtlasWeb session required</h1>
      <p>
        AtlasWeb could not open this link ({detail}). The open link is single-use
        and may have expired, or the session cookie is gone.
      </p>
      {invalid && (
        <p data-recovery-invalid="">
          That launch token was not accepted (invalid or already redeemed).
        </p>
      )}
      <form onSubmit={submit}>
        <input
          type="text"
          aria-label="Launch token"
          data-recovery-token-input=""
          value={token}
          onChange={event => {
            setToken(event.target.value)
            setInvalid(false)
          }}
          placeholder="Paste a launch token"
          autoComplete="off"
          style={{ width: '100%', boxSizing: 'border-box', padding: 8, fontSize: 14 }}
        />
        <button
          type="submit"
          data-recovery-redeem=""
          disabled={submitting || trimmed === ''}
          style={{ marginTop: 8, padding: '6px 16px', fontSize: 14 }}
        >
          Redeem
        </button>
      </form>
      <p>
        No automatic authorization is attempted. Get a fresh open link: re-run
        the atlasweb command (atlasweb --scope &lt;id&gt;=&lt;dir&gt;) to restart
        the instance — its ready line prints a fresh single-use launch token —
        or ask your operator. A consumed or expired token cannot be revived.
      </p>
    </div>
  )
}
