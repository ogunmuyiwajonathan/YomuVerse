/**
 * Automatic backup scheduler (FR-DATA-08 + FR-DATA-13).
 *
 * Runs `createBackup` with kind `'auto'` on a daily or weekly cadence, controlled by
 * `settings.storage.autoBackup`. Automatic copies keep the newest 3 regardless of the
 * manual-history `keepBackups` setting — pruning lives in `backup.pruneBackups`
 * (`AUTOMATIC_KEEP`), so this module only schedules and calls.
 *
 * The scheduler is deliberately dumb: it reads settings on each tick, arms its timer on
 * `start()`, re-arms on `reconfigure()`, and disarms on `stop()`. The caller owns process
 * lifecycle (start on launch, stop on quit) and reconfiguration (call `reconfigure` after
 * `settings:set`).
 */

import { pruneBackups, type BackupRecord } from './backup'
import { resolveBackupDir } from './backup'
import type { SettingsService } from './service'

export interface BackupSchedulerDeps {
  settings: SettingsService
  /** Create one full backup. Receives the resolved dir, kind, app version, keep count, clock. */
  createFullBackup: (
    dir: string,
    kind: 'auto',
    appVersion: string,
    keepManual: number,
    now: Date
  ) => Promise<BackupRecord>
  /** The app version written into each backup manifest. */
  appVersion: string
  /** Override clock for tests. Defaults to `() => new Date()`. */
  now?: () => Date
}

export interface BackupScheduler {
  start(): void
  stop(): void
  reconfigure(): Promise<void>
  nextDue(): Date | null
  status(lastAutomatic: BackupRecord | null): {
    readonly enabled: boolean
    readonly intervalMs: number | null
    readonly nextDue: Date | null
    readonly lastAutomatic: BackupRecord | null
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1_000
const MS_PER_WEEK = 7 * MS_PER_DAY

function intervalFor(autoBackup: string): number | null {
  switch (autoBackup) {
    case 'daily':
      return MS_PER_DAY
    case 'weekly':
      return MS_PER_WEEK
    default:
      return null
  }
}

export function createBackupScheduler(deps: BackupSchedulerDeps): BackupScheduler {
  const now = deps.now ?? (() => new Date())
  let timer: ReturnType<typeof setTimeout> | null = null
  let nextDueValue: Date | null = null

  function clear(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    nextDueValue = null
  }

  async function resolveBackupDirectory(): Promise<string> {
    const [dataDir, saved] = await Promise.all([
      deps.settings.dataDir(),
      deps.settings.get()
    ])
    return resolveBackupDir(dataDir, saved.storage.backupDir)
  }

  /** Read settings, clear any timer, and arm the next one. */
  async function arm(): Promise<void> {
    clear()
    const saved = await deps.settings.get()
    const interval = intervalFor(saved.storage.autoBackup)
    if (interval === null) return
    nextDueValue = new Date(now().getTime() + interval)
    timer = setTimeout(() => tick(), interval)
  }

  /** Create one automatic backup, prune to the newest 3, then re-arm. */
  async function tick(): Promise<void> {
    try {
      const [dir, saved] = await Promise.all([
        resolveBackupDirectory(),
        deps.settings.get()
      ])
      const record = await deps.createFullBackup(
        dir,
        'auto',
        deps.appVersion,
        saved.storage.keepBackups,
        now()
      )
      await pruneBackups({ dir, keepManual: saved.storage.keepBackups })
      console.log(`[backup] automatic backup created: ${record.file} (${record.bytes} bytes)`)
    } catch (error) {
      // A failed scheduled backup must not crash the app; log and keep ticking.
      console.error(
        `[backup] automatic backup failed: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      await arm()
    }
  }

  return {
    start: () => {
      void arm()
    },
    stop: () => {
      clear()
    },
    reconfigure: () => arm(),
    nextDue: () => nextDueValue,
    status: (lastAutomatic: BackupRecord | null) => ({
      enabled: nextDueValue !== null,
      intervalMs: nextDueValue !== null ? nextDueValue.getTime() - now().getTime() : null,
      nextDue: nextDueValue,
      lastAutomatic
    })
  }
}
