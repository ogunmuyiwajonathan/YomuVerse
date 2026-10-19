/**
 * Auto-scroll frame math (FR-RDR-12, FR-RDR-18).
 *
 * The reader animates with `requestAnimationFrame` and a timestamp, never `setInterval`: the
 * same px/s must move the same distance on a 60 Hz panel and a 144 Hz one. These helpers are
 * pure so that claim is testable without a browser.
 *
 * Sub-pixel distances are deliberately **preserved**. Chromium's `scrollTop` / `scrollLeft`
 * accept fractions, and rounding every frame is exactly what turns a 30 px/s crawl into a
 * visible 0-1-0-1 stutter (FR-RDR-12: "sub-pixel accumulation to avoid stutter at low speeds").
 */

/**
 * A frame longer than this is treated as a stall, not as motion. Without the clamp, a tab that
 * was throttled for 10 s would jump 4,000 px at 400 px/s; with it the page moves at most one
 * 100 ms frame's worth, and FR-RDR-34 may pause on the missing page and resume cleanly.
 */
export const MAX_FRAME_DT_MS = 100

/** Distance for one rAF frame, in fractional px. Non-finite or non-positive input moves nothing. */
export function frameDistancePx(pxPerSecond: number, dtMs: number): number {
  if (!Number.isFinite(pxPerSecond) || pxPerSecond <= 0) return 0
  if (!Number.isFinite(dtMs) || dtMs <= 0) return 0
  return (pxPerSecond * Math.min(dtMs, MAX_FRAME_DT_MS)) / 1000
}

/**
 * FR-RDR-18: the hook is axis-aware and takes `reverse` (RTL / right-to-left paging). The
 * distance is mirrored, not recomputed, so both axes share one tested code path.
 */
export function signedDistancePx(distancePx: number, reverse: boolean): number {
  return reverse ? -distancePx : distancePx
}

/** The DOM property each axis scrolls; the math above is identical for both. */
export const SCROLL_AXIS_PROPERTY = { y: 'scrollTop', x: 'scrollLeft' } as const

export type ScrollAxis = keyof typeof SCROLL_AXIS_PROPERTY

/**
 * Apply a (possibly negative, possibly fractional) step to a scroll position and stop at the
 * ends. The end is inclusive, so the last page is fully reachable and never overscrolled.
 */
export function clampScrollPosition(position: number, max: number): number {
  if (!Number.isFinite(position) || position <= 0) return 0
  if (!Number.isFinite(max) || max <= 0) return 0
  return Math.min(position, max)
}

/** True when the viewport has reached the end of the scrollable content (within 1 px). */
export function isAtScrollEnd(position: number, max: number, tolerancePx = 1): boolean {
  if (!Number.isFinite(max) || max <= 0) return true
  return position >= max - tolerancePx
}
