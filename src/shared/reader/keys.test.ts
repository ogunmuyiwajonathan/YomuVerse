import { describe, expect, it } from 'vitest'

import { READER_KEYS_COLLAPSED, readerKeys } from './keys'
import type { ReaderView } from './modes'

const strip: ReaderView = { mode: 'webtoon', direction: 'ltr', stripGaps: false }
const pagedLtr: ReaderView = { mode: 'paged', direction: 'ltr', stripGaps: false }
const pagedRtl: ReaderView = { mode: 'paged', direction: 'rtl', stripGaps: false }

describe('readerKeys', () => {
  it('starts the strip list with Space, F, and the page pair', () => {
    const rows = readerKeys(strip)
    expect(rows.slice(0, READER_KEYS_COLLAPSED)).toEqual([
      { keys: 'Space bar', action: 'Start or pause auto-scroll (vertical strip)' },
      { keys: 'F', action: 'Full screen — hide the bar and scrubber' },
      { keys: '↑ / ↓', action: 'Previous / next page' }
    ])
  })

  it('puts speed and chapter keys after the page pair', () => {
    const keys = readerKeys(strip).map((row) => row.keys)
    expect(keys).toEqual([
      'Space bar',
      'F',
      '↑ / ↓',
      '[ / ]',
      'P / N',
      'Ctrl + / −',
      'Ctrl + 0',
      'Ctrl + wheel',
      'Esc'
    ])
    expect(readerKeys(strip).find((row) => row.keys === '[ / ]')?.action).toBe(
      'Slower / faster auto scrolling speed'
    )
  })

  it('hides the strip-only keys when paged', () => {
    const keys = readerKeys(pagedLtr).map((row) => row.keys)
    expect(keys).not.toContain('Space bar')
    expect(keys).not.toContain('[ / ]')
    expect(keys.slice(0, READER_KEYS_COLLAPSED)).toEqual(['F', '← / →', 'P / N'])
  })

  it('flips the page pair with RTL', () => {
    expect(readerKeys(pagedRtl)[1]).toEqual({ keys: '→ / ←', action: 'Previous / next page' })
    expect(readerKeys(pagedLtr)[1]).toEqual({ keys: '← / →', action: 'Previous / next page' })
  })
})
