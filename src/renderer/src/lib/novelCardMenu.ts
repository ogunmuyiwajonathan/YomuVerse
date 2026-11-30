/**
 * Geometry and keyboard movement for the novel card's right-click menu.
 *
 * It lives apart from `NovelCardMenu.tsx` for two reasons: the arithmetic is worth testing
 * without a window, and the component file should export components only (fast refresh).
 */

/** Menu box width, fixed so the clamping maths has one number to work with. */
export const NOVEL_MENU_WIDTH = 232
/** Two rows plus the divider between them. */
export const NOVEL_MENU_HEIGHT = 96

/**
 * Where the menu's top-left corner lands: the click point, clamped so the box can never hang off
 * the right or bottom edge of the window. Pure, so the arithmetic is testable without a window.
 */
export function menuAnchor(
  point: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number }
): { readonly left: number; readonly top: number } {
  return {
    left: Math.max(8, Math.min(point.x, viewport.width - size.width - 8)),
    top: Math.max(8, Math.min(point.y, viewport.height - size.height - 8))
  }
}

/**
 * Where focus goes for an ArrowUp/ArrowDown/Home/End key. Kept pure so it can be unit tested
 * without a DOM; `null` means "not a key this menu handles".
 */
export function menuFocusIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowDown') return (current + 1) % count
  if (key === 'ArrowUp') return (current - 1 + count) % count
  return null
}
