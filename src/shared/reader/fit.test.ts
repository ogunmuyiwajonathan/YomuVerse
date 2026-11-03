import { describe, expect, it } from 'vitest'

import { MAX_ZOOM, MIN_ZOOM, ZOOM_STEPS, clampZoom, nextZoom } from './fit'

describe('zoom ceiling (FR-RDR-04)', () => {
  it('tops out at 200 %', () => {
    expect(MAX_ZOOM).toBe(2)
    expect(ZOOM_STEPS[ZOOM_STEPS.length - 1]).toBe(2)
  })

  it('keeps the lower steps, with 1 still meaning the fit itself', () => {
    expect(ZOOM_STEPS).toContain(0.5)
    expect(ZOOM_STEPS).toContain(1)
    expect(ZOOM_STEPS).toContain(1.5)
    expect(MIN_ZOOM).toBe(0.5)
  })

  it('stays at 200 % when stepping up from the ceiling', () => {
    expect(nextZoom(2, 1)).toBe(2)
  })

  it('clamps a stale out-of-range value to 200 %, never throws', () => {
    expect(clampZoom(4)).toBe(2)
    expect(clampZoom(3.5)).toBe(2)
    expect(clampZoom(Number.NaN)).toBe(1)
  })

  it('still steps all the way down to 50 %', () => {
    expect(nextZoom(2, -1)).toBe(1.5)
    expect(nextZoom(0.5, -1)).toBe(0.5)
    let walked: number = MAX_ZOOM
    for (let i = 0; i < ZOOM_STEPS.length; i += 1) walked = nextZoom(walked, -1)
    expect(walked).toBe(0.5)
  })
})
