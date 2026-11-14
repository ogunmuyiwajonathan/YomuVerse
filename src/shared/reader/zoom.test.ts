import { describe, expect, it } from 'vitest'

import { DEFAULT_ZOOM } from './fit'
import { WHEEL_ZOOM_INTERVAL_MS, sessionZoom, wheelZoomStep } from './zoom'

describe('sessionZoom', () => {
  it('always starts at 100 %, whatever settings.json held', () => {
    expect(sessionZoom(4)).toBe(DEFAULT_ZOOM)
    expect(sessionZoom(1.5)).toBe(1)
    expect(sessionZoom(0.5)).toBe(1)
    expect(sessionZoom('400%')).toBe(1)
    expect(sessionZoom(undefined)).toBe(1)
    expect(sessionZoom(null)).toBe(1)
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
