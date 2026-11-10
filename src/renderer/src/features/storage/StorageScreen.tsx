import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Database, Download, Folder, HardDrive, Image, Package, RefreshCw } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import type { StorageUsage } from '@shared/setup'
import { formatBytes } from '@shared/setup'
import { TopBar } from '@/components/TopBar'
import { toast } from '@/store/toasts'

/**
 * FR-DATA-01/04: the two folders, the four measured categories and the free space on the Data
 * drive. The Data folder is read-only here: the setup wizard owns the move (it copies the library
 * and relaunches), and changing it from Settings is a later stage.
 */
export function StorageScreen() {
  const api = window.api
  const queryClient = useQueryClient()
  const [changing, setChanging] = useState(false)
  const [downloadsChanged, setDownloadsChanged] = useState(false)
  const [clearing, setClearing] = useState(false)

  const usage = useQuery<StorageUsage>({
    queryKey: ['storage', 'usage'],
    queryFn: () => api.storageUsage()
  })

  async function refresh(force: boolean): Promise<void> {
    if (force) await api.storageUsage(true)
    await queryClient.invalidateQueries({ queryKey: ['storage', 'usage'] })
  }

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

  /**
   * Covers are derived data, so this needs no confirmation dialog: nothing in the library,
   * downloads or reading positions can be lost. The numbers are re-measured immediately, which
   * is also the honest way to show what was actually freed.
   */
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

  async function restartEngine(): Promise<void> {
    try {
      await api.engineRestart()
      setDownloadsChanged(false)
      toast.info('Restarting the engine', 'New downloads will use the saved folder.')
    } catch (cause) {
      toast.error('Could not restart the engine', cause instanceof Error ? cause.message : String(cause))
    }
  }

  const data = usage.data

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Data and storage">
        <button
          type="button"
          data-testid="storage-refresh"
          onClick={() => void refresh(true)}
          className="hit-target inline-flex cursor-pointer items-center gap-2 rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          <RefreshCw
            aria-hidden="true"
            className={`size-3.5 ${usage.isFetching ? 'animate-spin' : ''}`}
          />
          {usage.isFetching ? 'Measuring…' : 'Refresh'}
        </button>
      </TopBar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-6 py-6">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-card border border-border bg-surface-raised text-accent">
              <HardDrive aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="text-sm text-text-muted">
                Where YomuVerse keeps its files, and how much room they take.
              </p>
              <p className="mt-0.5 text-xs text-text-subtle">
                Measured from the files on this device.
              </p>
            </div>
          </div>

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
          </section>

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
            </div>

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
                  {part.key === 'cover' ? (
                    <button
                      type="button"
                      data-testid="storage-clear-covers"
                      onClick={() => void clearCovers()}
                      disabled={clearing}
                      className="mt-3 hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:bg-surface hover:text-text disabled:cursor-wait disabled:opacity-60"
                    >
                      {clearing ? 'Clearing…' : 'Clear cache'}
                    </button>
                  ) : null}
                </UsageCard>
              ))}
            </div>
          </section>
        </div>
      </div>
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
