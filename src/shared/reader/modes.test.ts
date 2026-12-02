import { describe, expect, it } from 'vitest'

import {
  DEFAULT_VIEW,
  type ReaderView,
  actionForSide,
  clickZoneFor,
  isStripMode,
  navigationFor,
  optionForView,
  pageAfter,
  perTitleKey,
  resolveSourceId,
  resolveTitleView,
  smartDefaultView,
  viewForOption,
  wheelAction
} from './modes'

describe('reader view modes (FR-RDR-07)', () => {
  it('maps each of the four options to its settings pair', () => {
    expect(viewForOption('paged-ltr')).toEqual({ mode: 'paged', direction: 'ltr', stripGaps: false })
    expect(viewForOption('paged-rtl')).toEqual({ mode: 'paged', direction: 'rtl', stripGaps: false })
    expect(viewForOption('strip')).toEqual({ mode: 'webtoon', direction: 'ltr', stripGaps: false })
    expect(viewForOption('strip-gaps')).toEqual({ mode: 'webtoon', direction: 'ltr', stripGaps: true })
  })

  it('round-trips every option', () => {
    for (const option of ['paged-ltr', 'paged-rtl', 'strip', 'strip-gaps'] as const) {
      expect(optionForView(viewForOption(option))).toBe(option)
    }
  })

  it('knows which modes are strips', () => {
    expect(isStripMode(viewForOption('strip'))).toBe(true)
    expect(isStripMode(viewForOption('strip-gaps'))).toBe(true)
    expect(isStripMode(viewForOption('paged-ltr'))).toBe(false)
  })
})

describe('source id resolution (FR-RDR-35)', () => {
  it('keeps the key a title was saved under when the route has no source id', () => {
    // A reload or a bare `/read/242` arrives with no router state; the title's own source id has to
    // win over the empty placeholder or the saved view is looked up under `:242` and lost.
    expect(resolveSourceId('', 'Manga Demon (EN)')).toBe('Manga Demon (EN)')
    expect(resolveSourceId('', '', 'Manga Demon (EN)')).toBe('Manga Demon (EN)')
  })

  it('prefers the route, then the title, then the saved progress', () => {
    expect(resolveSourceId('route', 'detail', 'progress')).toBe('route')
    expect(resolveSourceId('', 'detail', 'progress')).toBe('detail')
    expect(resolveSourceId('', '', 'progress')).toBe('progress')
  })

  it('returns the empty id when nothing is known, so a deep link still has a stable key', () => {
    expect(resolveSourceId()).toBe('')
    expect(resolveSourceId('', null, undefined)).toBe('')
  })
})

describe('smart default from genres (FR-RDR-41)', () => {
  it('opens Manhwa, Manhua and Webtoon titles as a vertical strip', () => {
    for (const genre of ['Manhwa', 'manhua', 'WEBTOON']) {
      expect(smartDefaultView([genre, 'Action'])).toEqual(viewForOption('strip'))
    }
  })

  it('returns null for every other genre so the global view applies', () => {
    expect(smartDefaultView(['Action', 'Fantasy'])).toBeNull()
  })

  it('returns null when the genres are unknown, so the global saved view applies', () => {
    expect(smartDefaultView(null)).toBeNull()
    expect(smartDefaultView([])).toBeNull()
  })

  it('documented fallback is the long strip', () => {
    expect(DEFAULT_VIEW).toEqual(viewForOption('strip'))
  })
})

describe('per-title view (FR-RDR-35 / FR-RDR-41)', () => {
  const global = viewForOption('paged-ltr')

  it('keys a title by source id and manga id, empty source included', () => {
    expect(perTitleKey('', 739)).toBe(':739')
    expect(perTitleKey('mangadex', 739)).toBe('mangadex:739')
  })

  it('keeps the saved per-title choice over the genre default', () => {
    expect(resolveTitleView(viewForOption('strip'), ['Manhwa'], global)).toEqual({
      view: viewForOption('strip'),
      source: 'saved'
    })
    expect(resolveTitleView(viewForOption('paged-ltr'), ['Manga'], global).source).toBe('saved')
  })

  it('applies the genre default when the title has no saved choice', () => {
    expect(resolveTitleView(undefined, ['Manhwa'], global)).toEqual({
      view: viewForOption('strip'),
      source: 'smart'
    })
    expect(resolveTitleView(null, ['Action'], global)).toEqual({
      view: global,
      source: 'global'
    })
  })

  it('falls back to the global view when the genres are unknown', () => {
    expect(resolveTitleView(undefined, null, global)).toEqual({ view: global, source: 'global' })
    expect(resolveTitleView(undefined, [], global).source).toBe('global')
  })

  it('does not resurrect the saved choice after reset (the old no-op bug)', () => {
    const perTitle: Record<string, ReaderView> = {
      'mangadex:739': viewForOption('paged-ltr')
    }
    const genres = ['Manhwa']
    expect(resolveTitleView(perTitle['mangadex:739'], genres, global).source).toBe('saved')

    delete perTitle['mangadex:739']
    expect(resolveTitleView(perTitle['mangadex:739'], genres, global)).toEqual({
      view: viewForOption('strip'),
      source: 'smart'
    })
  })

  it('keeps one title’s saved choice out of the global default', () => {
    const saved = viewForOption('strip')
    expect(resolveTitleView(saved, ['Action'], global).source).toBe('saved')
    // A different, untagged title still gets the global default.
    expect(resolveTitleView(undefined, null, global).view).toBe(global)
    // A different, tagged title also keeps the global view unless its genre is a strip genre.
    expect(resolveTitleView(undefined, ['Action'], global).source).toBe('global')
  })
})

describe('direction-aware controls', () => {
  it('splits the page into thirds for click zones (FR-RDR-42)', () => {
    expect(clickZoneFor(0)).toBe('left')
    expect(clickZoneFor(0.2)).toBe('left')
    expect(clickZoneFor(1 / 3)).toBe('middle')
    expect(clickZoneFor(0.5)).toBe('middle')
    expect(clickZoneFor(2 / 3)).toBe('middle')
    expect(clickZoneFor(0.8)).toBe('right')
    expect(clickZoneFor(1)).toBe('right')
    expect(clickZoneFor(Number.NaN)).toBe('middle')
  })

  it('turns forward on the right in LTR and on the left in RTL', () => {
    expect(actionForSide('right', 'ltr')).toBe('next')
    expect(actionForSide('left', 'ltr')).toBe('prev')
    expect(actionForSide('left', 'rtl')).toBe('next')
    expect(actionForSide('right', 'rtl')).toBe('prev')
  })

  it('maps one wheel gesture to one page in both directions', () => {
    // A vertical wheel always reads down = forward, whatever the page direction.
    expect(wheelAction({ deltaX: 0, deltaY: 120, direction: 'ltr' })).toBe('next')
    expect(wheelAction({ deltaX: 0, deltaY: 120, direction: 'rtl' })).toBe('next')
    expect(wheelAction({ deltaX: 0, deltaY: -120, direction: 'rtl' })).toBe('previous')
    // A sideways wheel follows the reading direction.
    expect(wheelAction({ deltaX: 90, deltaY: 0, direction: 'ltr' })).toBe('next')
    expect(wheelAction({ deltaX: 90, deltaY: 0, direction: 'rtl' })).toBe('previous')
    expect(wheelAction({ deltaX: -90, deltaY: 0, direction: 'rtl' })).toBe('next')
    // The dominant axis wins on a diagonal.
    expect(wheelAction({ deltaX: 40, deltaY: 90, direction: 'rtl' })).toBe('next')
    expect(wheelAction({ deltaX: 90, deltaY: 40, direction: 'rtl' })).toBe('previous')
    expect(wheelAction({ deltaX: 0, deltaY: 0, direction: 'ltr' })).toBeNull()
    expect(wheelAction({ deltaX: Number.NaN, deltaY: 10, direction: 'ltr' })).toBeNull()
  })

  it('clamps page movement at both ends', () => {
    expect(pageAfter(1, 19, 'prev')).toBe(1)
    expect(pageAfter(1, 19, 'next')).toBe(2)
    expect(pageAfter(19, 19, 'next')).toBe(19)
  })

  it('labels the visible arrows by action in every view', () => {
    expect(navigationFor(viewForOption('paged-ltr'))).toEqual({
      left: 'previous',
      right: 'next'
    })
    expect(navigationFor(viewForOption('paged-rtl'))).toEqual({
      left: 'next',
      right: 'previous'
    })
    expect(navigationFor(viewForOption('strip'))).toEqual({
      left: 'previous',
      right: 'next'
    })
    expect(navigationFor(viewForOption('strip-gaps'))).toEqual({
      left: 'previous',
      right: 'next'
    })
  })
})
