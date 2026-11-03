import type { PageSpan } from './pageWindow'

/**
 * FR-RDR-38: the page scrubber maps through the page offsets, never raw `scrollTop`, so a chapter
 * with one very tall page still scrubs smoothly and clicking a spot lands on a real page boundary
 * plus a fraction of that page — the same anchor the fit/zoom changes use.
 */
export interface ScrubPosition {
  /** 1-based page. */
  readonly page: number
  /** 0..1 within that page. */
  readonly fraction: number
}

/** Where the top edge of the viewport sits, as a page + fraction. */
export function positionFromScroll(spans: readonly PageSpan[], scrollTop: number): ScrubPosition {
  if (spans.length === 0) return { page: 1, fraction: 0 }
  const top = Math.max(0, scrollTop)

  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i]
    const end = span.end
    if (top < end || i === spans.length - 1) {
      const fraction = span.end > span.start ? (top - span.start) / (span.end - span.start) : 0
      return {
        page: Math.min(spans.length, Math.max(1, i + 1)),
        fraction: Math.min(1, Math.max(0, fraction))
      }
    }
  }

  return { page: 1, fraction: 0 }
}

/** The scroll offset for a page + fraction, clamped to the document. */
export function scrollForPosition(spans: readonly PageSpan[], position: ScrubPosition): number {
  if (spans.length === 0) return 0
  const index = Math.min(spans.length, Math.max(1, Math.round(position.page))) - 1
  const span = spans[index]
  const fraction = Math.min(1, Math.max(0, position.fraction))
  return span.start + (span.end - span.start) * fraction
}

/** The slider's 0..1 value for a page + fraction. */
export function sliderValue(spans: readonly PageSpan[], position: ScrubPosition): number {
  if (spans.length <= 1) return 0
  const value = (position.page - 1 + position.fraction) / spans.length
  return Math.min(1, Math.max(0, value))
}

/** The page a 0..1 slider value points at, before the fraction is applied. */
export function positionForSlider(spans: readonly PageSpan[], value: number): ScrubPosition {
  if (spans.length === 0) return { page: 1, fraction: 0 }
  const clamped = Math.min(1, Math.max(0, value))
  const scaled = clamped * spans.length
  const page = Math.min(spans.length, Math.max(1, Math.floor(scaled) + 1))
  return { page, fraction: scaled - (page - 1) }
}

/** The page label for the drag bubble: "7 / 19". */
export function scrubberLabel(spans: readonly PageSpan[], position: ScrubPosition): string {
  return `${position.page} / ${spans.length}`
}
