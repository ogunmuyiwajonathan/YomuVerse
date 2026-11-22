import { describe, expect, it } from 'vitest'

import {
  clampRatio,
  historyProgressLabel,
  pageCount,
  ratioLabel,
  ratioToScrollTop,
  restorePage,
  scrollTopToRatio
} from './readerProgress'

describe('clampRatio', () => {
  it('keeps values inside 0..1 and rejects junk', () => {
    expect(clampRatio(0.42)).toBe(0.42)
    expect(clampRatio(-3)).toBe(0)
    expect(clampRatio(9)).toBe(1)
    expect(clampRatio(Number.NaN)).toBe(0)
    expect(clampRatio(Number.POSITIVE_INFINITY)).toBe(1)
  })
})

describe('ratioToScrollTop / scrollTopToRatio', () => {
  const scrollHeight = 5000
  const clientHeight = 800

  it('maps the ends exactly', () => {
    expect(ratioToScrollTop(0, scrollHeight, clientHeight)).toBe(0)
    expect(ratioToScrollTop(1, scrollHeight, clientHeight)).toBe(4200)
    expect(scrollTopToRatio(0, scrollHeight, clientHeight)).toBe(0)
    expect(scrollTopToRatio(4200, scrollHeight, clientHeight)).toBe(1)
  })

  it('round trips every tenth', () => {
    for (let step = 0; step <= 10; step++) {
      const ratio = step / 10
      const top = ratioToScrollTop(ratio, scrollHeight, clientHeight)
      expect(scrollTopToRatio(top, scrollHeight, clientHeight)).toBeCloseTo(ratio, 3)
    }
  })

  it('is zero when the container does not scroll', () => {
    expect(scrollTopToRatio(50, 800, 800)).toBe(0)
    expect(ratioToScrollTop(0.5, 800, 800)).toBe(0)
  })
})

describe('pages mode maths', () => {
  it('counts a partly filled last page instead of dropping it', () => {
    expect(pageCount(6400, 1280)).toBe(5)
    expect(pageCount(8280, 1280)).toBe(7)
    expect(pageCount(1280, 1280)).toBe(1)
    expect(pageCount(1270, 1280)).toBe(1)
    // Junk never yields zero or a fraction.
    expect(pageCount(Number.NaN, 1280)).toBe(1)
    expect(pageCount(4000, 0)).toBe(1)
  })

  it('restores the paragraph page when the paragraph starts inside one page', () => {
    expect(restorePage(3, false, 1, 7)).toBe(3)
    // A missing paragraph anchor falls back to the ratio.
    expect(restorePage(null, false, 4, 7)).toBe(4)
  })

  it('uses the ratio when the paragraph spans pages, and clamps to the last page', () => {
    // One-paragraph chapters repeat the same first paragraph on every page.
    expect(restorePage(0, true, 5, 7)).toBe(5)
    // A negative paragraph never escapes the first page.
    expect(restorePage(-2, false, 99, 7)).toBe(0)
    expect(restorePage(99, false, 0, 7)).toBe(6)
    expect(restorePage(2, false, 0, 0)).toBe(0)
  })
})

describe('labels', () => {
  it('formats ratios as whole percents', () => {
    expect(ratioLabel(0)).toBe('0%')
    expect(ratioLabel(0.376)).toBe('38%')
    expect(ratioLabel(1)).toBe('100%')
  })

  it('prefers the ratio, falls back to the legacy page label, then to "Just started"', () => {
    expect(historyProgressLabel(0.44)).toBe('44%')
    expect(historyProgressLabel(0, 3, 10)).toBe('Page 3 of 10')
    expect(historyProgressLabel(0, 0, 0)).toBe('Just started')
    // A 1-based page never exceeds the total.
    expect(historyProgressLabel(0, 99, 10)).toBe('Page 10 of 10')
  })
})
