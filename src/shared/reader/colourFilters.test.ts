import { describe, expect, it } from 'vitest'

import {
  COLOUR_FILTERS,
  COLOUR_FILTER_DEFAULT,
  clampColourFilter,
  colourFilterCss
} from './colourFilters'

describe('reader colour filters (FR-RDR-46)', () => {
  it('defaults to an untouched page', () => {
    expect(COLOUR_FILTER_DEFAULT).toBe('none')
    expect(clampColourFilter(undefined)).toBe('none')
    expect(colourFilterCss('none')).toBeUndefined()
  })

  it('offers none, gray, invert and night', () => {
    expect(COLOUR_FILTERS).toEqual(['none', 'gray', 'invert', 'night'])
    expect(COLOUR_FILTERS.map((value) => clampColourFilter(value))).toEqual([...COLOUR_FILTERS])
  })

  it('paints grayscale as a full monochrome filter', () => {
    expect(colourFilterCss('gray')).toBe('grayscale(1)')
  })

  it('keeps the hues of a colour spread when inverting', () => {
    // invert alone turns art into a photo negative; the 180deg hue rotation puts the colours back.
    expect(colourFilterCss('invert')).toBe('invert(1) hue-rotate(180deg)')
  })

  it('warms and dims the page for night reading', () => {
    const css = colourFilterCss('night') ?? ''
    expect(css).toContain('sepia(')
    expect(css).toContain('brightness(')
    // The page must not come out brighter than the one the site sent.
    const brightness = Number(/brightness\(([\d.]+)\)/.exec(css)?.[1])
    expect(brightness).toBeLessThan(1)
  })

  it('falls back to none for a hand-edited or unknown value', () => {
    expect(clampColourFilter('sepia')).toBe('none')
    expect(clampColourFilter('')).toBe('none')
    expect(clampColourFilter(null)).toBe('none')
    expect(clampColourFilter(42)).toBe('none')
    expect(clampColourFilter({ filter: 'gray' })).toBe('none')
  })

  it('matches on the whole value, not a prefix', () => {
    // 'grayscale' starts with 'gray'; a prefix check would accept it and paint nothing.
    expect(clampColourFilter('grayscale')).toBe('none')
    expect(clampColourFilter('INVERT')).toBe('none')
  })

  it('never returns a filter for a value it did not accept', () => {
    for (const value of ['grey', 'dark', 'warm', 0, false, [], undefined]) {
      expect(colourFilterCss(value)).toBeUndefined()
    }
  })
})
