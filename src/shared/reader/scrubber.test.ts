import { describe, expect, it } from 'vitest'

import type { PageSpan } from './pageWindow'
import {
  positionForSlider,
  positionFromScroll,
  scrubberLabel,
  scrollForPosition,
  sliderValue
} from './scrubber'

// Three pages of 100 px each; the viewport is not part of the mapping.
const SPANS: PageSpan[] = [
  { index: 0, start: 0, end: 100 },
  { index: 1, start: 100, end: 200 },
  { index: 2, start: 200, end: 300 }
]

describe('positionFromScroll', () => {
  it('reads the page under the top edge', () => {
    expect(positionFromScroll(SPANS, 0)).toEqual({ page: 1, fraction: 0 })
    expect(positionFromScroll(SPANS, 150)).toEqual({ page: 2, fraction: 0.5 })
    expect(positionFromScroll(SPANS, 250)).toEqual({ page: 3, fraction: 0.5 })
  })

  it('keeps the last page when the reader is past the end', () => {
    expect(positionFromScroll(SPANS, 9999).page).toBe(3)
  })

  it('returns the first page for an empty chapter', () => {
    expect(positionFromScroll([], 50)).toEqual({ page: 1, fraction: 0 })
  })
})

describe('scrollForPosition', () => {
  it('is the inverse of positionFromScroll', () => {
    const position = positionFromScroll(SPANS, 175)
    expect(scrollForPosition(SPANS, position)).toBeCloseTo(175)
  })

  it('clamps the page and the fraction', () => {
    expect(scrollForPosition(SPANS, { page: 0, fraction: 0 })).toBe(0)
    expect(scrollForPosition(SPANS, { page: 99, fraction: 1 })).toBe(300)
    expect(scrollForPosition(SPANS, { page: 2, fraction: 2 })).toBe(200)
  })
})

describe('sliderValue and positionForSlider', () => {
  it('spreads the slider across every page', () => {
    expect(sliderValue(SPANS, { page: 1, fraction: 0 })).toBe(0)
    expect(sliderValue(SPANS, { page: 2, fraction: 0 })).toBeCloseTo(1 / 3)
    expect(sliderValue(SPANS, { page: 3, fraction: 1 })).toBe(1)
  })

  it('maps a slider position back to a page and fraction', () => {
    expect(positionForSlider(SPANS, 0)).toEqual({ page: 1, fraction: 0 })
    expect(positionForSlider(SPANS, 0.5)).toEqual({ page: 2, fraction: 0.5 })
    expect(positionForSlider(SPANS, 1)).toEqual({ page: 3, fraction: 1 })
  })

  it('round-trips a wanted page through the slider', () => {
    const wanted = { page: 3, fraction: 0.25 }
    const value = sliderValue(SPANS, wanted)
    const back = positionForSlider(SPANS, value)
    expect(back.page).toBe(3)
    expect(back.fraction).toBeCloseTo(0.25)
  })

  it('labels the drag bubble', () => {
    expect(scrubberLabel(SPANS, { page: 2, fraction: 0.5 })).toBe('2 / 3')
  })
})
