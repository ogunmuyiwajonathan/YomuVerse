/**
 * Geometry for the shared item context menu, kept apart from the component so it can be tested
 * without a DOM (and so the component file stays fast-refresh clean).
 */

export function itemMenuSize(count: number): { width: number; height: number } {
  return { width: 232, height: count * 36 + 8 }
}

export function clampMenuPoint(
  point: { readonly x: number; readonly y: number },
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number }
): { left: number; top: number } {
  return {
    left: Math.max(8, Math.min(point.x, viewport.width - size.width - 8)),
    top: Math.max(8, Math.min(point.y, viewport.height - size.height - 8))
  }
}
