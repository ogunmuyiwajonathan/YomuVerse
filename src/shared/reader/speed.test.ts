import { describe, expect, it } from 'vitest'

import {
  READER_SPEED_MAX_PX_PER_S,
  READER_SPEED_MIN_PX_PER_S,
  READER_SPEED_PRESETS,
  clampSpeedStep,
  presetForMaxSpeed,
  shiftSpeedStep,
  speedStepToPxPerSecond
} from '@shared/reader/speed'

describe('reader speed curve (FR-RDR-11)', () => {
  it('pins the ends of the slider to the documented defaults', () => {
    // A regression here silently changes every reading speed, so the ends are asserted exactly.
    expect(speedStepToPxPerSecond(1)).toBe(READER_SPEED_MIN_PX_PER_S) // 30 px/s
    expect(speedStepToPxPerSecond(10)).toBe(READER_SPEED_MAX_PX_PER_S) // 400 px/s
  })

  it('is exponential: every step multiplies by the same factor', () => {
    const ratio = speedStepToPxPerSecond(2) / speedStepToPxPerSecond(1)
    for (let step = 2; step <= 10; step++) {
      expect(speedStepToPxPerSecond(step) / speedStepToPxPerSecond(step - 1)).toBeCloseTo(ratio, 10)
    }
    // ...and that factor is (max/min)^(1/9), not something that merely looks smooth.
    expect(ratio).toBeCloseTo(Math.pow(READER_SPEED_MAX_PX_PER_S / READER_SPEED_MIN_PX_PER_S, 1 / 9), 10)
  })

  it('never decreases as the slider goes up', () => {
    for (let step = 2; step <= 10; step++) {
      expect(speedStepToPxPerSecond(step)).toBeGreaterThan(speedStepToPxPerSecond(step - 1))
    }
  })

  it('applies the max-speed presets to position 10 only, never to the slow end', () => {
    expect(speedStepToPxPerSecond(10, READER_SPEED_PRESETS.normal)).toBe(400)
    expect(speedStepToPxPerSecond(10, READER_SPEED_PRESETS.fast)).toBe(800)
    expect(speedStepToPxPerSecond(10, READER_SPEED_PRESETS.turbo)).toBe(1200)
    for (const max of Object.values(READER_SPEED_PRESETS)) {
      // Choosing Fast must not make slow reading fast.
      expect(speedStepToPxPerSecond(1, max)).toBe(READER_SPEED_MIN_PX_PER_S)
    }
  })

  it('finds the preset behind a top speed, and null for a custom max', () => {
    expect(presetForMaxSpeed(400)).toBe('normal')
    expect(presetForMaxSpeed(800)).toBe('fast')
    expect(presetForMaxSpeed(1200)).toBe('turbo')
    expect(presetForMaxSpeed(650)).toBeNull()
  })

  it('clamps and rounds bad slider values instead of throwing', () => {
    // A value restored from disk must never be able to break the reader.
    expect(clampSpeedStep(0)).toBe(1)
    expect(clampSpeedStep(-3)).toBe(1)
    expect(clampSpeedStep(11)).toBe(10)
    expect(clampSpeedStep(3.6)).toBe(4)
    expect(clampSpeedStep(Number.NaN)).toBe(1)
    expect(clampSpeedStep(Number.POSITIVE_INFINITY)).toBe(1)
    expect(speedStepToPxPerSecond(0)).toBe(speedStepToPxPerSecond(1))
    expect(speedStepToPxPerSecond(99)).toBe(speedStepToPxPerSecond(10))
  })

  it('falls back to the default max when the configured max is nonsense', () => {
    expect(speedStepToPxPerSecond(10, Number.NaN)).toBe(READER_SPEED_MAX_PX_PER_S)
    expect(speedStepToPxPerSecond(10, 0)).toBe(READER_SPEED_MAX_PX_PER_S)
    // A max at or below the min has no range: the slowest speed is the honest answer.
    expect(speedStepToPxPerSecond(10, 10)).toBe(READER_SPEED_MIN_PX_PER_S)
  })
})

describe('Up/Down speed changes (FR-RDR-13)', () => {
  it('moves one position and stops at the ends', () => {
    expect(shiftSpeedStep(4, 1)).toBe(5)
    expect(shiftSpeedStep(4, -1)).toBe(3)
    expect(shiftSpeedStep(10, 1)).toBe(10)
    expect(shiftSpeedStep(1, -1)).toBe(1)
  })

  it('ignores non-finite or fractional deltas safely', () => {
    expect(shiftSpeedStep(4, Number.NaN)).toBe(4)
    expect(shiftSpeedStep(4, 0)).toBe(4)
    expect(shiftSpeedStep(4, 1.9)).toBe(5)
  })
})
