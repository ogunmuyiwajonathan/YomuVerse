import { describe, expect, it } from 'vitest'

import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM } from './fit'
import { WHEEL_ZOOM_INTERVAL_MS, savedZoom, wheelZoomStep } from './zoom'

describe('savedZoom', () => {
  it('opens at the zoom the reader was last left at', () => {
    expect(savedZoom(1.5)).toBe(1.5)
    expect(savedZoom(0.8)).toBe(0.8)
    expect(savedZoom(1)).toBe(DEFAULT_ZOOM)
  })

  it('falls back to 100 % for anything that is not a number', () => {
    expect(savedZoom(undefined)).toBe(DEFAULT_ZOOM)
    expect(savedZoom(null)).toBe(DEFAULT_ZOOM)
    expect(savedZoom('400%')).toBe(DEFAULT_ZOOM)
    expect(savedZoom(Number.NaN)).toBe(DEFAULT_ZOOM)
  })

  it('clamps a stale or hand-edited value instead of trusting it', () => {
    expect(savedZoom(400)).toBe(MAX_ZOOM)
    expect(savedZoom(0.1)).toBe(MIN_ZOOM)
  })
})

describe('wheelZoomStep', () => {
  it('ignores a wheel event without Ctrl', () => {
    expect(wheelZoomStep({ ctrlKey: false, deltaY: -100, now: 0, lastAt: null })).toBe(0)
  })

  it('ignores a trackpad flick below the delta floor', () => {
    expect(wheelZoomStep({ ctrlKey: true, deltaY: -1, now: 0, lastAt: null })).toBe(0)
    expect(wheelZoomStep({ ctrlKey: true, deltaY: 3, now: 0, lastAt: null })).toBe(0)
    expect(wheelZoomStep({ ctrlKey: true, deltaY: -4, now: 0, lastAt: null })).toBe(1)
  })

  it('steps in on an upward pinch and out on a downward one', () => {
    expect(wheelZoomStep({ ctrlKey: true, deltaY: -120, now: 0, lastAt: null })).toBe(1)
    expect(wheelZoomStep({ ctrlKey: true, deltaY: 120, now: 0, lastAt: null })).toBe(-1)
  })

  it('accepts at most one step per 150 ms', () => {
    const first = wheelZoomStep({ ctrlKey: true, deltaY: -120, now: 1000, lastAt: null })
    expect(first).toBe(1)

    expect(wheelZoomStep({ ctrlKey: true, deltaY: -120, now: 1010, lastAt: 1000 })).toBe(0)
    expect(wheelZoomStep({ ctrlKey: true, deltaY: -120, now: 1100, lastAt: 1000 })).toBe(0)
    expect(
      wheelZoomStep({ ctrlKey: true, deltaY: -120, now: 1000 + WHEEL_ZOOM_INTERVAL_MS, lastAt: 1000 })
    ).toBe(1)
    expect(
      wheelZoomStep({ ctrlKey: true, deltaY: -120, now: 1300, lastAt: 1000 })
    ).toBe(1)
  })

  it('throttles only accepted steps, so a burst cannot ratchet to 200 %', () => {
    // A pinch emits ~40 events in 400 ms; at one step per 150 ms that is at most 3 steps.
    let lastAt: number | null = null
    let steps = 0
    for (let i = 0; i < 40; i += 1) {
      const now = 1000 + i * 10
      const step = wheelZoomStep({ ctrlKey: true, deltaY: -30, now, lastAt })
      if (step !== 0) {
        steps += 1
        lastAt = now
      }
    }

    expect(steps).toBeLessThanOrEqual(3)
  })
})
