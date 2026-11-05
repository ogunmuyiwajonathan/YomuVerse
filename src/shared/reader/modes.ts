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
