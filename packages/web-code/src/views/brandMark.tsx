// W-UI-1 T4（工单 §2.5 品牌识别）：昇腾光锥徽标——品牌系统 spec @f10ce14
// 「Branded House+昇腾光锥」元素首个 UI 落地面（此前零 SVG 资产，web-brand
// 仅 brand.ts 标题面）。落 web-code 包内（零跨包依赖纪律，ThemeSettingsLike
// 同法）；渐变经 CSS var 注入 stop-color（--accent-strong→--accent-secondary，
// 色源 views.css §2 单定义点）。装饰面 aria-hidden（语义由文字承载，§2 a11y：
// 纯装饰不放读屏）。

/** 光锥徽标：束流锥形（软填充）+ 双缘线 + 底部核心点；消费面控制尺寸/动效。 */
import { useId } from 'react'

export function LightConeMark(props: { className?: string }) {
  const gradient = useId()
  return (
    <svg
      className={props.className}
      data-brand-mark=''
      viewBox='0 0 48 48'
      width='48'
      height='48'
      aria-hidden='true'
      focusable='false'
    >
      <defs>
        <linearGradient id={gradient} x1='24' y1='42' x2='24' y2='6' gradientUnits='userSpaceOnUse'>
          <stop offset='0' stopColor='var(--accent-strong, #3b5ce0)' />
          <stop offset='1' stopColor='var(--accent-secondary, #5b4bc4)' />
        </linearGradient>
      </defs>
      <path d='M24 41 L11 9 Q24 4 37 9 Z' fill={`url(#${gradient})`} opacity='0.18' />
      <path
        d='M24 41 L15 12 M24 41 L33 12'
        stroke={`url(#${gradient})`}
        strokeWidth='2'
        strokeLinecap='round'
        fill='none'
        opacity='0.85'
      />
      <circle cx='24' cy='41' r='3.2' fill={`url(#${gradient})`} />
    </svg>
  )
}
