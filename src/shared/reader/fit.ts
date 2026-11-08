/**
 * FR-RDR-04: fit modes and zoom, as pure geometry.
 *
 * The reader never loads a different image to zoom — it lays the same page out at a different
 * scale and the FR-RDR-23 window is recomputed from the new geometry. Keeping the maths here
 * (rather than in the component) means paged and horizontal mode can share it unchanged.
 */

export type FitMode = 'width' | 'height' | 'original'

/**
 * 1 = the fit itself; the zoom factor multiplies it. The owner raised the ceiling to 200 % on
 * 2026-11-06: below 100 % the page shrinks inside its fit, above 100 % the reader enlarges the
 * page and lets it pan (the fit mode still decides what 100 % means).
 */
export const ZOOM_STEPS = [0.5, 0.67, 0.8, 1, 1.25, 1.5, 1.75, 2] as const
export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 2
/** The reader opens at 1:1 (owner decision, 2026-11-03), unless the saved profile says otherwise. */
export const DEFAULT_FIT: FitMode = 'original'
export const DEFAULT_ZOOM = 1

export interface PageSize {
  readonly width: number
  readonly height: number
}

export interface FitRequest {
  readonly fit: FitMode
  readonly zoom: number
  readonly page: PageSize
  /** The reader viewport, in CSS px (the scroller's client box). */
  readonly viewport: PageSize
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return DEFAULT_ZOOM
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Scale that makes the page fit the request, before zoom is applied. */
export function fitScale(fit: FitMode, page: PageSize, viewport: PageSize): number {
  if (!(page.width > 0) || !(page.height > 0)) return 1
  if (fit === 'width') return Math.max(1, viewport.width) / page.width
  if (fit === 'height') return Math.max(1, viewport.height) / page.height
  // "Original" is 1 CSS px per image px, so a 1000 px page is 1000 CSS px wide whatever the
  // display scaling — the only meaning that survives a 150 % Windows setting.
  return 1
}

/** On-screen size of one page, rounded so offsets stay integral and scroll math is exact. */
export function displaySize(request: FitRequest): PageSize {
  const scale = fitScale(request.fit, request.page, request.viewport) * clampZoom(request.zoom)
  return {
    width: Math.max(1, Math.round(request.page.width * scale)),
    height: Math.max(1, Math.round(request.page.height * scale))
  }
}

/**
 * The one content width the strip uses for every page after the title. Fit decides the column,
 * so Width / Height / 1:1 stay visibly different even though the pages share a width:
 * - width: the full column (the max-page-width cap);
 * - height: the column at which the reference page's whole height is visible;
 * - original: the reference page's own pixel width.
 * The column never exceeds the cap, so 100 % never forces a horizontal pan; zoom does that.
 */
export interface StripColumnRequest {
  readonly fit: FitMode
  /** The reference page (the first page after the title) the column is derived from. */
  readonly page: PageSize
  /** Available area below the bar, in CSS px. */
  readonly viewport: PageSize
  readonly cap: number
}

export function stripColumnWidth(request: StripColumnRequest): number {
  const cap = Math.max(1, Math.round(request.cap))
  const { page } = request
  if (request.fit === 'width') return cap
  if (!(page.width > 0) || !(page.height > 0)) return cap
  if (request.fit === 'height') {
    const fitted = Math.round((page.width * Math.max(1, request.viewport.height)) / page.height)
    return Math.min(cap, Math.max(1, fitted))
  }
  return Math.min(cap, Math.max(1, Math.round(page.width)))
}

/**
 * The vertical strip draws every page after the title at one shared content width, so a narrow
 * scan and a wide scan read as one column instead of jumping between sizes. Height follows the
 * page's own aspect ratio, and zoom multiplies the shared width.
 */
export function stripPageSize(page: PageSize, columnWidth: number, zoom: number): PageSize {
  const width = Math.max(1, Math.round(Math.max(1, columnWidth) * clampZoom(zoom)))
  const scale = width / Math.max(1, page.width)
  return {
    width,
    height: Math.max(1, Math.round(page.height * scale))
  }
}

/**
 * Paged reading shows one page per slot. Fit decides how the page sits in the area, so the three
 * options differ here too:
 * - width: fills the column width (a tall page pans vertically);
 * - height: contains the whole page inside the area;
 * - original: one image pixel per CSS pixel.
 * Zoom multiplies whichever fit was chosen.
 */
export function pagedSize(request: FitRequest): PageSize {
  const { page } = request
  const width = Math.max(1, request.viewport.width)
  const height = Math.max(1, request.viewport.height)
  const base =
    request.fit === 'width'
      ? width / Math.max(1, page.width)
      : request.fit === 'height'
        ? Math.min(width / Math.max(1, page.width), height / Math.max(1, page.height))
        : 1
  const scale = base * clampZoom(request.zoom)
  return {
    width: Math.max(1, Math.round(page.width * scale)),
    height: Math.max(1, Math.round(page.height * scale))
  }
}

/** Next zoom step in a direction, clamped to the ends. */
export function nextZoom(current: number, direction: 1 | -1): number {
  const zoom = clampZoom(current)
  if (direction > 0) {
    for (const step of ZOOM_STEPS) {
      if (step > zoom + 0.001) return step
    }
    return MAX_ZOOM
  }
  for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
    const step = ZOOM_STEPS[i]
    if (step !== undefined && step < zoom - 0.001) return step
  }
  return MIN_ZOOM
}

/**
 * Position inside a page, used to keep the reader where it was when the layout changes
 * (fit mode, zoom or window resize). Fraction 0 is the top of the page, 1 the bottom.
 */
export interface ScrollAnchor {
  readonly page: number
  readonly fraction: number
}

export interface AnchorSpan {
  readonly index: number
  readonly start: number
  readonly end: number
}

export function captureScrollAnchor(spans: readonly AnchorSpan[], scrollTop: number): ScrollAnchor {
  const first = spans[0]
  if (!first) return { page: 1, fraction: 0 }
  if (scrollTop <= first.start) return { page: first.index, fraction: 0 }
  for (const span of spans) {
    if (scrollTop < span.end) {
      const height = span.end - span.start
      return { page: span.index, fraction: height > 0 ? (scrollTop - span.start) / height : 0 }
    }
  }
  const last = spans[spans.length - 1] ?? first
  return { page: last.index, fraction: 1 }
}

export function scrollForAnchor(spans: readonly AnchorSpan[], anchor: ScrollAnchor): number {
  const span = spans.find((candidate) => candidate.index === anchor.page)
  if (!span) return 0
  const height = span.end - span.start
  const fraction = Math.min(1, Math.max(0, anchor.fraction))
  return span.start + height * fraction
}
