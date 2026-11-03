import { describe, expect, it } from 'vitest'

import { speedFromSliderInput } from './speedControl'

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
