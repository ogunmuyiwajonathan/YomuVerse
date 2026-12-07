/**
 * The maths behind the shared Rail — pure so every strip (carousel, rows, chips) behaves the
 * same, and so drag/snap/edge behaviour can be tested without a DOM.
 */

/**
 * Every number that decides how a rail feels, in one place (owner, 2026-11-15: "Drag feel is set
 * from the defaults below and tuned by the owner by hand"). Read at event time, never captured in
 * a memo, so the dev panel on `/dev/discover-fixture` can tune them live.
 */
export const RAIL_FEEL = {
  /** A press that moves further than this is a drag; anything up to it is still a click. */
  dragThresholdPx: 5,
  /** Only pointer samples this recent count towards the release velocity. */
  velocityWindowMs: 100,
  /** Velocity retained per 16.67 ms frame. 0.94 → a short, weighty glide. */
  friction: 0.94,
  /** Below this (px/ms) the glide is over and the settle starts. */
  minVelocity: 0.02,
  /** A fling never travels further than this many cards. */
  maxFlingCards: 5,
  /** The eased snap onto a card edge after the glide. */
  snapMs: 200,
  /** Hover/focus lift on a card. */
  hoverScale: 1.05,
  hoverMs: 200
}

type RailFeel = typeof RAIL_FEEL

/** The brief's numbers. `resetRailFeel()` returns every value to these. */
export const RAIL_FEEL_DEFAULTS: Readonly<RailFeel> = Object.freeze({ ...RAIL_FEEL })

const feelListeners = new Set<() => void>()
let feelVersion = 0

/** Dev-only tuning: patch the live values and let every rail re-read them. */
export function setRailFeel(patch: Partial<RailFeel>): void {
  Object.assign(RAIL_FEEL, patch)
  feelVersion += 1
  for (const listener of feelListeners) listener()
}

/** Snapshot for `useSyncExternalStore`; changes only when `setRailFeel` runs. */
export function railFeelVersion(): number {
  return feelVersion
}

export function subscribeRailFeel(listener: () => void): () => void {
  feelListeners.add(listener)
  return () => feelListeners.delete(listener)
}

/** Back to the brief's numbers, live. */
export function resetRailFeel(): void {
  setRailFeel({ ...RAIL_FEEL_DEFAULTS })
}

/** A press that moves less than this is a click, not a drag. */
export const DRAG_THRESHOLD_PX = RAIL_FEEL.dragThresholdPx

/** Tolerance for fractional scroll positions and sub-pixel layout. */
export const EDGE_TOLERANCE_PX = 4

export function isDragStart(startX: number, currentX: number): boolean {
  // Read at event time, so the dev panel's threshold is the one in force.
  return Math.abs(currentX - startX) > RAIL_FEEL.dragThresholdPx
}

/**
 * The keys a focused rail claims: Left/Right step, Home/End jump to an end. Anything else keeps
 * its normal meaning, so typing in a field inside a strip is never swallowed.
 */
export type RailKeyAction = 'prev' | 'next' | 'start' | 'end'

export function railKeyAction(key: string): RailKeyAction | null {
  if (key === 'ArrowLeft') return 'prev'
  if (key === 'ArrowRight') return 'next'
  if (key === 'Home') return 'start'
  if (key === 'End') return 'end'
  return null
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

/**
 * Where a key press on a focused rail should land. `step` is one card (card width + gap) for a
 * poster row and `0` for a strip whose children vary (chips), which steps by a viewport instead.
 * Home/End are hard stops at the strip's own ends, never the page's.
 */
export function keyTarget(
  action: RailKeyAction,
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
  step = 0
): number {
  if (action === 'start') return 0
  if (action === 'end') return clampScroll(Number.MAX_SAFE_INTEGER, clientWidth, scrollWidth)
  if (step > 0) {
    const direction = action === 'next' ? 1 : -1
    return snapTarget(scrollLeft + direction * step, step, clientWidth, scrollWidth)
  }
  return stepTarget(scrollLeft, clientWidth, scrollWidth, action === 'next' ? 1 : -1)
}

/** Card width plus the gap: one snap step. `0` when the children vary (chips or a spacer). */
export function railStride(element: HTMLElement): number {
  const first = element.querySelector<HTMLElement>(':scope > :not([data-rail-spacer])')
  if (!first) return 0
  const gapPx = Number.parseFloat(getComputedStyle(element).columnGap || '0') || 0
  return first.getBoundingClientRect().width + gapPx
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

/* ------------------------------------------------------------------------------------------------
 * Release feel: velocity, frame-rate-independent inertia, the fling cap and the settle onto a card
 * ---------------------------------------------------------------------------------------------- */

const FRAME_MS = 1000 / 60

export type PointerSample = { t: number; x: number }

/**
 * Pointer velocity in px/ms from the samples of the last `windowMs`. Positive is rightwards, so the
 * caller negates it for `scrollLeft` (the content moves opposite the finger).
 */
export function velocityFromSamples(
  samples: readonly PointerSample[],
  now: number,
  windowMs: number = RAIL_FEEL.velocityWindowMs
): number {
  const recent = samples.filter((sample) => now - sample.t <= windowMs)
  if (recent.length < 2) return 0
  const first = recent[0]
  const last = recent[recent.length - 1]
  const elapsed = last.t - first.t
  if (elapsed <= 0) return 0
  return (last.x - first.x) / elapsed
}

/**
 * One frame of drag friction. The exponent is `dt / 16.67`, so a 144 Hz machine decays the same
 * speed curve as a 60 Hz one — the glide distance and duration do not depend on the refresh rate.
 */
export function decayVelocity(velocity: number, dtMs: number, friction: number = RAIL_FEEL.friction): number {
  return velocity * Math.pow(friction, dtMs / FRAME_MS)
}

/**
 * The closed form of the same decay: distance travelled `elapsedMs` after release. A frame loop
 * that adds up `decayVelocity` per frame drifts with the frame rate; evaluating this instead means
 * a 60 Hz and a 144 Hz machine follow one curve and end in the same place.
 */
export function glideOffset(
  velocity: number,
  elapsedMs: number,
  friction: number = RAIL_FEEL.friction
): number {
  const k = -Math.log(friction) / FRAME_MS
  if (!(k > 0) || elapsedMs <= 0) return 0
  return (velocity * (1 - Math.exp(-k * elapsedMs))) / k
}

/** How long a fling of `velocity` takes to fall below `minVelocity`, in ms. */
export function glideDuration(
  velocity: number,
  minVelocity: number = RAIL_FEEL.minVelocity,
  friction: number = RAIL_FEEL.friction
): number {
  const k = -Math.log(friction) / FRAME_MS
  if (!(k > 0) || Math.abs(velocity) <= minVelocity) return 0
  return Math.log(Math.abs(velocity) / minVelocity) / k
}

/**
 * Where a fling of `velocity` (px/ms) comes to rest, given one card's `stride`. Integrating the
 * per-frame decay gives `v * dt / (1 - friction)`, capped at `maxFlingCards` cards.
 */
export function flingDistance(
  velocity: number,
  stride: number,
  maxCards: number = RAIL_FEEL.maxFlingCards,
  friction: number = RAIL_FEEL.friction
): number {
  const ideal = velocity * (FRAME_MS / (1 - friction))
  const cap = Math.max(0, stride) * maxCards
  return Math.sign(ideal) * Math.min(Math.abs(ideal), cap)
}

/** Eased settle, `t` in 0…1. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - Math.pow(1 - clamped, 3)
}

/**
 * The position during the settle. `durationMs <= 0` is the reduced-motion case: the target is
 * reached in one step, with no easing and no smooth scrolling.
 */
export function settleLeft(
  from: number,
  to: number,
  elapsedMs: number,
  durationMs: number
): number {
  if (durationMs <= 0) return to
  return from + (to - from) * easeOutCubic(elapsedMs / durationMs)
}

/** The card edge a scroll position settles on, clamped so the ends stay hard stops. */
export function snapTarget(
  left: number,
  stride: number,
  clientWidth: number,
  scrollWidth: number
): number {
  if (stride <= 0) return clampScroll(left, clientWidth, scrollWidth)
  return clampScroll(Math.round(left / stride) * stride, clientWidth, scrollWidth)
}

/**
 * A plain vertical wheel belongs to the page, never to a rail (owner: "it must keep scrolling the
 * page"). Chromium would otherwise translate it into horizontal scrolling on a strip that can only
 * scroll sideways, so the rail forwards it and the page keeps moving.
 */
export function isPlainVerticalWheel(deltaX: number, deltaY: number, shiftKey: boolean): boolean {
  return !shiftKey && Math.abs(deltaY) > Math.abs(deltaX)
}

/* ------------------------------------------------------------------------------------------------
 * Windowed rendering: a strip with hundreds of cards mounts only what is near the viewport
 * ---------------------------------------------------------------------------------------------- */

/** Below this a strip mounts every child; there is nothing to gain. */
export const RAIL_WINDOW_THRESHOLD = 60

/** Cards kept mounted beyond each end of the viewport, so a flick never shows a hole. */
export const RAIL_WINDOW_OVERSCAN = 8

/**
 * The child indexes to mount for a scroll position. Everything is mounted while a strip holds
 * {@link RAIL_WINDOW_THRESHOLD} cards or fewer (every row on Discover today), and beyond that only
 * the visible run plus {@link RAIL_WINDOW_OVERSCAN} either side is rendered: the spacers the rail
 * draws in place of the missing cards keep `scrollWidth` — and so the scrollbar, the drag and the
 * snap grid — identical to an unwindowed strip.
 */
export function railWindow(
  scrollLeft: number,
  stride: number,
  viewportWidth: number,
  count: number,
  overscan: number = RAIL_WINDOW_OVERSCAN
): { start: number; end: number; windowed: boolean } {
  if (count <= RAIL_WINDOW_THRESHOLD || stride <= 0 || viewportWidth <= 0) {
    return { start: 0, end: Math.max(0, count), windowed: false }
  }
  // Clamped to the last card, so a scroll position past the end still yields a real window.
  const last = Math.max(0, count - 1)
  const first = Math.min(last, Math.floor(Math.max(0, scrollLeft) / stride))
  const visible = Math.ceil(viewportWidth / stride) + 1
  const start = Math.max(0, first - overscan)
  const end = Math.min(count, first + visible + overscan)
  // A window that already covers everything is not worth the spacers.
  return { start, end, windowed: start > 0 || end < count }
}

