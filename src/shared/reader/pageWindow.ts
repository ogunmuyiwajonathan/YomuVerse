/**
 * The decoded-image window (FR-RDR-23, D-49).
 *
 * The scroll spike settled the reader's most expensive decision: keep decoded images only for
 * the pages near the viewport, and release the rest. That is the only approach that held the
 * frame budget at 200, 400 **and** 800 px/s on the reference laptop (baseline `<img>` and
 * `content-visibility` collapsed at 800; the `createImageBitmap` variant managed 4 fps at 200).
 *
 * This module is the policy, with no DOM and no React: given where the pages lie and where the
 * viewport is, it says which pages must stay decoded, which to preload ahead, and which decoded
 * bitmaps can be dropped. The reader applies the plan; tests pin the rules.
 */

/** One laid-out page: its chapter index and its vertical (or horizontal) extent in the scroller. */
export interface PageSpan {
  readonly index: number
  readonly start: number
  readonly end: number
}

/**
 * FR-RDR-37 / owner 2026-11-28: in paged mode a turn is the only way to reach the next page.
 * Keep `scrollTop` inside the page it is already on — a tall page can still be panned, but it can
 * never bleed into the next one. `viewport` is the scroller's `clientHeight`. Spans are chapter
 * order, so the same rule serves LTR and RTL; only the buttons that call `navigatePage` flip.
 */
export function clampToSpan(
  span: PageSpan,
  scrollTop: number,
  viewport: number
): number {
  if (viewport <= 0) return scrollTop
  const min = span.start
  const max = Math.max(min, span.end - viewport)
  return Math.min(max, Math.max(min, scrollTop))
}

export interface PageWindowOptions {
  /** Pages to keep decoded ahead of the viewport (FR-RDR-23 default 3, configurable 1..6). */
  readonly preloadPages?: number
  /** Pages to keep decoded *behind* the viewport, so scrolling back up does not flash. */
  readonly keepBehindPages?: number
}

export interface PageWindowPlan {
  /** Pages currently intersecting the viewport. */
  readonly visible: readonly number[]
  /** Pages that must hold a decoded image: visible + the pages behind/ahead of it. */
  readonly keep: readonly number[]
  /** Pages to fetch/decode next, ahead of the visible range (`keep` minus `visible`). */
  readonly preload: readonly number[]
  /** Pages that are decoded now but fall outside the window: drop their bitmaps. */
  readonly release: readonly number[]
}

/** FR-RDR-23 bounds the setting at 1..6 pages; anything else is clamped, never thrown. */
export const MIN_PRELOAD_PAGES = 1
export const MAX_PRELOAD_PAGES = 6
export const DEFAULT_PRELOAD_PAGES = 3

/** One page behind the viewport keeps an upward scroll from flickering. */
export const DEFAULT_KEEP_BEHIND_PAGES = 1

/**
 * The single clamp for the stored setting and for the plan. A hand-edited file, a stale value
 * from an older build and a slider at its edge all resolve to 1..6, or to 3 for nonsense.
 */
export function clampPreloadPages(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_PRELOAD_PAGES
  return Math.min(MAX_PRELOAD_PAGES, Math.max(MIN_PRELOAD_PAGES, Math.round(value)))
}

function clampBehind(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_KEEP_BEHIND_PAGES
  return Math.max(0, Math.round(value))
}

/**
 * The index of the page nearest to `position`, used when the viewport sits in a gap between
 * pages (paged mode has spacers; a webtoon does not). Without this, a gap would report "nothing
 * visible" and release the page the reader is looking at.
 */
function nearestPage(spans: readonly PageSpan[], position: number): number | null {
  let bestIndex: number | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const span of spans) {
    const distance = position < span.start ? span.start - position : position > span.end ? position - span.end : 0
    if (distance < bestDistance) {
      bestDistance = distance
      bestIndex = span.index
    }
  }
  return bestIndex
}

/**
 * Plan the page window for one scroll position.
 *
 * `decoded` is what currently holds a bitmap: the plan only asks to release pages that are in
 * it, so calling this every frame is cheap and idempotent.
 */
export function planPageWindow(
  spans: readonly PageSpan[],
  viewportStart: number,
  viewportEnd: number,
  current: PageWindowOptions = {},
  decoded: readonly number[] = []
): PageWindowPlan {
  const empty: PageWindowPlan = { visible: [], keep: [], preload: [], release: [] }
  if (spans.length === 0) return empty

  const start = Math.min(viewportStart, viewportEnd)
  const end = Math.max(viewportStart, viewportEnd)
  const preloadPages = clampPreloadPages(current.preloadPages)
  const keepBehind = clampBehind(current.keepBehindPages)

  // `spans` is expected in reading order; a linear pass is enough for a chapter of ~150 pages.
  let firstVisible = -1
  let lastVisible = -1
  for (let i = 0; i < spans.length; i++) {
    const span = spans[i]
    const intersects = span.end > start && span.start < end
    if (intersects) {
      if (firstVisible === -1) firstVisible = i
      lastVisible = i
    }
  }

  if (firstVisible === -1) {
    // In a gap (or past the end): the nearest page is still being read, so keep it.
    const nearest = nearestPage(spans, start)
    if (nearest === null) return empty
    firstVisible = spans.findIndex((span) => span.index === nearest)
    lastVisible = firstVisible
  }

  const firstKeep = Math.max(0, firstVisible - keepBehind)
  const lastKeep = Math.min(spans.length - 1, lastVisible + preloadPages)

  const visible: number[] = []
  const keep: number[] = []
  const inWindow = new Set<number>()
  for (let i = firstVisible; i <= lastVisible; i++) visible.push(spans[i].index)
  for (let i = firstKeep; i <= lastKeep; i++) {
    keep.push(spans[i].index)
    inWindow.add(spans[i].index)
  }
  // Preload is what lies *ahead* of the visible range; the page kept behind is protection
  // against flicker when scrolling up, not something to decode early.
  const preload = spans.slice(lastVisible + 1, lastKeep + 1).map((span) => span.index)
  const release = decoded.filter((index) => !inWindow.has(index))

  return { visible, keep, preload, release }
}
