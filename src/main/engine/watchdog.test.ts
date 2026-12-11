import { describe, expect, it, vi } from 'vitest'

import { createEngineWatchdog, type WatchdogTarget } from './watchdog'

describe('engine watchdog (SYS-09)', () => {
  it('reports a hang after N consecutive misses, and a success resets the count', async () => {
    vi.useFakeTimers()
    try {
      const answers = [false, false, true, false, false, false]
      let index = 0
      const hung: WatchdogTarget[] = []
      const watchdog = createEngineWatchdog({
        probe: async () => answers[index++] ?? false,
        onHung: (target) => hung.push(target),
        intervalMs: 100,
        failures: 3
      })
      watchdog.start(() => ({ port: 1, pid: 42 }))
      await vi.advanceTimersByTimeAsync(700)
      // Miss, miss, hit (reset), miss, miss, miss -> one report.
      expect(hung).toEqual([{ port: 1, pid: 42 }])
    } finally {
      vi.useRealTimers()
    }
  })

  it('skips ticks while the engine is not ready, and stops when told', async () => {
    vi.useFakeTimers()
    try {
      const probe = vi.fn(async () => false)
      const hung: WatchdogTarget[] = []
      const watchdog = createEngineWatchdog({
        probe,
        onHung: (target) => hung.push(target),
        intervalMs: 100,
        failures: 1
      })
      watchdog.start(() => null)
      await vi.advanceTimersByTimeAsync(300)
      expect(probe).not.toHaveBeenCalled()

      watchdog.stop()
      await vi.advanceTimersByTimeAsync(300)
      expect(probe).not.toHaveBeenCalled()
      expect(hung).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('never overlaps probes when one is slow', async () => {
    vi.useFakeTimers()
    try {
      let inFlight = 0
      let maxInFlight = 0
      const watchdog = createEngineWatchdog({
        probe: async () => {
          inFlight += 1
          maxInFlight = Math.max(maxInFlight, inFlight)
          await new Promise((resolve) => setTimeout(resolve, 250))
          inFlight -= 1
          return true
        },
        onHung: () => undefined,
        intervalMs: 100,
        failures: 3
      })
      watchdog.start(() => ({ port: 1, pid: 1 }))
      await vi.advanceTimersByTimeAsync(1000)
      expect(maxInFlight).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
