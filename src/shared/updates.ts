/**
 * Shared vocabulary for the library update check (FR-UPD-01/02/04/05).
 *
 * The main process owns the clock, the engine call and the persisted snapshot; the renderer only
 * renders the status it is sent. Keeping the schedule rules here makes them testable without
 * Electron or a real clock.
 */

/** One engine library-update job's progress, as the Updates screen shows it. */
export interface UpdatesProgress {
  /** Jobs the engine planned for this run. 0 while the run is still starting. */
  readonly total: number
  /** Jobs the engine reported finished so far. */
  readonly finished: number
  /** Titles the engine skipped (completed / not-updated categories). */
  readonly skipped: number
  /** The title the engine is working on right now, when it says. */
  readonly currentTitle: string | null
}

/** How a finished check ended. `offline` and `cancelled` do not advance the schedule. */
export type UpdatesOutcome = 'ok' | 'cancelled' | 'failed' | 'offline'

export interface UpdatesStatus {
  readonly running: boolean
  readonly progress: UpdatesProgress | null
  /** Epoch ms of the last successful online check (persisted across launches). */
  readonly lastCheckAt: number | null
  readonly lastOutcome: UpdatesOutcome | null
  readonly lastError: string | null
  /** Epoch ms of the next scheduled check, or null when the schedule is off (interval 0). */
  readonly nextDueAt: number | null
  /** The configured interval (0 = manual only). */
  readonly intervalHours: number
}

export const UPDATES_HOUR_MS = 60 * 60 * 1000

/** The default schedule: every 12 hours, checked again on launch when overdue. */
export const DEFAULT_UPDATES_INTERVAL_HOURS = 12

/** Interval 0 (or a nonsense value) means manual only: never due on a timer. */
export function isScheduleEnabled(intervalHours: number): boolean {
  return Number.isFinite(intervalHours) && intervalHours > 0
}

/**
 * Whether a check is due now. A title that has never been checked is due; otherwise the check is
 * due once the interval since the last successful check has elapsed (owner 2026-12-21: on launch
 * when the last check was over 12 hours ago, and every 12 hours while the app or tray runs).
 */
export function isCheckDue(
  lastCheckAt: number | null,
  intervalHours: number,
  now: number
): boolean {
  if (!isScheduleEnabled(intervalHours)) return false
  if (lastCheckAt === null) return true
  return now - lastCheckAt >= intervalHours * UPDATES_HOUR_MS
}

/**
 * When the next scheduled check is due. `null` when the schedule is off. With no previous check
 * the answer is "now", which is what makes a first launch check straight away.
 */
export function nextDueAt(
  lastCheckAt: number | null,
  intervalHours: number,
  now: number
): number | null {
  if (!isScheduleEnabled(intervalHours)) return null
  if (lastCheckAt === null) return now
  return lastCheckAt + intervalHours * UPDATES_HOUR_MS
}

/** 0..1 for a progress bar; null when the engine has not reported a job count yet. */
export function progressFraction(progress: UpdatesProgress | null): number | null {
  if (progress === null || progress.total <= 0) return null
  return Math.min(1, Math.max(0, progress.finished / progress.total))
}

/** Plain-language line under the progress bar. */
export function progressLabel(progress: UpdatesProgress | null): string {
  if (progress === null) return 'Starting update…'
  if (progress.total <= 0) return 'Starting update…'
  const done = Math.min(progress.total, progress.finished + progress.skipped)
  return `Checking library… ${done} of ${progress.total}`
}
