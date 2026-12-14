import { describe, expect, it } from 'vitest'

import {
  landedRect,
  landingTransform,
  markSplashSeen,
  shouldShowSplash,
  splashSeenThisSession,
  splashStatusLine,
  splashTipIndex,
  SPLASH_LONG_WAIT_MS,
  SPLASH_SLOW_MS,
  SPLASH_TIP_MS,
  SPLASH_TIPS,
  type SplashInput
} from './splash'

const base: SplashInput = {
  hasBridge: true,
  e2e: false,
  readyOnFirstObservation: false,
  seenThisSession: false,
  status: 'starting',
  elapsedMs: 300
}

describe('shouldShowSplash (FR-NAV-14)', () => {
  it('shows on a cold start while the engine boots', () => {
    expect(shouldShowSplash(base)).toBe(true)
    expect(shouldShowSplash({ ...base, status: 'stopped' })).toBe(true)
    expect(shouldShowSplash({ ...base, status: 'restarting' })).toBe(true)
  })

  it('never shows after the wizard or a background-engine reopen', () => {
    expect(shouldShowSplash({ ...base, status: 'ready', readyOnFirstObservation: true })).toBe(false)
  })

  it('never shows in E2E, capture mode, plain-browser preview or a replay', () => {
    expect(shouldShowSplash({ ...base, e2e: true })).toBe(false)
    expect(shouldShowSplash({ ...base, capture: true })).toBe(false)
    expect(shouldShowSplash({ ...base, hasBridge: false })).toBe(false)
    expect(shouldShowSplash({ ...base, seenThisSession: true })).toBe(false)
  })

  it('plays the full intro dwell then leaves', () => {
    expect(shouldShowSplash({ ...base, status: 'ready', elapsedMs: 1700 })).toBe(true)
    expect(shouldShowSplash({ ...base, status: 'ready', elapsedMs: 1900 })).toBe(false)
  })

  it('leaves the failure screen alone', () => {
    expect(shouldShowSplash({ ...base, status: 'failed' })).toBe(false)
    expect(shouldShowSplash({ ...base, status: null })).toBe(false)
  })
})

describe('honest status line', () => {
  it('changes at 8 s and 30 s, with no percentage', () => {
    expect(splashStatusLine(0)).toBe('Opening your library...')
    expect(splashStatusLine(SPLASH_SLOW_MS - 1)).toBe('Opening your library...')
    expect(splashStatusLine(SPLASH_SLOW_MS)).toBe('Getting your sources ready...')
    // Still the slow line one millisecond before the long-wait threshold.
    expect(splashStatusLine(SPLASH_LONG_WAIT_MS - 1)).toBe('Getting your sources ready...')
    expect(splashStatusLine(SPLASH_LONG_WAIT_MS)).toBe('This is taking longer than usual.')
    expect(splashStatusLine(60_000)).not.toMatch(/\d/)
  })
})

describe('tip rotation', () => {
  it('uses the verified tip list on a fixed cadence', () => {
    expect(SPLASH_TIPS.length).toBeGreaterThanOrEqual(6)
    expect(splashTipIndex(0)).toBe(0)
    expect(splashTipIndex(4499)).toBe(0)
    expect(splashTipIndex(4500)).toBe(1)
    expect(splashTipIndex(SPLASH_TIP_MS * SPLASH_TIPS.length)).toBe(0)
  })

  it('never uses negative indices', () => {
    expect(splashTipIndex(-1000)).toBe(0)
  })
})

describe('measured landing', () => {
  const mark = { x: 600, y: 370, width: 56, height: 56 }
  const target = { x: 24, y: 14, width: 36, height: 36 }

  it('lands the logo on the sidebar mark, scaled to its size', () => {
    const transform = landingTransform(mark, target)
    expect(transform.scale).toBeCloseTo(36 / 56, 6)
    const result = landedRect(mark, transform)
    expect(result.x).toBeCloseTo(target.x, 6)
    expect(result.y).toBeCloseTo(target.y, 6)
    expect(result.width).toBeCloseTo(target.width, 6)
    expect(result.height).toBeCloseTo(target.height, 6)
  })

  it('works for the collapsed sidebar (mark only, same target)', () => {
    const collapsedTarget = { x: 24, y: 14, width: 36, height: 36 }
    const result = landedRect(mark, landingTransform(mark, collapsedTarget))
    expect(result.x).toBeCloseTo(collapsedTarget.x, 6)
    expect(result.y).toBeCloseTo(collapsedTarget.y, 6)
  })

  it('works at a different device scale and window size', () => {
    const scaledMark = { x: 900, y: 555, width: 84, height: 84 }
    const scaledTarget = { x: 36, y: 21, width: 54, height: 54 }
    const result = landedRect(scaledMark, landingTransform(scaledMark, scaledTarget))
    expect(result.x).toBeCloseTo(scaledTarget.x, 6)
    expect(result.y).toBeCloseTo(scaledTarget.y, 6)
    expect(result.width).toBeCloseTo(scaledTarget.width, 6)
  })

  it('re-measures correctly after a resize mid-splash', () => {
    const afterResize = { x: 700, y: 420, width: 56, height: 56 }
    const newTarget = { x: 32, y: 18, width: 36, height: 36 }
    const result = landedRect(afterResize, landingTransform(afterResize, newTarget))
    expect(result.x).toBeCloseTo(newTarget.x, 6)
    expect(result.y).toBeCloseTo(newTarget.y, 6)
  })

  it('is a no-op for a missing target', () => {
    expect(landingTransform(mark, { ...target, width: 0 })).toEqual({ x: 0, y: 0, scale: 1 })
  })
})

describe('splash timing', () => {
  it('remembers the splash within one renderer session', () => {
    expect(splashSeenThisSession()).toBe(false)
    markSplashSeen()
    expect(splashSeenThisSession()).toBe(true)
  })
})
