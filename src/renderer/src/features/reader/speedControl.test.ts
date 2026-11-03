import { describe, expect, it } from 'vitest'

import { speedFromSliderInput, speedPercent } from './speedControl'

describe('reader speed control (FR-RDR-11)', () => {
  it('reads a slider position as a step', () => {
    expect(speedFromSliderInput('7', 3)).toBe(7)
  })

  it('keeps the current step when the input reports nothing', () => {
    expect(speedFromSliderInput('', 6)).toBe(6)
    expect(speedFromSliderInput('   ', 6)).toBe(6)
    expect(speedFromSliderInput('fast', 6)).toBe(6)
  })

  it('clamps a position outside 1..10 instead of throwing', () => {
    expect(speedFromSliderInput('0', 4)).toBe(1)
    expect(speedFromSliderInput('99', 4)).toBe(10)
    expect(speedFromSliderInput('4.6', 4)).toBe(5)
  })
})

describe('speed as a percentage (FR-RDR-11)', () => {
  it('maps the Fast cap to 100 and half of it to 50', () => {
    expect(speedPercent(800, 800)).toBe(100)
    expect(speedPercent(400, 800)).toBe(50)
  })

  it('keeps the slow end visible instead of reading 0%', () => {
    expect(speedPercent(30, 800)).toBe(4)
    expect(speedPercent(1, 800)).toBe(1)
  })

  it('never goes past 100 or below 1 for a real speed', () => {
    expect(speedPercent(1200, 800)).toBe(100)
  })

  it('returns 0 for nonsense instead of NaN', () => {
    expect(speedPercent(Number.NaN, 800)).toBe(0)
    expect(speedPercent(400, 0)).toBe(0)
  })
})
