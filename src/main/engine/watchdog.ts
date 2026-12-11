/**
 * SYS-09: a live process that stops answering is worse than one that dies — the UI waits
 * forever. The watchdog probes the engine on a timer and reports a hang after `failures`
 * consecutive checks with no answer; the caller decides to kill/restart and record why.
 *
 * A successful probe resets the count, a null target (engine not ready yet) is skipped, and
 * only one probe runs at a time, so a slow probe cannot pile ticks up.
 */

export interface WatchdogTarget {
  readonly port: number
  readonly pid: number | null
}

export interface EngineWatchdog {
  start(getTarget: () => WatchdogTarget | null): void
  stop(): void
}

export interface WatchdogDeps {
  readonly probe: (port: number) => Promise<boolean>
  readonly onHung: (target: WatchdogTarget) => void
  readonly intervalMs?: number
  readonly failures?: number
  readonly setIntervalImpl?: (handler: () => void, ms: number) => ReturnType<typeof setInterval>
  readonly clearIntervalImpl?: (timer: ReturnType<typeof setInterval>) => void
}

const DEFAULT_INTERVAL_MS = 15_000
const DEFAULT_FAILURES = 3

export function createEngineWatchdog(deps: WatchdogDeps): EngineWatchdog {
  const intervalMs = deps.intervalMs ?? DEFAULT_INTERVAL_MS
  const failuresAllowed = deps.failures ?? DEFAULT_FAILURES
  const setIntervalImpl = deps.setIntervalImpl ?? setInterval
  const clearIntervalImpl = deps.clearIntervalImpl ?? clearInterval
  let timer: ReturnType<typeof setInterval> | null = null
  let missed = 0
  let probing = false

  const stop = (): void => {
    if (timer !== null) {
      clearIntervalImpl(timer)
      timer = null
    }
    missed = 0
    probing = false
  }

  const tick = (getTarget: () => WatchdogTarget | null): void => {
    if (probing) return
    const target = getTarget()
    if (target === null) {
      missed = 0
      return
    }
    probing = true
    void deps
      .probe(target.port)
      .then((ok) => {
        if (ok) {
          missed = 0
          return
        }
        missed += 1
        if (missed < failuresAllowed) return
        missed = 0
        deps.onHung(target)
      })
      .finally(() => {
        probing = false
      })
  }

  return {
    start(getTarget) {
      stop()
      timer = setIntervalImpl(() => tick(getTarget), intervalMs)
      // The watchdog must never keep the app alive on its own.
      ;(timer as unknown as { unref?: () => void }).unref?.()
    },
    stop
  }
}
