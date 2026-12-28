// AtlasWork 家族 A 标，与 AtlasFabric console Shell 和站点图标共用轮廓。
export function AtlasWorkMark(props: { className?: string }) {
  return (
    <svg className={props.className} data-brand-mark="AtlasWork" viewBox="0 0 32 32"
      width="32" height="32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="7" fill="var(--atlas-color-primary, #2563eb)" />
      <path d="M9 23 16 9l7 14h-4l-3-6.5L13 23z" fill="white" />
    </svg>
  )
}
