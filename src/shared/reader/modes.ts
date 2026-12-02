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
  mode: 'webtoon',
  direction: 'ltr',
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
 * FR-RDR-41: best-effort default. Manhwa / Manhua / Webtoon are vertical strips by nature. Every
 * other title returns `null` so the caller applies the global saved view — which is a long strip
 * on a fresh profile (D-64, owner instruction 2026-11-14). Reading direction is never guessed.
 */
export function smartDefaultView(genres: readonly string[] | null | undefined): ReaderView | null {
  if (!genres || genres.length === 0) return null
  const strip = genres.some((genre) => /^(manhwa|manhua|webtoon)$/i.test(genre.trim()))
  return strip ? viewForOption('strip') : null
}

/** FR-RDR-35: the per-title storage key. A deep link has no source id, so the empty string is valid. */
export function perTitleKey(sourceId: string, mangaId: number): string {
  return `${sourceId}:${mangaId}`
}

/**
 * FR-RDR-35 (owner, 2026-12-02): a route can arrive without its source id — a reload, a reopened
 * window, a bare `/read/:id`. The key a title's choice was saved under must not depend on which of
 * those happened, so the first non-empty id wins: the route's, then one discovered from the title,
 * then one remembered from the saved reading progress.
 *
 * Without this the same title got two keys (`:242` and `Manga Demon (EN):242`), and the view it was
 * read in vanished on the next open.
 */
export function resolveSourceId(
  ...ids: ReadonlyArray<string | null | undefined>
): string {
  for (const id of ids) {
    if (typeof id === 'string' && id !== '') return id
  }
  return ''
}

/**
 * FR-RDR-35 / FR-RDR-41: which view a title opens with, in priority order —
 * 1. the view the reader last chose for this title (`saved`);
 * 2. the genre default (`smart`: strip for manhwa/manhua/webtoon only);
 * 3. the caller's global view, otherwise (`global`) — a long strip on a fresh profile.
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
 * FR-RDR-71: one wheel gesture, one page — in every paged direction. A vertical wheel reads
 * forward (down) and back (up) regardless of RTL/LTR; a horizontal wheel follows the reading
 * direction, so swiping right goes forward in LTR and back in RTL. Diagonals use the dominant
 * axis. Returns null when the gesture is too small to mean anything.
 */
export function wheelAction(input: {
  deltaX: number
  deltaY: number
  direction: ReaderDirection
}): 'next' | 'previous' | null {
  const { deltaX, deltaY, direction } = input
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return null
  if (Math.abs(deltaY) >= Math.abs(deltaX)) {
    if (deltaY === 0) return null
    return deltaY > 0 ? 'next' : 'previous'
  }
  if (deltaX === 0) return null
  return actionForSide(deltaX > 0 ? 'right' : 'left', direction) === 'next' ? 'next' : 'previous'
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
