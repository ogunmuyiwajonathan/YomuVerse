/**
 * The one-shot hand-off from Discover to Browse → Sources (FR-DSC-17).
 *
 * "Find in my sources" opens Browse in Search mode with a title prefilled. The tab and the mode
 * are preferences and travel through `ui.viewPrefs` (FR-UI-04), but **a typed search is transient**
 * and must not be written to `settings.json` (FR-UI-04's own rule), so the title itself crosses the
 * route change here: set once by Discover, taken once by Browse, gone.
 *
 * Kept in `@shared` because it is plain data with no React, no DOM and no network — the same
 * shape a test can drive without mounting a router.
 */

let pending: string | null = null

/** Queue the title Browse's search box should open with. A second call replaces the first. */
export function requestDiscoverSearch(title: string): void {
  pending = title
}

/** Read and clear the queued title. Returns `null` when Browse was opened some other way. */
export function takeDiscoverSearch(): string | null {
  const next = pending
  pending = null
  return next
}
