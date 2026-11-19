/**
 * Reader save/resume math (FR-NOV-05): the page a chapter saves must be the
 * page resume restores — the two used to use different formulas.
 * Pure functions, no DOM.
 */
import { describe, expect, it } from 'vitest'
import { pageFromScroll, pageTotal, scrollTopForPage } from './readerProgress'

describe('pageTotal', () => {
  it('counts one page per viewport plus the remainder', () => {
    // 4500px of scroll / 500px viewport = 9 screens + the first = 10 pages.
    expect(pageTotal(5000, 500)).toBe(10)
  })

  it('is at least 1 page even for content shorter than the viewport', () => {
    expect(pageTotal(300, 500)).toBe(1)
    expect(pageTotal(500, 500)).toBe(1)
  })

  it('degrades to 1 page on degenerate measurements', () => {
    expect(pageTotal(0, 0)).toBe(1)
    expect(pageTotal(Number.NaN, 500)).toBe(1)
  })
})

describe('pageFromScroll', () => {
  it('reports page 1 at the top and the last page at the bottom', () => {
    const total = pageTotal(5000, 500)
    expect(pageFromScroll(0, 5000, 500, total)).toBe(1)
    expect(pageFromScroll(4500, 5000, 500, total)).toBe(total)
  })

  it('clamps out-of-range scroll positions', () => {
    expect(pageFromScroll(-100, 5000, 500, 10)).toBe(1)
    expect(pageFromScroll(99999, 5000, 500, 10)).toBe(10)
  })

  it('reports page 1 when nothing is scrollable', () => {
    expect(pageFromScroll(0, 400, 400, 1)).toBe(1)
  })
})

describe('save → resume round trip', () => {
  it('restores exactly the page that was saved', () => {
    const scrollHeight = 12_345
    const clientHeight = 600
    const total = pageTotal(scrollHeight, clientHeight)
    for (let page = 1; page <= total; page += 1) {
      const scrollTop = scrollTopForPage(page, total, scrollHeight, clientHeight)
      expect(pageFromScroll(scrollTop, scrollHeight, clientHeight, total)).toBe(page)
    }
  })

  it('maps page 1 to the very top and the last page to the very bottom', () => {
    expect(scrollTopForPage(1, 10, 5000, 500)).toBe(0)
    expect(scrollTopForPage(10, 10, 5000, 500)).toBe(4500)
  })

  it('clamps pages outside [1, total] before converting', () => {
    expect(scrollTopForPage(0, 10, 5000, 500)).toBe(0)
    expect(scrollTopForPage(99, 10, 5000, 500)).toBe(4500)
  })

  it('returns 0 for non-scrollable content', () => {
    expect(scrollTopForPage(5, 5, 400, 400)).toBe(0)
  })
})
