import { describe, expect, it } from 'vitest'

import {
  MAX_FRAME_DT_MS,
  SCROLL_AXIS_PROPERTY,
  clampScrollPosition,
  frameDistancePx,
  isAtScrollEnd,
  signedDistancePx
} from '@shared/reader/autoScroll'

/** Walk `pxPerSecond` for `durationMs` at a fixed refresh rate, as the rAF loop would. */
function walk(pxPerSecond: number, refreshHz: number, durationMs: number): number {
  const dt = 1000 / refreshHz
  let position = 0
  for (let t = 0; t + dt <= durationMs + 1e-9; t += dt) {
    position += frameDistancePx(pxPerSecond, dt)
  }
  return position
}

describe('delta-time frame distance (FR-RDR-12)', () => {
  it('moves the same distance per second on a 60 Hz and a 144 Hz display', () => {
    // This is the whole point of rAF + delta time instead of setInterval.
    for (const pxPerSecond of [30, 200, 400, 800, 1200]) {
      const at60 = walk(pxPerSecond, 60, 1000)
      const at144 = walk(pxPerSecond, 144, 1000)
      expect(at60).toBeCloseTo(pxPerSecond, 6)
      expect(at144).toBeCloseTo(pxPerSecond, 6)
      expect(at60).toBeCloseTo(at144, 9)
    }
  })

  it('preserves sub-pixel motion, so a slow crawl does not stutter 0-1-0-1', () => {
    // 30 px/s at 60 Hz is exactly half a pixel per frame. Rounding each frame would produce
    // 0,0,1,0,0,1...; keeping the fraction produces a steady 0.5 px step.
    const frame = frameDistancePx(30, 1000 / 60)
    expect(frame).toBeCloseTo(0.5, 9)
    for (let i = 0; i < 10; i++) expect(frameDistancePx(30, 1000 / 60)).toBeCloseTo(frame, 12)
    // Ten frames therefore move 5 px, not 3 or 7.
    expect(walk(30, 60, 10 * (1000 / 60))).toBeCloseTo(5, 9)
  })

  it('treats a long frame as a stall instead of teleporting the page', () => {
    // A throttled tab or a sleeping laptop can hand rAF a huge timestamp gap.
    expect(frameDistancePx(400, 10_000)).toBeCloseTo((400 * MAX_FRAME_DT_MS) / 1000, 9)
    expect(frameDistancePx(400, 10_000)).toBeLessThan(400)
    // Exactly one clamp's worth still counts as motion.
    expect(frameDistancePx(400, MAX_FRAME_DT_MS)).toBeCloseTo(40, 9)
  })

  it('moves nothing for nonsense or zero time', () => {
    expect(frameDistancePx(0, 16.7)).toBe(0)
    expect(frameDistancePx(-400, 16.7)).toBe(0)
    expect(frameDistancePx(Number.NaN, 16.7)).toBe(0)
    expect(frameDistancePx(400, 0)).toBe(0)
    expect(frameDistancePx(400, -16.7)).toBe(0)
    expect(frameDistancePx(400, Number.NaN)).toBe(0)
  })
})

describe('axis and direction (FR-RDR-18)', () => {
  it('maps each axis to its own scroll property, with shared math', () => {
    expect(SCROLL_AXIS_PROPERTY.y).toBe('scrollTop')
    expect(SCROLL_AXIS_PROPERTY.x).toBe('scrollLeft')
  })

  it('mirrors the distance when the reading direction is reversed', () => {
    // RTL horizontal mode scrolls leftward: same distance, opposite sign.
    expect(signedDistancePx(12.5, false)).toBe(12.5)
    expect(signedDistancePx(12.5, true)).toBe(-12.5)
    expect(signedDistancePx(0, true)).toBe(-0)
  })
})

describe('clamping to the scrollable area', () => {
  it('stops at both ends and keeps fractional positions intact', () => {
    expect(clampScrollPosition(50.25, 1000)).toBe(50.25)
    expect(clampScrollPosition(-1, 1000)).toBe(0)
    expect(clampScrollPosition(1001, 1000)).toBe(1000)
    expect(clampScrollPosition(50, 0)).toBe(0)
    expect(clampScrollPosition(50, Number.NaN)).toBe(0)
    expect(clampScrollPosition(Number.NaN, 1000)).toBe(0)
  })

  it('reports the end within a pixel, so the last page is fully reachable', () => {
    expect(isAtScrollEnd(999.5, 1000)).toBe(true)
    expect(isAtScrollEnd(1000, 1000)).toBe(true)
    expect(isAtScrollEnd(998, 1000)).toBe(false)
    // Nothing scrollable means "already at the end" - do not spin a rAF loop forever.
    expect(isAtScrollEnd(0, 0)).toBe(true)
  })
})
