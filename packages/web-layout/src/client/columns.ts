// Adapted from dsh@dsh-v0.2.2-rc.2 packages/client/ui-layout/src/client/columns.ts (MIT).
// MIT license; original dsh header below.
/**
 * Normal column geometry: the right column shrinks, then loses its track,
 * before the center drops below its minimum. On compact frames the sidebar
 * temporarily gives up width while keeping the stored preference.
 */

/** Resolved widths for one frame. */
export interface Columns { sidebar: number; center: number; rightbar: number }

/** Center width protected while the normal right column is open. */
export const CENTER_MIN = 400
/** Sidebar drag clamp floor. */
export const SIDEBAR_MIN = 264
/** Sidebar drag clamp ceiling. */
export const SIDEBAR_MAX = 420
/** Sidebar width before any user drag. */
export const SIDEBAR_DEFAULT = 300 // W-UI1 §2：Codex 对齐 ~300px（用户拖拽 264-420 不变）
/** Closed-sidebar rail: a 24px icon column between 16px horizontal paddings. */
export const SIDEBAR_COLLAPSED = 56
/** Preserve space for the conversation before adding any details panel. */
export const SIDEBAR_CENTER_MIN = 480
/** A 240px sidebar and a 480px conversation fit side by side from here. */
export const SIDEBAR_DRAWER_BREAKPOINT = SIDEBAR_CENTER_MIN + 240
/** Right column drag clamp floor. */
export const RIGHTBAR_MIN = 300
/** Maximum normal right panel width as a fraction of the frame. */
export const RIGHTBAR_MAX_RATIO = 0.7
/** First-open right panel preference as a fraction of the frame. */
export const RIGHTBAR_DEFAULT_RATIO = 0.45

/**
 * Clamp a panel width into its contract range.
 * @param px - requested width.
 * @param min - range lower bound.
 * @param max - range upper bound.
 * @returns the clamped width.
 */
export function clampWidth(px: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(px)))
}

/**
 * Solve the three column widths for one viewport frame.
 * @param viewport - available frame width in px.
 * @param sidebar - sidebar width preference in px (0 = closed).
 * @param rightbar - requested right panel width in px (0 = no track).
 * @param collapsedWidth - track width of the closed sidebar; the default keeps
 *   the icon rail, 0 hides the column entirely (macOS desktop).
 * @param centeredSidebar - place an expanded sidebar's edge at the frame midpoint.
 * @returns actual widths after shrinking or removing the right track; only
 *   without that track may the center fall below its minimum, down to zero.
 */
export function computeColumns(
  viewport: number, sidebar: number, rightbar: number, collapsedWidth = SIDEBAR_COLLAPSED, centeredSidebar = false,
): Columns {
  const preferredSidebar = clampWidth(sidebar, SIDEBAR_MIN, SIDEBAR_MAX)
  const sidebarLimit = viewport >= SIDEBAR_DRAWER_BREAKPOINT ? viewport - SIDEBAR_CENTER_MIN : SIDEBAR_MAX
  const s = sidebar === 0 ? collapsedWidth : centeredSidebar ? viewport / 2 : Math.min(preferredSidebar, sidebarLimit)
  const available = viewport - s - CENTER_MIN
  const r = rightbar === 0 || available < RIGHTBAR_MIN
    ? 0
    : Math.min(available, clampWidth(rightbar, RIGHTBAR_MIN, viewport * RIGHTBAR_MAX_RATIO))
  return { sidebar: s, center: Math.max(0, viewport - s - r), rightbar: r }
}
