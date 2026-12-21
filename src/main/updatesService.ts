/**
 * The library update check (FR-UPD-01/02/04/05, owner 2026-12-21).
 *
 * One service owns the clock, the engine's native update job, the persisted baseline and the
 * Windows notification. The flow the owner asked for:
 *
 * - A manual "Update library" run with progress and Cancel (the engine's own `updateLibrary`
 *   job, polled through `libraryUpdateStatus`, stopped with `updateStop`).
 * - On launch when the last successful check was over the interval (12 hours by default) ago.
 * - Every interval while the app or tray runs.
 * - Offline: skip silently and keep the old list (no notification, no state change).
 *
 * The renderer only renders `UpdatesStatus` snapshots sent through `onChange`. All data access is
 * injected, so the schedule and the run are testable with a fake clock and a fake engine.
 */

import type { EngineLibraryUpdateStatus } from '@main/engine/client'
import type { PersistedUpdatesState } from './updatesState'
import {
  isCheckDue,
  isScheduleEnabled,
  nextDueAt,
  type UpdatesOutcome,
  type UpdatesProgress,
  type UpdatesStatus,
  UPDATES_HOUR_MS
} from '@shared/updates'
import { newChapterEvents, updateNotificationCopy } from '@shared/updatesDetect'

/** A failed/offline run retries on its own after this long without touching the baseline. */
export const UPDATES_RETRY_MS = 15 * 60 * 1000

export interface UpdatesSettings {
  readonly intervalHours: number
  readonly skipCompleted: boolean
  readonly notify: boolean
}

export interface UpdatesCounts {
  readonly counts: ReadonlyMap<number, number>
  readonly titles: ReadonlyMap<number, string>
  readonly completed: ReadonlySet<number>
}

export interface UpdatesServiceDeps {
  readonly getSettings: () => Promise<UpdatesSettings>
  /** False when the OS says there is no network or the test-profile offline switch is on. */
  readonly isOnline: () => boolean
  /** The engine's own update job: starts it and returns its first status. */
  readonly startEngineUpdate: () => Promise<EngineLibraryUpdateStatus>
  /** Poll the running job (also covers an engine that answers only when it finishes). */
  readonly pollEngineUpdate: () => Promise<EngineLibraryUpdateStatus>
  /** Stop the running job (Cancel). */
  readonly stopEngineUpdate: () => Promise<void>
  /** Current library unread counts after the job finished. */
  readonly readCounts: () => Promise<UpdatesCounts>
  /** FR-EXT-06: refresh extension stores on the same schedule; best-effort. */
  readonly refreshExtensions?: () => Promise<void>
  readonly notify: (copy: string) => void
  readonly loadState: () => Promise<PersistedUpdatesState>
  readonly saveState: (state: PersistedUpdatesState) => Promise<void>
  readonly onChange?: (status: UpdatesStatus) => void
  readonly now?: () => number
  readonly pollIntervalMs?: number
}

export interface UpdatesService {
  /** Load the persisted baseline, publish the status and run the launch check when overdue. */
  start(): Promise<void>
  stop(): void
  /** Settings changed: re-read the interval and re-arm without losing the baseline. */
  reconfigure(): Promise<void>
  /** Manual "Update library". Returns how the run ended; never throws. */
  checkNow(): Promise<UpdatesOutcome>
  /** Ask the running job to stop; the active `checkNow` resolves as `cancelled`. */
  cancel(): Promise<void>
  status(): UpdatesStatus
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function createUpdatesService(deps: UpdatesServiceDeps): UpdatesService {
  const now = deps.now ?? Date.now
  const pollIntervalMs = deps.pollIntervalMs ?? 1000
  let settings: UpdatesSettings = { intervalHours: 12, skipCompleted: true, notify: true }
  let state: PersistedUpdatesState = { lastCheckAt: null, counts: new Map(), completed: new Set() }
  let running = false
  let progress: UpdatesProgress | null = null
  let lastOutcome: UpdatesOutcome | null = null
  let lastError: string | null = null
  let dueAt: number | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = true
  let cancelRequested = false
  let currentRun: Promise<UpdatesOutcome> | null = null

  function status(): UpdatesStatus {
    return {
      running,
      progress,
      lastCheckAt: state.lastCheckAt,
      lastOutcome,
      lastError,
      nextDueAt: isScheduleEnabled(settings.intervalHours) ? dueAt : null,
      intervalHours: settings.intervalHours
    }
  }

  function emit(): void {
    deps.onChange?.(status())
  }

  function clearTimer(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function armAt(at: number | null): void {
    clearTimer()
    if (at === null || stopped) {
      dueAt = isScheduleEnabled(settings.intervalHours) ? at : null
      return
    }
    dueAt = at
    const wait = Math.max(0, at - now())
    timer = setTimeout(() => {
      timer = null
      void checkNow()
    }, wait)
  }

  /** Re-arm from the persisted baseline: next due is lastCheckAt + interval, or now if overdue. */
  function armFromBaseline(): void {
    if (!isScheduleEnabled(settings.intervalHours)) {
      dueAt = null
      clearTimer()
      emit()
      return
    }
    const next = nextDueAt(state.lastCheckAt, settings.intervalHours, now())
    armAt(next)
    emit()
  }

  function applyProgress(next: EngineLibraryUpdateStatus): void {
    progress = {
      total: next.totalJobs,
      finished: next.finishedJobs,
      skipped: next.skippedMangas,
      currentTitle: next.runningTitle
    }
  }

  async function run(): Promise<UpdatesOutcome> {
    try {
      settings = await deps.getSettings()
    } catch {
      // Keep the last known settings; the run itself reports any real engine failure.
    }
    running = true
    progress = null
    lastError = null
    cancelRequested = false
    emit()

    const finish = (outcome: UpdatesOutcome, error: string | null = null): UpdatesOutcome => {
      running = false
      progress = null
      lastOutcome = outcome
      lastError = error
      return outcome
    }

    // Offline (owner 2026-12-21): skip silently, keep the old list and the old baseline.
    if (!deps.isOnline()) {
      finish('offline')
      armAt(now() + UPDATES_RETRY_MS)
      emit()
      return 'offline'
    }

    const startState: {
      settled: boolean
      status: EngineLibraryUpdateStatus | null
      error: unknown
    } = { settled: false, status: null, error: null }
    const startPromise = deps.startEngineUpdate().then(
      (value) => {
        startState.settled = true
        startState.status = value
        applyProgress(value)
      },
      (error: unknown) => {
        startState.settled = true
        startState.error = error
      }
    )

    try {
      // Poll while the job runs. The engine may answer the mutation immediately (jobs run in the
      // background) or only when it finishes; both shapes end here.
      for (;;) {
        if (cancelRequested) {
          try {
            await deps.stopEngineUpdate()
          } catch {
            // Cancel is best-effort; the engine stops on its own if it already finished.
          }
          break
        }
        if (startState.settled && startState.error !== null) break
        const first = startState.status
        if (startState.settled && first !== null && !first.isRunning) break
        await delay(pollIntervalMs)
        if (cancelRequested) continue
        const polled = await deps.pollEngineUpdate()
        applyProgress(polled)
        emit()
        if (startState.settled && !polled.isRunning) break
      }
      await startPromise
      if (startState.error !== null) throw startState.error

      if (cancelRequested) {
        finish('cancelled')
        armAt(now() + settings.intervalHours * UPDATES_HOUR_MS)
        emit()
        return 'cancelled'
      }

      // Completed: compare with the persisted baseline, notify, refresh extensions, save.
      const after = await deps.readCounts()
      const before = {
        counts: state.counts,
        ...(settings.skipCompleted ? { completed: state.completed } : {})
      }
      const events = newChapterEvents(before, after.counts, after.titles)
      const completed = settings.skipCompleted ? after.completed : new Set<number>()
      const checkedAt = now()
      state = { lastCheckAt: checkedAt, counts: after.counts, completed }
      try {
        await deps.saveState(state)
      } catch {
        // A failed save keeps the in-memory baseline; the next successful run tries again.
      }
      if (settings.notify) {
        const copy = updateNotificationCopy(events, after.titles)
        if (copy !== null) deps.notify(copy)
      }
      if (deps.refreshExtensions) {
        try {
          await deps.refreshExtensions()
        } catch {
          // FR-EXT-06: an extension refresh failure must not turn a finished check into a failure.
        }
      }
      finish('ok')
      if (isScheduleEnabled(settings.intervalHours)) {
        armAt(checkedAt + settings.intervalHours * UPDATES_HOUR_MS)
      } else {
        armAt(null)
      }
      emit()
      return 'ok'
    } catch (error) {
      await startPromise
      const detail = messageOf(error)
      finish('failed', detail)
      armAt(now() + UPDATES_RETRY_MS)
      emit()
      return 'failed'
    }
  }

  async function checkNow(): Promise<UpdatesOutcome> {
    if (currentRun !== null) return currentRun
    clearTimer()
    currentRun = run().finally(() => {
      currentRun = null
    })
    return currentRun
  }

  return {
    async start(): Promise<void> {
      stopped = false
      settings = await deps.getSettings()
      state = await deps.loadState()
      lastOutcome = null
      lastError = null
      if (!isScheduleEnabled(settings.intervalHours)) {
        armFromBaseline()
        return
      }
      if (isCheckDue(state.lastCheckAt, settings.intervalHours, now())) {
        void checkNow()
        return
      }
      armFromBaseline()
    },
    stop(): void {
      stopped = true
      clearTimer()
      dueAt = null
    },
    async reconfigure(): Promise<void> {
      settings = await deps.getSettings()
      if (running) {
        emit()
        return
      }
      if (!isScheduleEnabled(settings.intervalHours)) {
        armFromBaseline()
        return
      }
      if (isCheckDue(state.lastCheckAt, settings.intervalHours, now())) {
        void checkNow()
        return
      }
      armFromBaseline()
    },
    checkNow,
    async cancel(): Promise<void> {
      if (!running) return
      cancelRequested = true
    },
    status
  }
}
