import { describe, expect, it } from 'vitest'

import {
  MAX_ZOOM,
  MIN_ZOOM,
  ZOOM_STEPS,
  captureScrollAnchor,
  clampZoom,
  nextZoom,
  pagedSize,
  scrollForAnchor,
  stripColumnWidth,
  stripPageSize,
  type AnchorSpan
} from './fit'

describe('zoom ceiling (FR-RDR-04)', () => {
  it('tops out at 200 %, so a page can be enlarged past its fit', () => {
    expect(MAX_ZOOM).toBe(2)
    expect(ZOOM_STEPS[ZOOM_STEPS.length - 1]).toBe(2)
  })

  it('keeps the lower steps, with 1 still meaning the fit itself', () => {
    expect(ZOOM_STEPS).toContain(0.5)
    expect(ZOOM_STEPS).toContain(0.67)
    expect(ZOOM_STEPS).toContain(0.8)
    expect(ZOOM_STEPS).toContain(1)
    expect(MIN_ZOOM).toBe(0.5)
  })

  it('steps up through the new half steps to 200 %', () => {
    expect(nextZoom(1, 1)).toBe(1.25)
    expect(nextZoom(1.25, 1)).toBe(1.5)
    expect(nextZoom(1.5, 1)).toBe(1.75)
    expect(nextZoom(1.75, 1)).toBe(2)
    expect(nextZoom(2, 1)).toBe(2)
  })

  it('clamps a stale out-of-range value to 200 %, never throws', () => {
    expect(clampZoom(4)).toBe(2)
    expect(clampZoom(2.5)).toBe(2)
    expect(clampZoom(Number.NaN)).toBe(1)
  })

  it('still steps all the way down to 50 %', () => {
    expect(nextZoom(1, -1)).toBe(0.8)
    expect(nextZoom(0.5, -1)).toBe(0.5)
    let walked: number = MAX_ZOOM
    for (let i = 0; i < ZOOM_STEPS.length; i += 1) walked = nextZoom(walked, -1)
    expect(walked).toBe(0.5)
  })
})

describe('balanced strip widths (FR-RDR-04)', () => {
  const page = { width: 940, height: 1929 }
  const viewport = { width: 1270, height: 656 }

  it('draws a narrow scan and a wide scan at the same column width', () => {
    const narrow = stripPageSize({ width: 700, height: 1200 }, 1000, 1)
    const wide = stripPageSize({ width: 1600, height: 2400 }, 1000, 1)
    expect(narrow.width).toBe(1000)
    expect(wide.width).toBe(1000)
    expect(narrow.height).toBe(1714)
    expect(wide.height).toBe(1500)
  })

  it('keeps the shared width when zooming past 100 %', () => {
    const scan = { width: 800, height: 1200 }
    expect(stripPageSize(scan, 1000, 2)).toEqual({ width: 2000, height: 3000 })
  })

  it('lets fit choose the shared column, so the three fits differ', () => {
    const width = stripColumnWidth({ fit: 'width', page, viewport, cap: 1270 })
    const height = stripColumnWidth({ fit: 'height', page, viewport, cap: 1270 })
    const original = stripColumnWidth({ fit: 'original', page, viewport, cap: 1270 })
    expect(width).toBe(1270)
    expect(height).toBe(Math.round((940 * 656) / 1929))
    expect(original).toBe(940)
    expect(new Set([width, height, original]).size).toBe(3)
  })

  it('never lets the fit column exceed the page cap', () => {
    const short = { width: 1600, height: 600 }
    expect(stripColumnWidth({ fit: 'height', page: short, viewport, cap: 1270 })).toBe(1270)
    expect(stripColumnWidth({ fit: 'original', page: short, viewport, cap: 1270 })).toBe(1270)
  })
})

describe('paged fit (FR-RDR-04)', () => {
  const viewport = { width: 1000, height: 500 }
  const page = { width: 800, height: 1000 }

  it('fills the width for Width, contains for Height, keeps pixels for 1:1', () => {
    const width = pagedSize({ fit: 'width', zoom: 1, page, viewport })
    const height = pagedSize({ fit: 'height', zoom: 1, page, viewport })
    const original = pagedSize({ fit: 'original', zoom: 1, page, viewport })
    expect(width).toEqual({ width: 1000, height: 1250 })
    expect(height).toEqual({ width: 400, height: 500 })
    expect(original).toEqual({ width: 800, height: 1000 })
    expect(new Set([width.width, height.width, original.width]).size).toBe(3)
  })

  it('multiplies the chosen fit by zoom', () => {
    expect(pagedSize({ fit: 'height', zoom: 2, page, viewport })).toEqual({
      width: 800,
      height: 1000
    })
  })
})

describe('resize anchoring (FR-RDR-23)', () => {
  const wide: AnchorSpan[] = [
    { index: 1, start: 0, end: 1000 },
    { index: 2, start: 1000, end: 2000 },
    { index: 3, start: 2000, end: 3000 }
  ]
  const narrow: AnchorSpan[] = [
    { index: 1, start: 0, end: 1500 },
    { index: 2, start: 1500, end: 3000 },
    { index: 3, start: 3000, end: 4500 }
  ]

  it('keeps the page and fraction when the window gets narrower', () => {
    const anchor = captureScrollAnchor(wide, 1500)
    expect(anchor).toEqual({ page: 2, fraction: 0.5 })
    expect(scrollForAnchor(narrow, anchor)).toBe(2250)
  })

  it('clamps a stale fraction instead of overshooting the page', () => {
    expect(scrollForAnchor(narrow, { page: 2, fraction: 4 })).toBe(3000)
    expect(scrollForAnchor(narrow, { page: 9, fraction: 0.5 })).toBe(0)
  })
})
