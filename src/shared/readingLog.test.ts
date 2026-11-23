import { describe, expect, it } from 'vitest'

import {
  FLUSH_SECONDS,
  IDLE_LIMIT_MS,
  MAX_SEGMENT_MS,
  createReadingClock,
  isInteractionFresh,
  localDayKey,
  takeWholeSeconds,
  tickReadingClock,
  wholeSeconds
} from './readingLog'

const T0 = 1_766_000_000_000

describe('reading clock (FR-STAT-05)', () => {
  it('accrues only while active', () => {
    let clock = createReadingClock(T0)
    clock = tickReadingClock(clock, T0 + 10_000, true)
    clock = tickReadingClock(clock, T0 + 40_000, false)
    clock = tickReadingClock(clock, T0 + 45_000, true)
    expect(clock.accruedMs).toBe(15_000)
  })

  it('spends an idle stretch instead of banking it', () => {
    let clock = createReadingClock(T0)
    clock = tickReadingClock(clock, T0 + 60_000, false)
    expect(clock.accruedMs).toBe(0)
    clock = tickReadingClock(clock, T0 + 65_000, true)
    expect(clock.accruedMs).toBe(5_000)
  })

  it('never charges a suspension gap in full', () => {
    let clock = createReadingClock(T0)
    // Lid closed for two hours, then one tick on wake.
    clock = tickReadingClock(clock, T0 + 2 * 60 * 60 * 1000, true)
    expect(clock.accruedMs).toBe(MAX_SEGMENT_MS)
  })

  it('ignores a clock that steps backwards', () => {
    let clock = createReadingClock(T0)
    clock = tickReadingClock(clock, T0 - 5_000, true)
    expect(clock.accruedMs).toBe(0)
    expect(clock.lastAt).toBe(T0 - 5_000)
  })

  it('keeps the sub-second remainder across a flush', () => {
    let clock = createReadingClock(T0)
    clock = tickReadingClock(clock, T0 + 16_800, true)
    expect(wholeSeconds(clock)).toBe(16)
    const taken = takeWholeSeconds(clock)
    expect(taken.seconds).toBe(16)
    expect(taken.clock.accruedMs).toBe(800)
    clock = tickReadingClock(taken.clock, T0 + 17_800, true)
    const again = takeWholeSeconds(clock)
    // 800 ms kept + 1000 ms gap = 1800 ms; one second goes out, 800 ms stays.
    expect(again.seconds).toBe(1)
    expect(again.clock.accruedMs).toBe(800)
  })

  it('sends nothing when less than a second accrued', () => {
    let clock = createReadingClock(T0)
    clock = tickReadingClock(clock, T0 + 400, true)
    expect(takeWholeSeconds(clock).seconds).toBe(0)
  })

  it('flushes at a cadence far below the idle limit', () => {
    expect(FLUSH_SECONDS * 1000).toBeLessThan(IDLE_LIMIT_MS)
  })

  it('calls an interaction fresh for just under two minutes', () => {
    expect(isInteractionFresh(T0, T0 + IDLE_LIMIT_MS - 1)).toBe(true)
    expect(isInteractionFresh(T0, T0 + IDLE_LIMIT_MS)).toBe(false)
    expect(isInteractionFresh(T0, T0 + IDLE_LIMIT_MS + 60_000)).toBe(false)
  })

  it('names the local calendar day, zero-padded', () => {
    expect(localDayKey(new Date(2026, 10, 23, 23, 50).getTime())).toBe('2026-11-23')
    expect(localDayKey(new Date(2026, 0, 5, 0, 5).getTime())).toBe('2026-01-05')
  })
})
