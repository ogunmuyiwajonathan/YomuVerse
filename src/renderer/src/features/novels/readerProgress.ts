/**
 * Pure scroll-position maths for the Novel Reader (FR-NOV-07, schema v4).
 *
 * Position is a 0..1 ratio of the scrollable distance. The reader saves the
 * ratio plus the first visible paragraph index (paragraph first on restore,
 * ratio as the fallback), so a page saved is the page restored even when the
 * font size or window width changes between sessions.
 */

/** A finite 0..1 ratio; NaN collapses to 0, infinities clamp to the ends. */
export function clampRatio(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/** Scroll offset for a ratio within a scroll container. */
export function ratioToScrollTop(
  ratio: number,
  scrollHeight: number,
  clientHeight: number
): number {
  if (!Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight)) return 0
  const max = Math.max(0, scrollHeight - clientHeight)
  return Math.round(clampRatio(ratio) * max)
}

/** Ratio of the scroll position within a scroll container (0..1). */
export function scrollTopToRatio(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number
): number {
  if (!Number.isFinite(scrollTop) || !Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight)) return 0
  const max = scrollHeight - clientHeight
  if (max <= 0) return 0
  return clampRatio(scrollTop / max)
}

/** Whole-percent label for a ratio, e.g. "37%". */
export function ratioLabel(ratio: number): string {
  return `${Math.round(clampRatio(ratio) * 100)}%`
}

/**
 * How many page-wide surfaces a column track produced. The last page counts
 * even when only part of it is filled: truncating it hides the end of the
 * chapter (its last lines, the end card) behind a page that cannot be shown.
 */
export function pageCount(scrollWidth: number, pageWidth: number): number {
  if (!Number.isFinite(scrollWidth) || !Number.isFinite(pageWidth) || pageWidth <= 0) return 1
  return Math.max(1, Math.ceil(scrollWidth / pageWidth - 0.001))
}

/**
 * The page to restore in Pages mode: the saved paragraph names it, unless that
 * paragraph spans more than one page — then every page it touches also reports
 * it as the first visible paragraph, and the saved ratio is the only signal
 * that names the page the reader actually left.
 */
export function restorePage(
  paragraphPage: number | null,
  paragraphSpansPages: boolean,
  ratioPage: number,
  totalPages: number
): number {
  const last = Math.max(0, Math.round(totalPages) - 1)
  const candidate = paragraphPage !== null && !paragraphSpansPages ? paragraphPage : ratioPage
  if (!Number.isFinite(candidate)) return 0
  return Math.min(last, Math.max(0, Math.round(candidate)))
}

/**
 * Progress label for the History tab. Rows written before schema v4 have no
 * ratio but do carry a 1-based page and page total, so they keep a page label
 * instead of claiming "0%".
 */
export function historyProgressLabel(ratio: number, pageIndex = 0, totalPages = 0): string {
  if (Number.isFinite(ratio) && ratio > 0) return ratioLabel(ratio)
  if (Number.isFinite(totalPages) && totalPages > 1) {
    const page = Math.min(Math.round(totalPages), Math.max(1, Math.round(pageIndex) || 1))
    return `Page ${page} of ${totalPages}`
  }
  return 'Just started'
}
