import { describe, expect, it } from 'vitest'

import {
  markSplashSeen,
  shouldShowSplash,
  splashLandingDelta,
  splashSeenThisSession,
  splashTakingLong,
  SPLASH_LONG_WAIT_MS,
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

  it('never shows in E2E, plain-browser preview or a replay', () => {
    expect(shouldShowSplash({ ...base, e2e: true })).toBe(false)
    expect(shouldShowSplash({ ...base, hasBridge: false })).toBe(false)
    expect(shouldShowSplash({ ...base, seenThisSession: true })).toBe(false)
  })

  it('honours the minimum dwell, then leaves', () => {
    expect(shouldShowSplash({ ...base, status: 'ready', elapsedMs: 400 })).toBe(true)
    expect(shouldShowSplash({ ...base, status: 'ready', elapsedMs: 1200 })).toBe(false)
  })

  it('leaves the failure screen alone', () => {
    expect(shouldShowSplash({ ...base, status: 'failed' })).toBe(false)
    expect(shouldShowSplash({ ...base, status: null })).toBe(false)
  })
})

describe('splashLandingDelta (FR-NAV-14)', () => {
  it('sends the mark up and to the right on a normal window', () => {
    expect(
      splashLandingDelta({ x: 640, y: 400 }, { width: 1280, height: 800 })
    ).toEqual({ x: 508, y: -360 })
  })

  it('keeps the landing inside very narrow windows', () => {
    expect(
      splashLandingDelta({ x: 550, y: 350 }, { width: 1100, height: 700 })
    ).toEqual({ x: 418, y: -310 })
    expect(
      splashLandingDelta({ x: 40, y: 350 }, { width: 100, height: 700 })
    ).toEqual({ x: 40, y: -310 })
  })
})

describe('splash timing', () => {
  it('adds the long-wait copy only after 20 s', () => {
    expect(splashTakingLong(SPLASH_LONG_WAIT_MS - 1)).toBe(false)
    expect(splashTakingLong(SPLASH_LONG_WAIT_MS)).toBe(true)
  })

  it('remembers the splash within one renderer session', () => {
    expect(splashSeenThisSession()).toBe(false)
    markSplashSeen()
    expect(splashSeenThisSession()).toBe(true)
  })
})
