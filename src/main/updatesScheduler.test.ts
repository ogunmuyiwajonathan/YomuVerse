import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createUpdatesScheduler, type UpdatesCheckDeps } from './updatesScheduler'

function deps(overrides: Partial<UpdatesCheckDeps> = {}): UpdatesCheckDeps & {
  notify: ReturnType<typeof vi.fn>
  check: ReturnType<typeof vi.fn>
} {
  return {
    getSettings: async () => ({ intervalHours: 1, skipCompleted: false, notify: true }),
    check: vi.fn(async () => ({
      counts: new Map<number, number>(),
      titles: new Map<number, string>()
    })),
    notify: vi.fn(),
    now: () => 0,
    ...overrides
  } as UpdatesCheckDeps & { notify: ReturnType<typeof vi.fn>; check: ReturnType<typeof vi.fn> }
}

describe('updatesScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not arm a timer when intervalHours is 0 (manual only)', async () => {
    const d = deps({ getSettings: async () => ({ intervalHours: 0, skipCompleted: false, notify: true }) })
    const s = createUpdatesScheduler(d)
    s.start()
    await Promise.resolve()
    expect(s.nextDue()).toBeNull()
    s.stop()
  })

  it('arms a timer on start and reports the next due time', async () => {
    const d = deps()
    const s = createUpdatesScheduler(d)
    s.start()
    await Promise.resolve()
    expect(s.nextDue()).toBe(60 * 60 * 1000)
    s.stop()
    expect(s.nextDue()).toBeNull()
  })

  it('notifies on checkNow when new chapters arrived, then clears the delta', async () => {
    let counts = new Map([[1, 2]])
    const d = deps({
      check: vi.fn(async () => ({
        counts,
        titles: new Map([[1, 'Alpha']])
      }))
    })
    const s = createUpdatesScheduler(d)
    await s.checkNow()
    expect(d.notify).toHaveBeenCalledWith('2 new chapters: Alpha')

    counts = new Map([[1, 2]])
    await s.checkNow()
    expect(d.notify).toHaveBeenCalledTimes(1)
  })

  it('does not notify when notify is off', async () => {
    const d = deps({
      getSettings: async () => ({ intervalHours: 1, skipCompleted: false, notify: false }),
      check: vi.fn(async () => ({
        counts: new Map([[1, 5]]),
        titles: new Map([[1, 'Alpha']])
      }))
    })
    const s = createUpdatesScheduler(d)
    await s.checkNow()
    expect(d.notify).not.toHaveBeenCalled()
  })

  it('skips completed titles when the setting is on', async () => {
    const d = deps({
      getSettings: async () => ({ intervalHours: 1, skipCompleted: true, notify: true }),
      check: vi.fn(async () => ({
        counts: new Map([[1, 5]]),
        titles: new Map([[1, 'Alpha']]),
        completed: new Set([1])
      }))
    })
    const s = createUpdatesScheduler(d)
    await s.checkNow()
    expect(d.notify).not.toHaveBeenCalled()
  })

  it('keeps the last snapshot when a check fails', async () => {
    let fail = false
    const d = deps({
      check: vi.fn(async () => {
        if (fail) throw new Error('engine down')
        return { counts: new Map([[1, 3]]), titles: new Map([[1, 'Alpha']]) }
      })
    })
    const s = createUpdatesScheduler(d)
    await s.checkNow()
    fail = true
    await s.checkNow()
    expect(d.notify).toHaveBeenCalledTimes(1)
  })
})
