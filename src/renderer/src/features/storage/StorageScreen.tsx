import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Database,
  Download,
  Folder,
  HardDrive,
  Image,
  Package,
  RefreshCw,
  Save,
  Clock,
  Trash2,
  CheckCircle
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'

import type { StorageUsage } from '@shared/setup'
import type { BackupImportPreview, BackupRecord, MangaDownloadSize, SchedulerStatus } from '@shared/api'
import { formatBytes } from '@shared/setup'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { ToolbarButton } from '@/components/ToolbarButton'
import { WindowBar } from '@/components/WindowBar'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/store/toasts'

/**
 * FR-DATA-01/04: the two folders, the four measured categories and the free space on the Data
 * drive. The Data folder is read-only here: the setup wizard owns the move (it copies the library
 * and relaunches), and changing it from Settings is a later stage.
 *
 * FR-DATA-06/07/08/09/13: backup and restore — create a manual backup, list the backup history,
 * restore from a backup (with a pre-restore safety copy), delete a backup, and configure
 * automatic backups (Off / Daily / Weekly, keep-last-3, custom folder).
 */
export function StorageScreen() {
  const api = window.api
  const queryClient = useQueryClient()
  const [changing, setChanging] = useState(false)
  const [downloadsChanged, setDownloadsChanged] = useState(false)
  const [clearing, setClearing] = useState(false)
  // FR-DATA-15: the engine-format import (Mihon/Tachiyomi .tachibk or an engine backup).
  const [importing, setImporting] = useState(false)
  const [importPreview, setImportPreview] = useState<BackupImportPreview | null>(null)

  // Backup state
  const [creating, setCreating] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [backups, setBackups] = useState<BackupRecord[]>([])
  const [loadingBackups, setLoadingBackups] = useState(false)
  const [schedulerStatus, setSchedulerStatus] = useState<SchedulerStatus | null>(null)
  const [loadingScheduler, setLoadingScheduler] = useState(false)

  // Settings edit state
  const [editingSettings, setEditingSettings] = useState(false)
  const [autoBackup, setAutoBackup] = useState<'off' | 'daily' | 'weekly'>('off')
  const [keepBackups, setKeepBackups] = useState(5)
  const [backupDir, setBackupDir] = useState<string | null>(null)

  // Confirm dialog state
  const [confirm, setConfirm] = useState<{
    open: boolean
    title: string
    description: string
    destructive: boolean
    confirmLabel?: string
    onConfirm: () => void
    onCancel: () => void
  } | null>(null)

  const usage = useQuery<StorageUsage>({
    queryKey: ['storage', 'usage'],
    queryFn: () => api.storageUsage()
  })

  async function refresh(force: boolean): Promise<void> {
    if (force) await api.storageUsage(true)
    await queryClient.invalidateQueries({ queryKey: ['storage', 'usage'] })
  }

  async function loadBackups(): Promise<void> {
    setLoadingBackups(true)
    try {
      const list = await api.backupList()
      setBackups(Array.from(list))
    } catch (cause) {
      toast.error('Could not load backup history', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoadingBackups(false)
    }
  }

  async function loadSchedulerStatus(): Promise<void> {
    setLoadingScheduler(true)
    try {
      const status = await api.backupSchedulerStatus()
      setSchedulerStatus(status)
    } catch {
      // Scheduler status is informational; never fail the screen because of it.
      setSchedulerStatus(null)
    } finally {
      setLoadingScheduler(false)
    }
  }

  // History and scheduler status load with the screen (FR-DATA-09/13) — without this the list
  // always looked empty and the next-due line never appeared until settings were saved once.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount load; the loaders own the loading flags
    void loadBackups()
    void loadSchedulerStatus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function changeDownloads(): Promise<void> {
    setChanging(true)
    try {
      const picked = await api.pickFolder('Choose the Downloads folder')
      if (picked.kind === 'cancelled') return
      if (picked.kind === 'failed') {
        toast.error('Could not use that folder', picked.message)
        return
      }
      const check = await api.setupCheckFolder(picked.path)
      if (!check.ok) {
        toast.error('That folder cannot be used', check.message ?? undefined)
        return
      }
      await api.settingsSet({ downloadsDir: picked.path })
      setDownloadsChanged(true)
      await refresh(true)
      toast.success('Downloads folder saved', 'Restart the engine so new downloads use it.')
    } catch (cause) {
      toast.error('Could not save the Downloads folder', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setChanging(false)
    }
  }

  async function createBackup(): Promise<void> {
    setCreating(true)
    try {
      await api.backupCreate()
      toast.success('Backup created', 'Your library data and settings are now archived.')
      await loadBackups()
    } catch (cause) {
      toast.error('Could not create backup', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setCreating(false)
    }
  }

  /** FR-DATA-15: main owns the file dialog; this only previews what the engine said. */
  async function previewImport(): Promise<void> {
    try {
      const preview = await api.backupPreviewImport()
      if (preview.kind === 'cancelled') return
      setImportPreview(preview)
    } catch (cause) {
      toast.error('Could not read that backup', cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function runImport(): Promise<void> {
    if (importPreview === null || importPreview.kind !== 'preview') return
    const filePath = importPreview.path
    setImportPreview(null)
    setImporting(true)
    try {
      await api.backupImportFile(filePath)
      toast.success('Backup imported', 'Your library was restored from the file.')
      await refresh(true)
      await loadBackups()
    } catch (cause) {
      toast.error('Could not import that backup', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setImporting(false)
    }
  }

  async function clearCovers(): Promise<void> {
    setClearing(true)
    try {
      const result = await api.storageClearCovers()
      queryClient.setQueryData(['storage', 'usage'], result.usage)
      toast.success(
        result.freedBytes > 0 ? `Freed ${formatBytes(result.freedBytes)}` : 'Cache was already empty',
        'Covers download again the next time you browse. Nothing else changes.'
      )
    } catch (cause) {
      toast.error('Could not clear the cover cache', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setClearing(false)
    }
  }

  async function clearPages(): Promise<void> {
    setClearing(true)
    try {
      const result = await api.storageClearPages()
      queryClient.setQueryData(['storage', 'usage'], result.usage)
      toast.success(
        result.freedBytes > 0 ? `Freed ${formatBytes(result.freedBytes)}` : 'Page cache was already empty',
        'Pages download again the next time you read. Downloads and progress are untouched.'
      )
    } catch (cause) {
      toast.error('Could not clear the page cache', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setClearing(false)
    }
  }

  async function restartEngine(): Promise<void> {
    try {
      await api.engineRestart()
      setDownloadsChanged(false)
      toast.info('Restarting the engine', 'New downloads will use the saved folder.')
    } catch (cause) {
      toast.error('Could not restart the engine', cause instanceof Error ? cause.message : String(cause))
    }
  }

  // ------------------------------------------------------------------
  // Backup settings
  // ------------------------------------------------------------------

  function openSettingsEditor(): void {
    // Read current storage settings fresh from the settings store.
    void api.settingsGet().then((settings) => {
      setAutoBackup(settings.storage.autoBackup)
      setKeepBackups(settings.storage.keepBackups)
      setBackupDir(settings.storage.backupDir)
      setEditingSettings(true)
    })
  }

  async function saveSettings(): Promise<void> {
    setEditingSettings(false)
    try {
      const current = await api.settingsGet()
      await api.settingsSet({
        storage: {
          cacheLimitMb: current.storage.cacheLimitMb,
          autoBackup,
          keepBackups,
          backupDir
        }
      })
      await api.backupSchedulerReconfigure()
      toast.success('Backup settings saved', 'Automatic backups are now configured.')
      await loadSchedulerStatus()
    } catch (cause) {
      toast.error('Could not save backup settings', cause instanceof Error ? cause.message : String(cause))
    }
  }

  async function chooseBackupDir(): Promise<void> {
    const picked = await api.pickFolder('Choose the backup folder')
    if (picked.kind === 'picked') {
      setBackupDir(picked.path)
    }
  }

  // ------------------------------------------------------------------
  // Backup history actions
  // ------------------------------------------------------------------

  function requestDelete(file: string): void {
    setConfirm({
      open: true,
      title: 'Delete backup?',
      description: `This will permanently delete “${file}”. It cannot be undone.`,
      destructive: true,
      onConfirm: () => {
        setConfirm(null)
        void deleteBackup(file)
      },
      onCancel: () => setConfirm(null)
    })
  }

  async function deleteBackup(file: string): Promise<void> {
    try {
      await api.backupDelete(file)
      toast.success('Backup deleted', file)
      await loadBackups()
    } catch (cause) {
      toast.error('Could not delete backup', cause instanceof Error ? cause.message : String(cause))
    }
  }

  function requestRestore(filePath: string): void {
    setConfirm({
      open: true,
      title: 'Restore from backup?',
      description:
        'This will replace your current library data and settings with the backup. ' +
        'A safety backup is made automatically before anything is replaced. This cannot be undone.',
      destructive: true,
      onConfirm: () => {
        setConfirm(null)
        void restoreBackup(filePath)
      },
      onCancel: () => setConfirm(null)
    })
  }

  async function restoreBackup(filePath: string): Promise<void> {
    setRestoring(true)
    try {
      const result = await api.backupRestore(filePath)
      if (result.rolledBack) {
        toast.error('Restore failed', 'Your current data was kept intact.')
      } else if (result.state === 'SUCCESS') {
        toast.success('Restore complete', `Restored ${result.mangaProgress} of ${result.totalManga} manga.`)
      } else {
        toast.success('Restore complete', 'Your data has been restored.')
      }
      await loadBackups()
    } catch (cause) {
      toast.error('Could not restore backup', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setRestoring(false)
    }
  }

  // ------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------

  const data = usage.data

  const nextDueLabel =
    schedulerStatus?.nextDue !== null && schedulerStatus?.nextDue !== undefined
      ? ` around ${new Date(schedulerStatus.nextDue).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : ' — scheduled'

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar
          testid="storage-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>

        <div className="mx-auto w-full max-w-4xl px-6 pt-5">
          <ScreenHeader
            icon={<HardDrive aria-hidden="true" className="size-5" />}
            title="Data and storage"
            subtitle="Where YomuVerse keeps its files, measured from this device."
            actions={
              <ToolbarButton
                variant="glass"
                testId="storage-refresh"
                label="Refresh"
                onClick={() => void refresh(true)}
                className="text-sm"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-3.5 ${usage.isFetching ? 'animate-spin' : ''}`}
                />
                {usage.isFetching ? 'Measuring…' : 'Refresh'}
              </ToolbarButton>
            }
          />
        </div>

        <div className="mx-auto w-full max-w-4xl px-6 pt-6 pb-8">

          {/* ------------------------------------------------------------------ */
          /* Folders                                                            */
          /* ------------------------------------------------------------------ */}
          <section className="mt-5 space-y-3" aria-label="Folders">
            <div className="rounded-card border border-border bg-surface-raised p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-accent/10 text-accent">
                  <Database aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Data folder</p>
                      <p className="mt-1 truncate font-mono text-xs" title={data?.dataDir}>
                        {data?.dataDir ?? '…'}
                      </p>
                    </div>
                    <span className="chip shrink-0 border border-border px-3 py-1 text-xs text-text-subtle">
                      Fixed for now
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-text-muted">
                    Chosen during setup, where YomuVerse copies the library and relaunches.
                    Changing it from here is a later stage.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-card border border-border bg-surface-raised p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-success/10 text-success">
                  <Folder aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Downloads folder</p>
                      <p className="mt-1 truncate font-mono text-xs" title={data?.downloadsDir}>
                        {data?.downloadsDir ?? '…'}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="storage-change-downloads"
                      disabled={changing}
                      onClick={() => void changeDownloads()}
                      className="hit-target shrink-0 cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
                    >
                      {changing ? 'Choosing…' : 'Change'}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-text-muted">
                    Changing this only affects new downloads. Existing files stay where they are.
                  </p>
                  {downloadsChanged ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-warning">
                        The engine still uses the previous folder.
                      </span>
                      <button
                        type="button"
                        data-testid="storage-restart-engine"
                        onClick={() => void restartEngine()}
                        className="hit-target cursor-pointer rounded-pill border border-warning/60 px-3 text-warning hover:bg-warning/10"
                      >
                        Restart the engine
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* FR-DATA-16: per-title sizes and deleting read chapters. */}
            <DownloadsByTitle onChanged={() => void refresh(true)} />
          </section>

          {/* ------------------------------------------------------------------ */
          /* Backup                                                             */
          /* ------------------------------------------------------------------ */}
          <section className="mt-6 space-y-4" aria-label="Backup">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <Save aria-hidden="true" className="size-4 text-accent" />
                <h2 className="text-sm font-semibold">Backup and restore</h2>
              </div>
              <button
                type="button"
                data-testid="storage-create-backup"
                disabled={creating}
                onClick={() =>
                  setConfirm({
                    open: true,
                    title: 'Create a backup?',
                    description:
                      'One .zip with the engine library backup, yomuverse.db (progress, favourites, bookmarks, history) and settings.json. Downloads, covers and caches are left out. Restore it from the list below.',
                    destructive: false,
                    confirmLabel: 'Create backup',
                    onConfirm: () => {
                      setConfirm(null)
                      void createBackup()
                    },
                    onCancel: () => setConfirm(null)
                  })
                }
                className="hit-target inline-flex cursor-pointer items-center gap-2 rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-60"
              >
                <Save aria-hidden="true" className={`size-3.5 ${creating ? 'animate-spin' : ''}`} />
                {creating ? 'Creating…' : 'Create backup'}
              </button>
              {/* FR-DATA-15: the engine reads Mihon/Tachiyomi .tachibk files; main owns the dialog. */}
              <button
                type="button"
                data-testid="storage-import-backup"
                disabled={importing}
                onClick={() => void previewImport()}
                className="hit-target inline-flex cursor-pointer items-center gap-2 rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-60"
              >
                <Package aria-hidden="true" className={`size-3.5 ${importing ? 'animate-spin' : ''}`} />
                {importing ? 'Importing…' : 'Import Mihon/Tachiyomi backup'}
              </button>
            </div>

            <p className="mt-1 text-xs text-text-muted">
              One archive holds the engine backup, your library database and settings. Downloads
              and cover caches are not included — they rebuild on demand.
            </p>

            {/* Auto-backup settings */}
            <div className="mt-4 rounded-card border border-border bg-surface-raised p-4">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                  Automatic backups
                </h3>
                <button
                  type="button"
                  onClick={() => void openSettingsEditor()}
                  className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
                >
                  Configure
                </button>
              </div>
              <p className="text-xs text-text-muted mb-3">
                When enabled, YomuVerse makes an automatic backup on a daily or weekly schedule.
                Automatic copies always keep the newest 3, regardless of your manual history limit.
              </p>
              {schedulerStatus !== null && (
                <div className="flex items-center gap-3 text-xs text-text-muted">
                  <Clock aria-hidden="true" className="size-3.5" />
                  <span>
                    {schedulerStatus.enabled
                      ? `Next automatic backup${nextDueLabel}`
                      : 'Automatic backups are off'}
                  </span>
                  {schedulerStatus.lastAutomatic && (
                    <span>
                      · Last automatic{' '}
                      {new Date(schedulerStatus.lastAutomatic.createdAt).toLocaleDateString()}
                    </span>
                  )}
                </div>
              )}
              {!schedulerStatus && loadingScheduler ? (
                <p className="text-xs text-text-muted">Loading scheduler status…</p>
              ) : null}
            </div>

            {/* Backup history */}
            <div className="mt-4 rounded-card border border-border bg-surface-raised p-4">
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                  Backup history
                </h3>
              </div>
              {loadingBackups ? (
                <p className="text-xs text-text-muted">Loading backup history…</p>
              ) : backups.length === 0 ? (
                <p className="text-xs text-text-muted">No backups yet. Create your first backup above.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {backups.map((backup) => (
                    <li
                      key={backup.file}
                      className="flex flex-col gap-2 py-3 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">{backup.file}</p>
                          <p className="mt-1 text-xs text-text-muted tabular-nums">
                            {formatBytes(backup.bytes)} · {backup.kind}
                            {` · ${new Date(backup.createdAt).toLocaleString()}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid={`storage-restore-${backup.file}`}
                            disabled={restoring}
                            onClick={() => void requestRestore(backup.path)}
                            className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-60"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            data-testid={`storage-delete-${backup.file}`}
                            onClick={() => void requestDelete(backup.file)}
                            className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-danger hover:text-danger"
                          >
                            <Trash2 aria-hidden="true" className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* ------------------------------------------------------------------ */
          /* Disk usage                                                         */
          /* ------------------------------------------------------------------ */}
          <section className="mt-6" aria-label="Disk usage">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive aria-hidden="true" className="size-4 text-accent" />
                <h2 className="text-sm font-semibold">Disk usage</h2>
              </div>
              <span className="text-xs text-text-subtle">
                {data ? `${formatBytes(data.totalBytes)} in YomuVerse` : 'Measuring…'}
              </span>
            </div>
            {usage.isError ? (
              <p
                role="alert"
                className="mt-2 rounded-card border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger"
              >
                Could not measure disk usage:{' '}
                {usage.error instanceof Error ? usage.error.message : String(usage.error)}
              </p>
            ) : null}

            <div className="mt-3 rounded-card border border-border bg-surface-raised p-4">
              <div
                role="img"
                aria-label={
                  data
                    ? `Measured ${formatBytes(data.totalBytes)}: ${USAGE_PARTS.map(
                        (part) => `${part.label} ${formatBytes(data[part.field])}`
                      ).join(', ')}`
                    : 'Waiting for the first measurement'
                }
                className="flex h-2.5 overflow-hidden rounded-pill bg-surface"
              >
                {data
                  ? USAGE_PARTS.map((part) => (
                      <span
                        key={part.key}
                        className={part.bar}
                        style={{ width: `${shareOf(data, part) * 100}%` }}
                      />
                    ))
                  : null}
              </div>

              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                {USAGE_PARTS.map((part) => (
                  <li
                    key={part.key}
                    className="flex items-center gap-1.5 text-xs text-text-muted"
                  >
                    <span aria-hidden="true" className={`size-2 rounded-[2px] ${part.bar}`} />
                    {part.label}
                    <span className="text-text-subtle tabular-nums">
                      {data ? formatBytes(data[part.field]) : '…'}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3 text-xs">
                <span className="text-text-muted">
                  <span data-testid="storage-total" className="font-mono text-text">
                    {data ? formatBytes(data.totalBytes) : '…'}
                  </span>{' '}
                  measured
                  {data ? ` · ${formatBytes(data.freeBytes)} free on the Data drive` : ''}
                </span>
                <span className="text-text-subtle">
                  {data ? `measured ${new Date(data.measuredAt).toLocaleTimeString()}` : null}
                </span>
              </div>

              {data && data.totalDiskBytes > 0 ? (
                <div
                  role="img"
                  aria-label={`${formatBytes(data.totalDiskBytes - data.freeBytes)} of ${formatBytes(data.totalDiskBytes)} used on the Data drive`}
                  className="mt-3 h-1.5 overflow-hidden rounded-pill bg-surface"
                >
                  <div
                    className="h-full rounded-pill bg-accent/70"
                    style={{
                      width: `${Math.min(
                        100,
                        ((data.totalDiskBytes - data.freeBytes) / data.totalDiskBytes) * 100
                      ).toFixed(2)}%`
                    }}
                  />
                </div>
              ) : null}

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {USAGE_PARTS.map((part) => (
                  <UsageCard
                    key={part.key}
                    icon={part.icon}
                    chip={part.chip}
                    label={part.label}
                    bytes={data?.[part.field]}
                    hint={part.hint}
                    share={data ? shareOf(data, part) : undefined}
                  >
                    {part.key === 'page' || part.key === 'cover' ? (
                      <button
                        type="button"
                        data-testid={part.key === 'page' ? 'storage-clear-pages' : 'storage-clear-covers'}
                        onClick={() => void (part.key === 'page' ? clearPages() : clearCovers())}
                        disabled={clearing}
                        className="mt-3 hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:bg-surface hover:text-text disabled:cursor-wait disabled:opacity-60"
                      >
                        {clearing
                          ? 'Clearing…'
                          : part.key === 'page'
                            ? 'Clear page cache'
                            : 'Clear cover cache'}
                      </button>
                    ) : null}
                  </UsageCard>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Confirm dialog */}
      {confirm && (
        <ConfirmDialog
          open={confirm.open}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel ?? (confirm.destructive ? 'Delete' : 'Restore')}
          cancelLabel="Cancel"
          destructive={confirm.destructive}
          onConfirm={confirm.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}

      {/* FR-DATA-15: the pre-import preview, counts and missing sources included. */}
      <ConfirmDialog
        open={importPreview !== null}
        title="Import this backup?"
        description={
          importPreview !== null && importPreview.kind === 'preview'
            ? importDescription(importPreview)
            : undefined
        }
        confirmLabel="Import"
        onConfirm={() => void runImport()}
        onCancel={() => setImportPreview(null)}
      />

      {/* Settings editor dialog */}
      {editingSettings && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6"
          onClick={() => setEditingSettings(false)}
          role="presentation"
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="backup-settings-title"
            data-testid="backup-settings-dialog"
            className="card w-full max-w-md p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="backup-settings-title" className="text-base font-semibold">
              Automatic backup settings
            </h2>
            <p className="mt-2 text-sm text-text-muted">
              Choose how often YomuVerse makes an automatic backup, and where to keep them.
            </p>
            <div className="mt-5 space-y-4">
              <div>
                <p className="text-xs font-medium text-text-muted">Backup frequency</p>
                <div className="mt-1.5 flex flex-col gap-2">
                  {(['off', 'daily', 'weekly'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={autoBackup === value}
                      onClick={() => setAutoBackup(value)}
                      className={`hit-target cursor-pointer flex items-center gap-2 rounded-pill border px-3 py-1.5 text-sm transition-colors ${
                        autoBackup === value
                          ? 'border-accent bg-accent/10 text-accent'
                          : 'border-border text-text-muted hover:border-accent hover:text-text'
                      }`}
                    >
                      {value === 'off' ? 'Off' : value === 'daily' ? 'Daily' : 'Weekly'}
                      {autoBackup === value && (
                        <CheckCircle aria-hidden="true" className="ml-auto size-3.5 text-accent" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">Keep manual backups</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    id="storage-keep-backups"
                    type="number"
                    min="1"
                    max="50"
                    value={keepBackups}
                    onChange={(e) => setKeepBackups(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                    className="rounded-pill border border-border bg-surface px-3 py-1.5 text-sm w-20"
                  />
                  <span className="text-xs text-text-muted">copies</span>
                </div>
                <p className="mt-1 text-xs text-text-subtle">
                  Manual backups you create are kept up to this limit; older ones are removed.
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-text-muted">Backup folder</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <p className="truncate font-mono text-xs text-text-muted">
                    {backupDir ?? '(default: under the Data folder)'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void chooseBackupDir()}
                    className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    Choose
                  </button>
                </div>
                <p className="mt-1 text-xs text-text-subtle">
                  Where automatic backups are saved. Defaults to a “backups” folder under your
                  Data folder.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSettings(false)}
                className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveSettings()}
                className="hit-target cursor-pointer rounded-pill px-4 text-sm font-semibold btn-primary"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

type UsageField =
  | 'libraryBytes'
  | 'extensionsBytes'
  | 'downloadsBytes'
  | 'pageCacheBytes'
  | 'coverCacheBytes'

interface UsagePart {
  readonly key: string
  readonly label: string
  readonly field: UsageField
  readonly hint: string
  readonly bar: string
  readonly chip: string
  readonly icon: LucideIcon
}

/**
 * The five measured categories, in the order the composition bar paints them. One list drives
 * the bar, the legend and the cards, so a category can never be missing from one of the three.
 */
const USAGE_PARTS: readonly UsagePart[] = [
  {
    key: 'library',
    label: 'Library data',
    field: 'libraryBytes',
    hint: 'YomuVerse and engine databases',
    bar: 'bg-accent',
    chip: 'bg-accent/10 text-accent',
    icon: Database
  },
  {
    key: 'extensions',
    label: 'Extensions',
    field: 'extensionsBytes',
    hint: 'Installed engine extensions (.jar)',
    bar: 'bg-accent-purple',
    chip: 'bg-accent-purple/10 text-accent-purple',
    icon: Package
  },
  {
    key: 'downloads',
    label: 'Downloads',
    field: 'downloadsBytes',
    hint: 'Chapters saved for offline reading',
    bar: 'bg-success',
    chip: 'bg-success/10 text-success',
    icon: Download
  },
  {
    key: 'page',
    label: 'Page cache',
    field: 'pageCacheBytes',
    hint: 'Engine-owned, temporary',
    bar: 'bg-warning',
    chip: 'bg-warning/10 text-warning',
    icon: Image
  },
  {
    key: 'cover',
    label: 'Cover cache',
    field: 'coverCacheBytes',
    hint: 'Rebuilt on demand — safe to clear',
    bar: 'bg-text-subtle',
    chip: 'bg-surface text-text-muted',
    icon: Image
  }
]

/** A category's share of the measured total, 0..1. A zero total has no shares. */
function shareOf(data: StorageUsage, part: UsagePart): number {
  return data.totalBytes > 0 ? data[part.field] / data.totalBytes : 0
}

function UsageCard({
  icon: Icon,
  chip,
  label,
  bytes,
  hint,
  share,
  children
}: {
  icon: LucideIcon
  chip: string
  label: string
  bytes?: number
  hint: string
  share?: number
  children?: ReactNode
}) {
  const shareText =
    share === undefined
      ? ''
      : share > 0 && share < 0.005
        ? ' · <1% of measured'
        : ` · ${Math.round(share * 100)}% of measured`

  return (
    <div className="rounded-card border border-border bg-surface-raised p-4 transition-colors duration-200 hover:border-accent/40">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-text-muted">{label}</p>
        <span className={`grid size-7 shrink-0 place-items-center rounded-pill ${chip}`}>
          <Icon aria-hidden="true" className="size-3.5" />
        </span>
      </div>
      <p
        className="mt-1.5 text-lg font-semibold tabular-nums"
        data-testid={`storage-${label.toLowerCase().replace(/\s+/gu, '-')}`}
      >
        {bytes === undefined ? '…' : formatBytes(bytes)}
      </p>
      <p className="mt-1 text-xs text-text-subtle">
        {hint}
        {shareText}
      </p>
      {children}
    </div>
  )
}

/**
 * FR-DATA-15: the preview sentence. Counts come from the file itself, read before anything is
 * written; missing extensions are named afterwards on the Extensions screen, never silently.
 */
function importDescription(preview: Extract<BackupImportPreview, { kind: 'preview' }>): string {
  const sources = preview.sourceIds.length
  const titles = `${preview.titles} title${preview.titles === 1 ? '' : 's'}`
  const categories = `${preview.categories} categor${preview.categories === 1 ? 'y' : 'ies'}`
  const from = `${sources} source${sources === 1 ? '' : 's'}`
  return `Restores ${titles} and ${categories} from ${from}. Read state and history come with the titles the file carries. Missing extensions can be installed from Extensions afterwards.`
}

/**
 * FR-DATA-16: the storage manager's download list. Sizes come from one walk of the Downloads
 * folder grouped per title; deleting targets only chapters the engine already stores and marks
 * read, so this never removes something the reader might still want.
 */
function DownloadsByTitle({ onChanged }: { onChanged: () => void }) {
  const api = window.api
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [pending, setPending] = useState<{ ids: number[]; titles: number; bytes: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const sizes = useQuery<readonly MangaDownloadSize[]>({
    queryKey: ['storage', 'downloadsByManga'],
    queryFn: () => api.storageDownloadsByManga()
  })
  const rows = (sizes.data ?? []).slice(0, 20)

  const toggle = (key: string): void => {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  /** Collect the read+stored chapter ids behind the selection, and the size it would free. */
  async function prepare(): Promise<void> {
    if (selected.size === 0 || busy) return
    setBusy(true)
    try {
      const downloaded = await api.downloadsDownloaded()
      if (!downloaded.ok) {
        toast.error('Could not read your downloads', downloaded.error.message)
        return
      }
      const idByTitle = new Map<string, number>()
      for (const chapter of downloaded.data.chapters) {
        idByTitle.set(chapter.manga.title, chapter.manga.id)
      }
      const ids: number[] = []
      let titles = 0
      for (const key of selected) {
        const row = rows.find((entry) => entry.key === key)
        const mangaId = row ? idByTitle.get(row.title) : undefined
        if (mangaId === undefined) continue
        const details = await api.discoveryDetails(mangaId)
        if (!details.ok) continue
        const read = details.data.chapters
          .filter((chapter) => chapter.isRead === true && chapter.isDownloaded === true)
          .map((chapter) => chapter.id)
        if (read.length > 0) {
          ids.push(...read)
          titles += 1
        }
      }
      if (ids.length === 0) {
        toast.info('Nothing to delete', 'No downloaded chapter in that selection is marked read.')
        return
      }
      const bytes = rows
        .filter((row) => selected.has(row.key))
        .reduce((sum, row) => sum + row.bytes, 0)
      setPending({ ids, titles, bytes })
    } finally {
      setBusy(false)
    }
  }

  async function remove(): Promise<void> {
    if (pending === null) return
    const { ids } = pending
    setPending(null)
    setBusy(true)
    try {
      const result = await api.downloadsDeleteFiles(ids)
      if (!result.ok) {
        toast.error('Could not delete those chapters', result.error.message)
        return
      }
      toast.success('Deleted read chapters', `${ids.length} chapter${ids.length === 1 ? '' : 's'} removed.`)
      setSelected(new Set())
      await sizes.refetch()
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="rounded-card border border-border bg-surface-raised p-4"
      data-testid="storage-downloads-by-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Downloads by title</p>
          <p className="mt-1 text-xs text-text-muted">
            Biggest consumers first. Select titles, then delete the chapters you have already read.
          </p>
        </div>
        <button
          type="button"
          data-testid="storage-delete-read-downloads"
          disabled={selected.size === 0 || busy}
          onClick={() => void prepare()}
          className="hit-target shrink-0 cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-danger hover:text-danger disabled:opacity-50"
        >
          {busy ? 'Working…' : 'Delete read chapters'}
        </button>
      </div>

      {sizes.isLoading ? (
        <p className="mt-3 text-xs text-text-subtle">Measuring…</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-xs text-text-subtle">Nothing downloaded yet.</p>
      ) : (
        <ul className="mt-3 space-y-0.5">
          {rows.map((row) => (
            <li key={row.key}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-xs transition-colors hover:bg-white/5">
                <input
                  type="checkbox"
                  checked={selected.has(row.key)}
                  onChange={() => toggle(row.key)}
                  data-testid={`storage-title-${row.key}`}
                  className="size-3.5 shrink-0 cursor-pointer accent-[var(--color-accent)]"
                />
                <span className="min-w-0 flex-1 truncate">{row.title}</span>
                <span className="hidden max-w-32 truncate text-text-subtle sm:block">{row.source}</span>
                <span className="w-16 shrink-0 text-right font-mono tabular-nums">
                  {formatBytes(row.bytes)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pending !== null}
        title="Delete downloaded chapters that are read?"
        description={
          pending === null
            ? undefined
            : `${pending.ids.length} read chapter${pending.ids.length === 1 ? '' : 's'} across ${pending.titles} title${pending.titles === 1 ? '' : 's'}, about ${formatBytes(pending.bytes)}. This cannot be undone.`
        }
        confirmLabel="Delete"
        destructive
        onConfirm={() => void remove()}
        onCancel={() => setPending(null)}
      />
    </div>
  )
}
