import { describe, expect, it } from 'vitest'

import { GLOW_BASE_OPACITY, glowStrength, meanLuminance } from './glow.js'

/** Build `count` RGBA pixels of one colour, the shape `getImageData().data` hands back. */
function pixels(count: number, red: number, green: number, blue: number): number[] {
  const data: number[] = []
  for (let i = 0; i < count; i += 1) data.push(red, green, blue, 255)
  return data
}

describe('glowStrength', () => {
  it('keeps the full glow on a black cover and halves it on a white one', () => {
    expect(glowStrength(0)).toBeCloseTo(1, 5)
    expect(glowStrength(255)).toBeCloseTo(0.5, 5)
  })

  it('gets quieter as the cover gets brighter', () => {
    const values = [0, 64, 128, 192, 255].map((luma) => glowStrength(luma))
    for (let i = 1; i < values.length; i += 1) {
      expect(values[i]).toBeLessThan(values[i - 1] ?? 0)
    }
  })

  it('clamps out-of-range and non-finite input instead of propagating it', () => {
    expect(glowStrength(-40)).toBeCloseTo(1, 5)
    expect(glowStrength(900)).toBeCloseTo(0.5, 5)
    // A failed pixel read must not turn into NaN opacity, which silently hides the layer.
    expect(glowStrength(Number.NaN)).toBeCloseTo(glowStrength(128), 5)
    expect(glowStrength(Number.POSITIVE_INFINITY)).toBeCloseTo(glowStrength(128), 5)
  })

  it('leaves the tuned base opacity at a subtle value', () => {
    expect(GLOW_BASE_OPACITY).toBeGreaterThan(0.2)
    expect(GLOW_BASE_OPACITY).toBeLessThan(0.45)
  })
})

describe('meanLuminance', () => {
  it('reads pure black as 0 and pure white as 255', () => {
    expect(meanLuminance(pixels(64, 0, 0, 0))).toBe(0)
    expect(meanLuminance(pixels(64, 255, 255, 255))).toBeCloseTo(255, 5)
  })

  it('weights green above red and red above blue (Rec. 709)', () => {
    const red = meanLuminance(pixels(16, 255, 0, 0))
    const green = meanLuminance(pixels(16, 0, 255, 0))
    const blue = meanLuminance(pixels(16, 0, 0, 255))

    expect(red).toBeCloseTo(54.2, 1)
    expect(green).toBeGreaterThan(red)
    expect(red).toBeGreaterThan(blue)
  })

  it('averages a mixed buffer rather than sampling only the first pixel', () => {
    const data = [...pixels(1, 0, 0, 0), ...pixels(1, 255, 255, 255)]
    expect(meanLuminance(data)).toBeCloseTo(127.5, 5)
  })

  it('ignores a trailing partial pixel and answers mid-tone for an empty buffer', () => {
    expect(meanLuminance([255, 255, 255])).toBe(128)
    expect(meanLuminance([])).toBe(128)
  })
})
