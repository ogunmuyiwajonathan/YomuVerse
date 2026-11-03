import { describe, expect, it } from 'vitest'

import {
  READER_BRIGHTNESS_DEFAULT,
  clampBrightness,
  dimOpacity
} from './brightness'

describe('reader brightness (FR-RDR-06a)', () => {
  it('defaults to full brightness', () => {
    expect(READER_BRIGHTNESS_DEFAULT).toBe(100)
    expect(clampBrightness(100)).toBe(100)
  })

  it('holds the scrim inside 30..100', () => {
    expect(clampBrightness(10)).toBe(30)
    expect(clampBrightness(250)).toBe(100)
    expect(clampBrightness(57.6)).toBe(58)
  })

  it('falls back to full brightness for nonsense', () => {
    expect(clampBrightness(Number.NaN)).toBe(100)
  })

  it('turns the percentage into a scrim opacity', () => {
    expect(dimOpacity(100)).toBe(0)
    expect(dimOpacity(50)).toBeCloseTo(0.5)
    expect(dimOpacity(30)).toBeCloseTo(0.7)
    expect(dimOpacity(0)).toBeCloseTo(0.7)
  })
})
