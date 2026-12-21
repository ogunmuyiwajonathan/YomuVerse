import { describe, expect, it } from 'vitest'

import {
  UPDATES_HOUR_MS,
  isCheckDue,
  isScheduleEnabled,
  nextDueAt,
  progressFraction,
  progressLabel,
  type UpdatesProgress
} from './updates'

const HOUR = UPDATES_HOUR_MS
const NOW = 1_800_000_000_000

describe('isCheckDue — launch and 12-hour schedule rules', () => {
  it('is due when the library has never been checked', () => {
    expect(isCheckDue(null, 12, NOW)).toBe(true)
  })

  it('is due once 12 hours have passed since the last check', () => {
    expect(isCheckDue(NOW - 12 * HOUR, 12, NOW)).toBe(true)
    expect(isCheckDue(NOW - 12 * HOUR - 1, 12, NOW)).toBe(true)
  })

  it('is not due before the interval has elapsed', () => {
    expect(isCheckDue(NOW - 12 * HOUR + 1, 12, NOW)).toBe(false)
    expect(isCheckDue(NOW - 11 * HOUR, 12, NOW)).toBe(false)
    expect(isCheckDue(NOW, 12, NOW)).toBe(false)
  })

  it('never schedules when the interval is 0 or nonsense', () => {
    expect(isScheduleEnabled(0)).toBe(false)
    expect(isScheduleEnabled(Number.NaN)).toBe(false)
    expect(isCheckDue(null, 0, NOW)).toBe(false)
    expect(isCheckDue(NOW - 100 * HOUR, 0, NOW)).toBe(false)
  })
})

describe('nextDueAt', () => {
  it('points at now when never checked, so the first launch runs straight away', () => {
    expect(nextDueAt(null, 12, NOW)).toBe(NOW)
  })

  it('anchors on the last successful check, not on launch time', () => {
    expect(nextDueAt(NOW - 5 * HOUR, 12, NOW)).toBe(NOW + 7 * HOUR)
    expect(nextDueAt(NOW - 20 * HOUR, 12, NOW)).toBe(NOW - 8 * HOUR)
  })

  it('is null when the schedule is off', () => {
    expect(nextDueAt(NOW, 0, NOW)).toBeNull()
  })
})

describe('progress helpers', () => {
  const progress = (overrides: Partial<UpdatesProgress> = {}): UpdatesProgress => ({
    total: 0,
    finished: 0,
    skipped: 0,
    currentTitle: null,
    ...overrides
  })

  it('has no fraction before the engine reports jobs', () => {
    expect(progressFraction(null)).toBeNull()
    expect(progressFraction(progress())).toBeNull()
  })

  it('counts finished and skipped jobs in the label, clamped to the total', () => {
    expect(progressLabel(null)).toBe('Starting update…')
    expect(progressLabel(progress())).toBe('Starting update…')
    expect(progressLabel(progress({ total: 10, finished: 3, skipped: 1 }))).toBe(
      'Checking library… 4 of 10'
    )
    expect(progressLabel(progress({ total: 10, finished: 10, skipped: 2 }))).toBe(
      'Checking library… 10 of 10'
    )
  })

  it('reports a bounded fraction', () => {
    expect(progressFraction(progress({ total: 4, finished: 1 }))).toBe(0.25)
    expect(progressFraction(progress({ total: 4, finished: 9 }))).toBe(1)
  })
})
