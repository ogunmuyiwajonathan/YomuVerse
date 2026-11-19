import { describe, expect, it } from 'vitest'

import {
  CHROME_BASE_FILL,
  CONTROLS_ALPHA_DEFAULT,
  CONTROLS_ALPHA_STEPS,
  clampControlsAlpha,
  controlsBlurPx,
  controlsBorderAlpha,
  controlsFill,
  controlsFillPercent
} from './controlsAlpha'

describe('reader controls transparency (FR-RDR-52)', () => {
  it('defaults to the shipped look', () => {
    expect(CONTROLS_ALPHA_DEFAULT).toBe(100)
    expect(clampControlsAlpha(100)).toBe(100)
    expect(controlsFill(100)).toBeCloseTo(0.9)
  })

  it('offers exactly four steps', () => {
    expect(CONTROLS_ALPHA_STEPS).toEqual([100, 85, 70, 50])
  })

  it('snaps to the nearest step', () => {
    expect(clampControlsAlpha(98)).toBe(100)
    expect(clampControlsAlpha(90)).toBe(85)
    expect(clampControlsAlpha(78)).toBe(85)
    expect(clampControlsAlpha(76)).toBe(70)
    expect(clampControlsAlpha(52)).toBe(50)
  })

  it('holds a saved value inside the ladder', () => {
    expect(clampControlsAlpha(0)).toBe(50)
    expect(clampControlsAlpha(400)).toBe(100)
    expect(clampControlsAlpha(-12)).toBe(50)
  })

  it('gives a tie to the more solid step, so a slider never jumps past a half step', () => {
    // 92.5 is exactly between 85 and 100.
    expect(clampControlsAlpha(92.5)).toBe(100)
    expect(clampControlsAlpha(77.5)).toBe(85)
  })

  it('falls back to the shipped look for nonsense', () => {
    expect(clampControlsAlpha(Number.NaN)).toBe(100)
    expect(clampControlsAlpha(Number.POSITIVE_INFINITY)).toBe(100)
  })

  it('paints the surface as a share of the shipped 90 % fill', () => {
    expect(CHROME_BASE_FILL).toBeCloseTo(0.9)
    expect(controlsFill(85)).toBeCloseTo(0.765)
    expect(controlsFill(70)).toBeCloseTo(0.63)
    expect(controlsFill(50)).toBeCloseTo(0.45)
  })

  it('never gets more opaque as the alpha drops', () => {
    const fills = CONTROLS_ALPHA_STEPS.map((step) => controlsFill(step))
    const sorted = [...fills].sort((a, b) => b - a)
    expect(fills).toEqual(sorted)
  })

  it('fades the border with the fill', () => {
    expect(controlsBorderAlpha(100)).toBe(1)
    expect(controlsBorderAlpha(70)).toBeCloseTo(0.7)
    expect(controlsBorderAlpha(50)).toBeCloseTo(0.5)
  })

  it('adds blur as it removes fill, which is what keeps a 50 % bar readable', () => {
    expect(controlsBlurPx(100)).toBe(8)
    expect(controlsBlurPx(85)).toBe(10)
    expect(controlsBlurPx(70)).toBe(13)
    expect(controlsBlurPx(50)).toBe(16)

    const blurs = CONTROLS_ALPHA_STEPS.map((step) => controlsBlurPx(step))
    const sorted = [...blurs].sort((a, b) => a - b)
    expect(blurs).toEqual(sorted)
  })

  it('rounds the fill to the whole percent CSS color-mix takes', () => {
    expect(controlsFillPercent(100)).toBe(90)
    expect(controlsFillPercent(50)).toBe(45)
  })

  it('snaps blur and fill together, so a stray value cannot paint half a step', () => {
    expect(controlsFill(73)).toBe(controlsFill(70))
    expect(controlsBlurPx(73)).toBe(controlsBlurPx(70))
  })
})
