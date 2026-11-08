/**
 * FR-RDR-07 / FR-RDR-35: the four reading modes and the per-title default.
 *
 * A mode is stored as two small settings rather than one enum, so a paged direction and a strip
 * gap choice are independent of each other. These helpers are pure so the reader and its unit
 * tests agree on what "Left to right" means and which arrow is "next".
 */

export type ReaderMode = 'webtoon' | 'paged'
export type ReaderDirection = 'ltr' | 'rtl'

export interface ReaderView {
  readonly mode: ReaderMode
  readonly direction: ReaderDirection
  readonly stripGaps: boolean
}

export type ViewOption = 'paged-ltr' | 'paged-rtl' | 'strip' | 'strip-gaps'

export const VIEW_OPTIONS: ReadonlyArray<{
  value: ViewOption
  label: string
  description: string
}> = [
  { value: 'paged-ltr', label: 'Left to right', description: 'Comic' },
  { value: 'paged-rtl', label: 'Right to left', description: 'Manga' },
  { value: 'strip', label: 'Vertical strip', description: 'Webtoon' },
  { value: 'strip-gaps', label: 'Vertical strip with gaps', description: 'Webtoon, spaced' }
]

export const DEFAULT_VIEW: ReaderView = {
  mode: 'paged',
  direction: 'rtl',
  stripGaps: false
}

export function viewForOption(option: ViewOption): ReaderView {
  if (option === 'paged-ltr') return { mode: 'paged', direction: 'ltr', stripGaps: false }
  if (option === 'paged-rtl') return { mode: 'paged', direction: 'rtl', stripGaps: false }
  if (option === 'strip') return { mode: 'webtoon', direction: 'ltr', stripGaps: false }
  return { mode: 'webtoon', direction: 'ltr', stripGaps: true }
}

export function optionForView(view: ReaderView): ViewOption {
  if (view.mode === 'webtoon') return view.stripGaps ? 'strip-gaps' : 'strip'
  return view.direction === 'ltr' ? 'paged-ltr' : 'paged-rtl'
}

export function isStripMode(view: ReaderView): boolean {
  return view.mode === 'webtoon'
}

/**
 * FR-RDR-41: best-effort default. Manhwa / Manhua / Webtoon read as vertical strips; every other
 * title starts in paged right-to-left. `null` means the genres are unknown, and the caller keeps
 * the global saved view instead.
 */
export function smartDefaultView(genres: readonly string[] | null | undefined): ReaderView | null {
  if (!genres || genres.length === 0) return null
  const strip = genres.some((genre) => /^(manhwa|manhua|webtoon)$/i.test(genre.trim()))
  return strip ? viewForOption('strip') : viewForOption('paged-rtl')
}

/** FR-RDR-35: the per-title storage key. A deep link has no source id, so the empty string is valid. */
export function perTitleKey(sourceId: string, mangaId: number): string {
  return `${sourceId}:${mangaId}`
}

/**
 * FR-RDR-35 / FR-RDR-41: which view a title opens with, in priority order —
 * 1. the view the reader last chose for this title (`saved`);
 * 2. the genre default (`smart`: strip for manhwa/manhua/webtoon, paged RTL otherwise);
 * 3. the caller's global view when the genres are unknown (`global`).
 */
export function resolveTitleView(
  saved: ReaderView | null | undefined,
  genres: readonly string[] | null | undefined,
  global: ReaderView
): { view: ReaderView; source: 'saved' | 'smart' | 'global' } {
  if (saved) return { view: saved, source: 'saved' }
  const smart = smartDefaultView(genres)
  if (smart) return { view: smart, source: 'smart' }
  return { view: global, source: 'global' }
}

/**
 * FR-RDR-42: the page area is three equal vertical thirds. Edges clamp, so a click outside the
 * rect (a stale clientX during a layout change) still resolves to a side instead of `NaN`.
 */
export function clickZoneFor(fraction: number): 'left' | 'middle' | 'right' {
  if (!Number.isFinite(fraction)) return 'middle'
  if (fraction < 1 / 3) return 'left'
  if (fraction > 2 / 3) return 'right'
  return 'middle'
}

/** Reading direction of the "next" action for a click side. In RTL the left side goes forward. */
export function actionForSide(side: 'left' | 'right', direction: ReaderDirection): 'next' | 'prev' {
  if (direction === 'rtl') return side === 'left' ? 'next' : 'prev'
  return side === 'right' ? 'next' : 'prev'
}

/**
 * FR-RDR-37: the two visible arrows are labelled by action, not by side. A strip always reads
 * downward, so its left arrow is Previous; paged RTL flips the pair with the reading direction.
 */
export function navigationFor(view: ReaderView): {
  left: 'previous' | 'next'
  right: 'previous' | 'next'
} {
  if (isStripMode(view)) return { left: 'previous', right: 'next' }
  const left = actionForSide('left', view.direction) === 'next' ? 'next' : 'previous'
  return { left, right: left === 'next' ? 'previous' : 'next' }
}

/** Next or previous page, clamped to 1..total. */
export function pageAfter(current: number, total: number, action: 'next' | 'prev'): number {
  const next = action === 'next' ? current + 1 : current - 1
  return Math.min(Math.max(1, total), Math.max(1, next))
}
