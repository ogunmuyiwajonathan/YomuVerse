/**
 * The reader's key map, per reading mode (Stage 3 polish).
 *
 * The panel lists these in order, and the collapsed view shows the first three, so the first
 * three must always be the ones a reader uses most: start/pause (strip only), full screen, and
 * the page pair for the mode in play.
 *
 * Auto-scroll is vertical-strip only (D-64), which is why Space and `[ / ]` do not appear in the
 * paged lists. Page keys follow the reading direction: in RTL paged the left arrow goes forward,
 * so the row reads `→ / ←`.
 */

import type { ReaderView } from './modes'

export interface ReaderKeyRow {
  readonly keys: string
  readonly action: string
  /** FR-RDR-37: shown struck-through in the panel when the shortcut is off in this mode. */
  readonly disabled?: boolean
}

export const READER_KEYS_COLLAPSED = 3

const PAGE_ACTION = 'Previous / next page'

/** `topBarMode` disables F in Auto-hide — the bar manages its own visibility there. */
export function readerKeys(view: ReaderView, topBarMode: 'always' | 'auto' = 'always'): ReaderKeyRow[] {
  const strip = view.mode === 'webtoon'
  const rows: ReaderKeyRow[] = []

  if (strip) {
    rows.push({ keys: 'Space bar', action: 'Start or pause auto-scroll (vertical strip)' })
  }
  rows.push({
    keys: 'F',
    action:
      topBarMode === 'auto'
        ? 'Full screen — disabled in Auto-hide mode'
        : 'Full screen — hide the bar and scrubber',
    ...(topBarMode === 'auto' ? { disabled: true } : {})
  })
  rows.push({
    keys: strip ? '↑ / ↓' : view.direction === 'rtl' ? '→ / ←' : '← / →',
    action: PAGE_ACTION
  })
  if (strip) {
    rows.push({ keys: '[ / ]', action: 'Slower / faster auto scrolling speed' })
  }
  rows.push({ keys: 'P / N', action: 'Previous / next chapter' })
  rows.push({ keys: 'Ctrl + / −', action: 'Zoom in / out (50–200 %)' })
  rows.push({ keys: 'Ctrl + 0', action: 'Fit width at 100 %' })
  rows.push({ keys: 'Ctrl + wheel', action: 'Zoom with a mouse or trackpad pinch' })
  rows.push({ keys: 'Esc', action: 'Exit full screen, close this panel, then leave' })

  return rows
}
