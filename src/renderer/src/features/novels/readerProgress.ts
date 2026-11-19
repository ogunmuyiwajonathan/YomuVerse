/**
 * Pure page/resume math for the Novel Reader (FR-NOV-05).
 *
 * One pair of formulas backs BOTH saving and restoring position, so a page
 * saved is exactly the page resumed — the old code used different maths for
 * each (scrollTop/scrollHeight vs ratio of max scroll) and drifted.
 * Kept free of DOM types so it is testable under the node vitest environment.
 */

/** Total pages a scroll container represents (one viewport = one page). */
export function pageTotal(scrollHeight: number, clientHeight: number): number {
  if (!Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight) || clientHeight <= 0) return 1
  const max = scrollHeight - clientHeight
  return Math.max(1, Math.ceil(max / clientHeight + 1))
}

/** 1-based page for a scroll position, clamped to [1, total]. */
export function pageFromScroll(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
  total: number
): number {
  const safeTotal = Math.max(1, total)
  if (scrollHeight <= clientHeight) return 1
  const max = scrollHeight - clientHeight
  const ratio = Math.min(1, Math.max(0, scrollTop / max))
  // 1e-9 guards the round trip: scrollTopForPage's (page-1)/total * max can
  // land a hair under an exact bucket boundary after float multiplication.
  const page = Math.floor(ratio * safeTotal + 1e-9) + 1
  return Math.min(safeTotal, Math.max(1, page))
}

/** Scroll offset that restores a 1-based page (inverse of pageFromScroll). */
export function scrollTopForPage(
  page: number,
  total: number,
  scrollHeight: number,
  clientHeight: number
): number {
  const safeTotal = Math.max(1, total)
  if (scrollHeight <= clientHeight || safeTotal <= 1) return 0
  const max = scrollHeight - clientHeight
  const safePage = Math.min(safeTotal, Math.max(1, page))
  // Linear map: page 1 → top, page total → bottom. Restore then forward-map
  // lands on exactly the same page for every page number.
  return ((safePage - 1) / (safeTotal - 1)) * max
}
