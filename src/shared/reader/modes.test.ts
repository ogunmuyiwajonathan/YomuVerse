import { describe, expect, it } from 'vitest'

import {
  DEFAULT_VIEW,
  actionForSide,
  isStripMode,
  navigationFor,
  optionForView,
  pageAfter,
  smartDefaultView,
  viewForOption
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

describe('smart default from genres (FR-RDR-41)', () => {
  it('opens Manhwa, Manhua and Webtoon titles as a vertical strip', () => {
    for (const genre of ['Manhwa', 'manhua', 'WEBTOON']) {
      expect(smartDefaultView([genre, 'Action'])).toEqual(viewForOption('strip'))
    }
  })

  it('opens every other tagged title as paged right-to-left', () => {
    expect(smartDefaultView(['Action', 'Fantasy'])).toEqual(viewForOption('paged-rtl'))
  })

  it('returns null when the genres are unknown, so the global saved view applies', () => {
    expect(smartDefaultView(null)).toBeNull()
    expect(smartDefaultView([])).toBeNull()
  })

  it('documented fallback is paged right-to-left', () => {
    expect(DEFAULT_VIEW).toEqual(viewForOption('paged-rtl'))
  })
})

describe('direction-aware controls', () => {
  it('turns forward on the right in LTR and on the left in RTL', () => {
    expect(actionForSide('right', 'ltr')).toBe('next')
    expect(actionForSide('left', 'ltr')).toBe('prev')
    expect(actionForSide('left', 'rtl')).toBe('next')
    expect(actionForSide('right', 'rtl')).toBe('prev')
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
