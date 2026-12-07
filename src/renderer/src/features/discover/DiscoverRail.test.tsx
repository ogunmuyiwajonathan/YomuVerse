import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { DiscoverRail } from './DiscoverRail'
import { RAIL_FEEL, resetRailFeel, setRailFeel } from '@/lib/rail'

/**
 * The rail is a hook-driven component, so this renders it to static markup: no effects run, which
 * means the measured edge state is still "both ends reached". That is exactly what a freshly
 * mounted strip shows — no arrows, no mask — and it is enough to pin the parts a keyboard or a
 * pointer meets first: the accessible name, the focusable group, the hover tunables and the
 * snapping class.
 */
function markup(props: Partial<Parameters<typeof DiscoverRail>[0]> = {}): string {
  return renderToStaticMarkup(
    <DiscoverRail label="Trending now" {...props}>
      <span>one</span>
      <span>two</span>
      <span>three</span>
    </DiscoverRail>
  )
}

describe('DiscoverRail shell', () => {
  it('names the strip with its row and its count, and keeps it focusable', () => {
    const html = markup()
    expect(html).toContain('aria-label="Trending now, 3 titles"')
    expect(html).toContain('role="group"')
    expect(html).toContain('tabindex="0"')
    // The keyboard outline is the rail's own, on the accent colour.
    expect(html).toContain('focus-visible:outline-2')
    // A fresh strip is assumed to be at both ends until it is measured, so it shows no arrows.
    expect(html).not.toContain('Scroll left')
    expect(html).not.toContain('Scroll right')
  })

  it('names a strip of chips by what its children are', () => {
    expect(markup({ label: 'Genres', noun: 'genres', gap: 'gap-1.5' })).toContain(
      'aria-label="Genres, 3 genres"'
    )
  })

  it('carries the hover values as CSS variables, live from RAIL_FEEL', () => {
    const html = markup()
    expect(html).toContain(`--rail-hover-scale:${RAIL_FEEL.hoverScale}`)
    expect(html).toContain(`--rail-hover-ms:${RAIL_FEEL.hoverMs}ms`)
    // The dev panel patches RAIL_FEEL; the next render must use the new numbers, not a snapshot.
    setRailFeel({ hoverScale: 1.2, hoverMs: 90 })
    try {
      const tuned = markup()
      expect(tuned).toContain('--rail-hover-scale:1.2')
      expect(tuned).toContain('--rail-hover-ms:90ms')
    } finally {
      resetRailFeel()
    }
    expect(markup()).toContain(`--rail-hover-scale:${RAIL_FEEL.hoverScale}`)
  })

  it('snaps card strips and leaves chip strips free', () => {
    expect(markup({ snap: true })).toContain('snap-x snap-mandatory')
    expect(markup()).not.toContain('snap-mandatory')
  })

  it('is a grab target that cannot start a native drag or a text selection', () => {
    const html = markup()
    expect(html).toContain('cursor-grab')
    expect(html).toContain('select-none')
    expect(html).toContain('active:cursor-grabbing')
    // The scrollbar is hidden: the rail is the control, not a browser scrollbar.
    expect(html).toContain('[scrollbar-width:none]')
  })
})
