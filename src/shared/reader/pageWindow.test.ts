import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PRELOAD_PAGES,
  MAX_PRELOAD_PAGES,
  MIN_PRELOAD_PAGES,
  clampPreloadPages,
  clampToSpan,
  planPageWindow,
  type PageSpan
} from '@shared/reader/pageWindow'

/** Ten pages, 1000 px each, in reading order: page 1 occupies 0..1000, page 10 9000..10000. */
const PAGES: PageSpan[] = Array.from({ length: 10 }, (_, i) => ({
  index: i + 1,
  start: i * 1000,
  end: (i + 1) * 1000
}))

describe('clampToSpan — paged turn is the only way forward', () => {
  const page2 = PAGES[1]!

  it('pins a page that fits the viewport at its own start', () => {
    expect(clampToSpan(page2, 1400, 2000)).toBe(1000)
    expect(clampToSpan(page2, 0, 2000)).toBe(1000)
  })

  it('allows panning inside a tall page but not into the next one', () => {
    expect(clampToSpan(page2, 1400, 400)).toBe(1400)
    expect(clampToSpan(page2, 1900, 400)).toBe(1600) // page 2 ends at 2000
    expect(clampToSpan(page2, 500, 400)).toBe(1000) // cannot pan above page 2
  })

  it('tolerates a zero viewport', () => {
    expect(clampToSpan(page2, 500, 0)).toBe(500)
  })
})

describe('preload clamp (FR-RDR-23)', () => {
  it('clamps a stale value instead of throwing', () => {
    expect(clampPreloadPages(0)).toBe(MIN_PRELOAD_PAGES)
    expect(clampPreloadPages(7)).toBe(MAX_PRELOAD_PAGES)
    expect(clampPreloadPages(Number.NaN)).toBe(DEFAULT_PRELOAD_PAGES)
    expect(clampPreloadPages(undefined)).toBe(DEFAULT_PRELOAD_PAGES)
  })
})

describe('decoded-image window (FR-RDR-23, D-49)', () => {
  it('keeps the visible page, one behind and three ahead by default', () => {
    // Viewport sits inside page 5.
    const plan = planPageWindow(PAGES, 4200, 4800)
    expect(plan.visible).toEqual([5])
    expect(plan.keep).toEqual([4, 5, 6, 7, 8])
    expect(plan.preload).toEqual([6, 7, 8])
    // Nothing in `decoded`, so nothing to release.
    expect(plan.release).toEqual([])
  })

  it('handles a viewport that spans two pages', () => {
    const plan = planPageWindow(PAGES, 3900, 4900)
    expect(plan.visible).toEqual([4, 5])
    expect(plan.keep).toEqual([3, 4, 5, 6, 7, 8])
    // Preload counts from the END of the visible range, so the page behind is not "preloaded".
    expect(plan.preload).toEqual([6, 7, 8])
  })

  it('releases exactly the decoded pages that fell outside the window', () => {
    // Pages 1 and 2 are decoded far above the viewport; 5 is on screen.
    const plan = planPageWindow(PAGES, 4200, 4800, {}, [1, 2, 5])
    expect(plan.release).toEqual([1, 2])
    // Applying the plan and re-planning must be stable (no release loop).
    const settled = planPageWindow(PAGES, 4200, 4800, {}, plan.keep)
    expect(settled.release).toEqual([])
    expect(settled.keep).toEqual(plan.keep)
  })

  it('never preloads past the last page', () => {
    const plan = planPageWindow(PAGES, 9500, 10_000)
    expect(plan.visible).toEqual([10])
    expect(plan.keep).toEqual([9, 10])
    expect(plan.preload).toEqual([])
  })

  it('never keeps a page before the first one', () => {
    const plan = planPageWindow(PAGES, 0, 1000)
    expect(plan.visible).toEqual([1])
    expect(plan.keep).toEqual([1, 2, 3, 4])
    expect(plan.preload).toEqual([2, 3, 4])
  })

  it('honours a configurable preload of 1..6 pages (FR-RDR-23)', () => {
    expect(planPageWindow(PAGES, 4200, 4800, { preloadPages: 1 }).keep).toEqual([4, 5, 6])
    expect(planPageWindow(PAGES, 4200, 4800, { preloadPages: 6 }).preload).toEqual([6, 7, 8, 9, 10])
    // Out-of-range input is clamped instead of throwing: 0 -> 1, 99 -> 6.
    expect(planPageWindow(PAGES, 4200, 4800, { preloadPages: 0 }).preload).toEqual([
      PAGES[5].index
    ])
    // 99 clamps to 6: from page 1 that is pages 2..7, exactly MAX_PRELOAD_PAGES.
    expect(planPageWindow(PAGES, 200, 800, { preloadPages: 99 }).preload).toEqual([
      2, 3, 4, 5, 6, 7
    ])
    expect(planPageWindow(PAGES, 200, 800, { preloadPages: 99 }).preload).toHaveLength(
      MAX_PRELOAD_PAGES
    )
    expect(DEFAULT_PRELOAD_PAGES).toBe(3)
    expect(MIN_PRELOAD_PAGES).toBe(1)
  })

  it('can keep no page behind the viewport when asked', () => {
    expect(planPageWindow(PAGES, 4200, 4800, { keepBehindPages: 0 }).keep).toEqual([5, 6, 7, 8])
  })

  it('keeps the nearest page when the viewport sits in a gap between pages', () => {
    // Paged mode has spacers: page 1 ends at 1000, page 2 starts at 1100.
    const spaced: PageSpan[] = [
      { index: 1, start: 0, end: 1000 },
      { index: 2, start: 1100, end: 2100 },
      { index: 3, start: 2200, end: 3200 }
    ]
    const plan = planPageWindow(spaced, 1020, 1080)
    expect(plan.visible).toEqual([1])
    // ...and the window still reaches forward, so the next page is warm.
    expect(plan.preload).toEqual([2, 3])
  })

  it('is safe on an empty chapter and on a viewport before the first page', () => {
    expect(planPageWindow([], 0, 500)).toEqual({ visible: [], keep: [], preload: [], release: [] })
    const before = planPageWindow(PAGES, -200, -100)
    expect(before.visible).toEqual([1])
    expect(before.release).toEqual([])
  })

  it('treats a reversed viewport (RTL drag) the same as a forward one', () => {
    expect(planPageWindow(PAGES, 4800, 4200)).toEqual(planPageWindow(PAGES, 4200, 4800))
  })
})
