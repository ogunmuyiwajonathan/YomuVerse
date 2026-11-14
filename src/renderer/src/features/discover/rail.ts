/**
 * The maths behind the shared Rail — pure so every strip (carousel, rows, chips) behaves the
 * same, and so drag/snap/edge behaviour can be tested without a DOM.
 */

/** A press that moves less than this is a click, not a drag. */
export const DRAG_THRESHOLD_PX = 5

/** Tolerance for fractional scroll positions and sub-pixel layout. */
export const EDGE_TOLERANCE_PX = 4

export function isDragStart(startX: number, currentX: number): boolean {
  return Math.abs(currentX - startX) > DRAG_THRESHOLD_PX
}

/** Left/Right (and Home/End) on a focused rail. 0 means "not ours". */
export function stepFor(key: string): -1 | 0 | 1 {
  if (key === 'ArrowLeft') return -1
  if (key === 'ArrowRight') return 1
  return 0
}

export function clampScroll(next: number, clientWidth: number, scrollWidth: number): number {
  return Math.min(Math.max(0, scrollWidth - clientWidth), Math.max(0, next))
}

/** One viewport minus a card of overlap, so the next step keeps a landmark on screen. */
export function stepTarget(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  direction: -1 | 1
): number {
  const distance = Math.max(1, Math.round(clientWidth * 0.85))
  return clampScroll(scrollLeft + direction * distance, clientWidth, scrollWidth)
}

/** Index of the card a scroll position settles on; `stride` is card width + gap. */
export function snapIndex(scrollLeft: number, stride: number, count: number): number {
  if (stride <= 0 || count <= 0) return 0
  return Math.min(count - 1, Math.max(0, Math.round(scrollLeft / stride)))
}

/** Scroll position that puts card `index` at the start of the rail. */
export function snapLeft(index: number, stride: number, clientWidth: number, scrollWidth: number): number {
  return clampScroll(index * stride, clientWidth, scrollWidth)
}

export function edgeState(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number
): { start: boolean; end: boolean } {
  const overflow = scrollWidth - clientWidth
  return {
    start: scrollLeft <= EDGE_TOLERANCE_PX,
    end: overflow <= EDGE_TOLERANCE_PX || scrollLeft >= overflow - EDGE_TOLERANCE_PX
  }
}
