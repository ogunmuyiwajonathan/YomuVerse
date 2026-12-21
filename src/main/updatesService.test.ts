import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EngineLibraryUpdateStatus } from '@main/engine/client'
import type { PersistedUpdatesState } from './updatesState'
import { createUpdatesService, UPDATES_RETRY_MS, type UpdatesServiceDeps } from './updatesService'
import { UPDATES_HOUR_MS } from '@shared/updates'

const HOUR = UPDATES_HOUR_MS
const T0 = 1_700_000_000_000

function running(overrides: Partial<EngineLibraryUpdateStatus> = {}): EngineLibraryUpdateStatus {
  return {
    isRunning: true,
    totalJobs: 3,
    finishedJobs: 1,
    skippedMangas: 0,
    skippedCategories: 0,
    runningTitle: 'Alpha',
    ...overrides
  }
}

function done(overrides: Partial<EngineLibraryUpdateStatus> = {}): EngineLibraryUpdateStatus {
  return running({ isRunning: false, finishedJobs: 3, runningTitle: null, ...overrides })
}

function makeDeps(overrides: Partial<UpdatesServiceDeps> = {}) {
  let state: PersistedUpdatesState = { lastCheckAt: null, counts: new Map(), completed: new Set() }
  let clock = T0
  const polls: EngineLibraryUpdateStatus[] = [done()]
  const d = {
    getSettings: vi.fn(async () => ({ intervalHours: 12, skipCompleted: true, notify: true })),
    isOnline: vi.fn(() => true),
    startEngineUpdate: vi.fn(async () => running()),
    pollEngineUpdate: vi.fn(async () => polls.shift() ?? done()),
    stopEngineUpdate: vi.fn(async () => undefined),
    readCounts: vi.fn(async () => ({
      counts: new Map<number, number>([[1, 2]]),
      titles: new Map<number, string>([[1, 'Alpha']]),
      completed: new Set<number>()
    })),
    refreshExtensions: vi.fn(async () => undefined),
    notify: vi.fn(),
    loadState: vi.fn(async () => state),
    saveState: vi.fn(async (next: PersistedUpdatesState) => {
      state = next
    }),
    onChange: vi.fn(),
    now: () => clock,
    pollIntervalMs: 10,
    ...overrides
  } as UpdatesServiceDeps & { [K in keyof UpdatesServiceDeps]: NonNullable<UpdatesServiceDeps[K]> }
  return {
    deps: d,
    polls,
    get state() {
      return state
    },
    setState(next: PersistedUpdatesState) {
      state = next
    },
    setClock(next: number) {
      clock = next
    },
    get clock() {
      return clock
    }
  }
}

async function settle(ms = 100): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms)
}

describe('updatesService', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs a launch check when never checked, saves the baseline and notifies', async () => {
    const h = makeDeps()
    h.polls.push(running())
    const service = createUpdatesService(h.deps)
    await service.start()
    expect(service.status().running).toBe(true)
    await settle()
    expect(service.status().running).toBe(false)
    expect(service.status().lastOutcome).toBe('ok')
    expect(service.status().lastCheckAt).toBe(T0)
    expect(h.state.lastCheckAt).toBe(T0)
    expect(h.state.counts.get(1)).toBe(2)
    expect(h.deps.notify).toHaveBeenCalledWith('2 new chapters: Alpha')
    expect(h.deps.refreshExtensions).toHaveBeenCalled()
    expect(service.status().nextDueAt).toBe(T0 + 12 * HOUR)
    service.stop()
  })

  it('does not check on launch when the last check is under 12 hours old', async () => {
    const h = makeDeps()
    h.setState({ lastCheckAt: T0 - 11 * HOUR, counts: new Map([[1, 1]]), completed: new Set() })
    const service = createUpdatesService(h.deps)
    await service.start()
    await settle()
    expect(h.deps.startEngineUpdate).not.toHaveBeenCalled()
    expect(service.status().running).toBe(false)
    expect(service.status().nextDueAt).toBe(T0 + HOUR)
    service.stop()
  })

  it('checks on launch when the last check is over 12 hours old', async () => {
    const h = makeDeps()
    h.setState({ lastCheckAt: T0 - 13 * HOUR, counts: new Map([[1, 0]]), completed: new Set() })
    const service = createUpdatesService(h.deps)
    await service.start()
    await settle()
    expect(h.deps.startEngineUpdate).toHaveBeenCalledTimes(1)
    expect(service.status().lastCheckAt).toBe(T0)
    service.stop()
  })

  it('never auto-runs when intervalHours is 0 (manual only)', async () => {
    const h = makeDeps({
      getSettings: vi.fn(async () => ({ intervalHours: 0, skipCompleted: true, notify: true }))
    })
    const service = createUpdatesService(h.deps)
    await service.start()
    await settle(24 * HOUR)
    expect(h.deps.startEngineUpdate).not.toHaveBeenCalled()
    expect(service.status().nextDueAt).toBeNull()
    service.stop()
  })

  it('offline: skips silently, keeps the old baseline and retries later', async () => {
    const h = makeDeps({ isOnline: vi.fn(() => false) })
    h.setState({ lastCheckAt: T0 - 13 * HOUR, counts: new Map([[1, 5]]), completed: new Set() })
    const service = createUpdatesService(h.deps)
    await service.start()
    await settle(20)
    expect(service.status().lastOutcome).toBe('offline')
    expect(service.status().lastCheckAt).toBe(T0 - 13 * HOUR)
    expect(service.status().lastError).toBeNull()
    expect(service.status().nextDueAt).toBe(T0 + UPDATES_RETRY_MS)
    expect(h.state.counts.get(1)).toBe(5)
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(h.deps.saveState).not.toHaveBeenCalled()
    service.stop()
  })

  it('reports progress while the engine job runs', async () => {
    const h = makeDeps()
    h.polls.length = 0
    h.polls.push(running({ finishedJobs: 2, runningTitle: 'Beta' }), done())
    const seen: Array<{ total: number; finished: number }> = []
    const service = createUpdatesService({
      ...h.deps,
      onChange: (status) => {
        if (status.progress !== null) seen.push(status.progress)
      }
    })
    const outcome = service.checkNow()
    await settle(10)
    expect(service.status().progress).toEqual({
      total: 3,
      finished: 2,
      skipped: 0,
      currentTitle: 'Beta'
    })
    await settle(50)
    await expect(outcome).resolves.toBe('ok')
    expect(seen.length).toBeGreaterThan(0)
    expect(service.status().progress).toBeNull()
    service.stop()
  })

  it('cancel stops the engine job, does not advance the baseline and arms the next interval', async () => {
    const h = makeDeps()
    h.polls.length = 0
    h.polls.push(running(), running(), running())
    const service = createUpdatesService(h.deps)
    await service.start()
    await settle(10)
    await service.cancel()
    await settle(30)
    expect(h.deps.stopEngineUpdate).toHaveBeenCalled()
    expect(service.status().lastOutcome).toBe('cancelled')
    expect(service.status().running).toBe(false)
    expect(service.status().lastCheckAt).toBeNull()
    expect(h.deps.saveState).not.toHaveBeenCalled()
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(service.status().nextDueAt).toBe(T0 + 12 * HOUR)
    service.stop()
  })

  it('a failed engine call reports failed, keeps the old baseline and retries in 15 minutes', async () => {
    const h = makeDeps({
      startEngineUpdate: vi.fn(async () => {
        throw new Error('the engine is not ready yet')
      })
    })
    const service = createUpdatesService(h.deps)
    const outcome = service.checkNow()
    await settle(20)
    await expect(outcome).resolves.toBe('failed')
    expect(service.status().lastOutcome).toBe('failed')
    expect(service.status().lastError).toBe('the engine is not ready yet')
    expect(service.status().nextDueAt).toBe(T0 + UPDATES_RETRY_MS)
    expect(h.deps.saveState).not.toHaveBeenCalled()
    service.stop()
  })

  it('does not notify when notify is off, but still advances the baseline', async () => {
    const h = makeDeps({
      getSettings: vi.fn(async () => ({ intervalHours: 12, skipCompleted: true, notify: false }))
    })
    const service = createUpdatesService(h.deps)
    const outcome = service.checkNow()
    await settle()
    await expect(outcome).resolves.toBe('ok')
    expect(h.deps.notify).not.toHaveBeenCalled()
    expect(service.status().lastCheckAt).toBe(T0)
    service.stop()
  })

  it('fires the timer after the interval and runs another check', async () => {
    const h = makeDeps()
    const service = createUpdatesService(h.deps)
    await service.start()
    await settle()
    expect(h.deps.startEngineUpdate).toHaveBeenCalledTimes(1)
    h.setClock(T0 + 12 * HOUR)
    await settle(12 * HOUR)
    expect(h.deps.startEngineUpdate).toHaveBeenCalledTimes(2)
    expect(service.status().lastCheckAt).toBe(T0 + 12 * HOUR)
    service.stop()
  })
})
