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

/**
 * How far a row softens at an edge that still has cards past it — the page's own 24 px gutter,
 * so the fade ends on exactly the same line as the row heading and `See all` at any width or
 * shell zoom.
 */
export const RAIL_FADE_PX = 24

/**
 * A `mask-image` for the scrolling strip: transparent over the first/last {@link RAIL_FADE_PX},
 * only on a side that still holds cards. A mask, not an overlay: the cards and their titles fade
 * with the row instead of a dark block being laid on top of them, and the geometry is the row's
 * own, so collapsing the rail or changing the shell zoom needs no extra wiring.
 *
 * `undefined` when both ends are reached (nothing to fade into).
 */
export function railMask(start: boolean, end: boolean): string | undefined {
  if (start && end) return undefined
  const stops: string[] = []
  if (!start) stops.push(`transparent 0px`, `black ${RAIL_FADE_PX}px`)
  else stops.push('black 0px')
  if (!end) stops.push(`black calc(100% - ${RAIL_FADE_PX}px)`, 'transparent 100%')
  else stops.push('black 100%')
  return `linear-gradient(to right, ${stops.join(', ')})`
}
