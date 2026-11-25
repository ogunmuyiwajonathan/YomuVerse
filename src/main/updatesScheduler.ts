/**
 * Scheduled library update checks (FR-UPD-01/02/04).
 *
 * On each tick the scheduler reads settings, asks the engine for the current shelf, compares it
 * with the last snapshot using the pure helpers in `@shared/updatesDetect`, and sends a Windows
 * notification when chapters arrived. The scheduler owns only the clock and the timer; all data
 * access is injected, so it can be tested with a fake clock and fake check results.
 *
 * No timer runs when intervalHours is 0 (manual only), and no notification is sent when `notify`
 * is off. A failed check leaves the last successful snapshot in place.
 */

import { newChapterEvents, nextSnapshot, updateNotificationCopy, type UnreadSnapshot } from '@shared/updatesDetect'

export interface UpdatesCheckDeps {
  readonly getSettings: () => Promise<{ intervalHours: number; skipCompleted: boolean; notify: boolean }>
  /** Current unread counts by manga id, plus the title names for the notification copy. */
  readonly check: () => Promise<{
    readonly counts: ReadonlyMap<number, number>
    readonly titles: ReadonlyMap<number, string>
    readonly completed?: ReadonlySet<number>
  }>
  readonly notify: (copy: string) => void
  readonly now?: () => number
}

export interface UpdatesScheduler {
  start(): void
  stop(): void
  reconfigure(): Promise<void>
  checkNow(): Promise<void>
  nextDue(): number | null
}

const HOUR_MS = 60 * 60 * 1000

export function createUpdatesScheduler(deps: UpdatesCheckDeps): UpdatesScheduler {
  const now = deps.now ?? Date.now
  let timer: ReturnType<typeof setTimeout> | null = null
  let due: number | null = null
  let snapshot: UnreadSnapshot = { counts: new Map() }

  function clear(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    due = null
  }

  async function arm(): Promise<void> {
    clear()
    const settings = await deps.getSettings()
    if (!Number.isFinite(settings.intervalHours) || settings.intervalHours <= 0) return
    due = now() + settings.intervalHours * HOUR_MS
    timer = setTimeout(() => {
      void tick()
    }, settings.intervalHours * HOUR_MS)
  }

  async function tick(): Promise<void> {
    try {
      const settings = await deps.getSettings()
      const current = await deps.check()
      const completed = settings.skipCompleted ? current.completed : undefined
      const events = newChapterEvents(
        { ...snapshot, ...(completed ? { completed } : {}) },
        current.counts,
        current.titles
      )
      snapshot = nextSnapshot(current.counts, completed)
      if (settings.notify) {
        const copy = updateNotificationCopy(events, current.titles)
        if (copy !== null) deps.notify(copy)
      }
    } catch {
      // A failed check keeps the last snapshot; the next tick tries again.
    } finally {
      if (timer !== null) await arm()
    }
  }

  return {
    start: () => {
      void arm()
    },
    stop: clear,
    reconfigure: arm,
    checkNow: tick,
    nextDue: () => due
  }
}
