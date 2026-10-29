import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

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
          className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          Refresh
        </button>
      </TopBar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-6 py-6">
          <p className="text-sm text-text-muted">
            Where YomuVerse keeps its files, and how much room they take.
          </p>

          <section className="mt-5 space-y-3" aria-label="Folders">
            <div className="rounded-card bg-surface-raised p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Data folder</p>
                  <p className="mt-1 truncate font-mono text-xs" title={data?.dataDir}>
                    {data?.dataDir ?? '…'}
                  </p>
                </div>
                <span className="chip px-3 py-1 text-xs text-text-subtle">Fixed for now</span>
              </div>
              <p className="mt-2 text-xs text-text-muted">
                Chosen during setup, where YomuVerse copies the library and relaunches. Changing it from
                here is a later stage.
              </p>
            </div>

            <div className="rounded-card bg-surface-raised p-4">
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
                  className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
                >
                  {changing ? 'Choosing…' : 'Change'}
                </button>
              </div>
              <p className="mt-2 text-xs text-text-muted">
                Changing this only affects new downloads. Existing files stay where they are.
              </p>
              {downloadsChanged ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-warning">The engine still uses the previous folder.</span>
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
          </section>

          <section className="mt-6" aria-label="Disk usage">
            <h2 className="text-sm font-semibold">Disk usage</h2>
            {usage.isError ? (
              <p role="alert" className="mt-2 rounded-card border border-danger/50 bg-danger/10 px-3 py-2 text-sm text-danger">
                Could not measure disk usage: {usage.error instanceof Error ? usage.error.message : String(usage.error)}
              </p>
            ) : null}

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <UsageCard label="Library data" bytes={data?.libraryBytes} hint="YomuVerse and engine databases" />
              <UsageCard label="Extensions" bytes={data?.extensionsBytes} hint="Installed engine extensions (.jar)" />
              <UsageCard label="Downloads" bytes={data?.downloadsBytes} hint="Chapters saved for offline reading" />
              <UsageCard label="Page cache" bytes={data?.pageCacheBytes} hint="Engine-owned, temporary" />
              <UsageCard label="Cover cache" bytes={data?.coverCacheBytes} hint="Rebuilt on demand — safe to clear">
                <button
                  type="button"
                  data-testid="storage-clear-covers"
                  onClick={() => void clearCovers()}
                  disabled={clearing}
                  className="mt-3 hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:bg-surface hover:text-text disabled:cursor-wait disabled:opacity-60"
                >
                  {clearing ? 'Clearing…' : 'Clear cache'}
                </button>
              </UsageCard>
            </div>

            <div className="mt-3 rounded-card bg-surface-raised p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">Measured total</span>
                <span data-testid="storage-total" className="font-mono">
                  {data ? formatBytes(data.totalBytes) : '…'}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 text-xs text-text-muted">
                <span>{data ? `${formatBytes(data.freeBytes)} free on the Data drive` : 'Measuring…'}</span>
                <span>{data ? `measured ${new Date(data.measuredAt).toLocaleTimeString()}` : null}</span>
              </div>
              {data && data.totalDiskBytes > 0 ? (
                <div
                  role="img"
                  aria-label={`${formatBytes(data.totalDiskBytes - data.freeBytes)} of ${formatBytes(data.totalDiskBytes)} used on the Data drive`}
                  className="mt-3 h-1.5 overflow-hidden rounded-pill bg-surface"
                >
                  <div
                    className="h-full rounded-pill bg-accent"
                    style={{ width: `${Math.min(100, ((data.totalDiskBytes - data.freeBytes) / data.totalDiskBytes) * 100).toFixed(2)}%` }}
                  />
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function UsageCard({
  label,
  bytes,
  hint,
  children
}: {
  label: string
  bytes?: number
  hint: string
  children?: React.ReactNode
}) {
  return (
    <div className="rounded-card bg-surface-raised p-4">
      <p className="text-xs font-medium text-text-muted">{label}</p>
      <p className="mt-1 text-lg font-semibold" data-testid={`storage-${label.toLowerCase().replace(/\s+/gu, '-')}`}>
        {bytes === undefined ? '…' : formatBytes(bytes)}
      </p>
      <p className="mt-1 text-xs text-text-subtle">{hint}</p>
      {children}
    </div>
  )
}
