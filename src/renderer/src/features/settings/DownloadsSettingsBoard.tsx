import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { toast } from '@/store/toasts'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { localSourceSummary, type LocalSourceStatus } from '@shared/localSource'
import type { StorageUsage } from '@shared/setup'

type DownloadsSettings = Settings['downloads']

/**
 * FR-SET-04: the downloader's four preferences. They live in `settings.json` beside the other
 * profile choices, so a restart keeps them. The engine owns the queue itself: the 1..8 concurrency
 * preference is stored-only (D-99) and never silently reconfigures the JVM. Source parallelism is
 * different — it is an explicit knob written to server.conf at the next launch.
 */
export function DownloadsSettingsBoard() {
  const [settings, setSettings] = useState<DownloadsSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [localDir, setLocalDir] = useState<string | null>(null)
  const [localStatus, setLocalStatus] = useState<LocalSourceStatus | null>(null)
  const [localBusy, setLocalBusy] = useState(false)
  /** FR-DL-09: the measured downloads size, for the cap warning the storage cap needs. */
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  /** FR-DL-09: deleting after reading is permanent, so turning it on asks first (FR-UI-06). */
  const [confirmAutoDelete, setConfirmAutoDelete] = useState(false)

  useEffect(() => {
    let active = true
    void window.api
      .settingsGet()
      .then((value) => {
        if (!active) return
        setSettings(value.downloads)
        setLocalDir(value.localSourceDir)
      })
      .catch(() => {
        if (active) setSettings(DEFAULT_SETTINGS.downloads)
      })
    void window.api
      .storageUsage()
      .then((value) => {
        if (active) setUsage(value)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  async function write(patch: Partial<DownloadsSettings>): Promise<void> {
    if (settings === null) return
    const next = { ...settings, ...patch }
    // Paint first: a tick has to answer on the click, not after the file write.
    setSettings(next)
    setSaving(true)
    try {
      await window.api.settingsSet({ downloads: next })
    } catch (cause) {
      setSettings(settings)
      toast.error('Could not save that setting', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  /** FR-DL-08: choose a folder, save it, then let the engine index it. */
  async function chooseLocalFolder(): Promise<void> {
    const picked = await window.api.pickFolder('Choose the folder your comics are in')
    if (picked.kind === 'cancelled') return
    if (picked.kind === 'failed') {
      toast.error('Could not open the folder picker', picked.message)
      return
    }
    setLocalBusy(true)
    try {
      const saved = await window.api.settingsSet({ localSourceDir: picked.path })
      setLocalDir(saved.localSourceDir)
      const result = await window.api.localSourceApply(saved.localSourceDir)
      if (result.ok) {
        setLocalStatus(result.data)
        toast.success('Local source folder saved', localSourceSummary(result.data))
      } else {
        toast.error('Could not scan that folder', result.error.message)
      }
    } catch (cause) {
      toast.error(
        'Could not save the local source folder',
        cause instanceof Error ? cause.message : String(cause)
      )
    } finally {
      setLocalBusy(false)
    }
  }

  /** FR-DL-08: ask the engine to look at the saved folder again. */
  async function rescanLocal(): Promise<void> {
    setLocalBusy(true)
    try {
      const result = await window.api.localSourceRescan()
      if (result.ok) {
        setLocalStatus(result.data)
        toast.success('Local source rescanned', localSourceSummary(result.data))
      } else {
        toast.error('Could not rescan that folder', result.error.message)
      }
    } catch (cause) {
      toast.error('Could not rescan that folder', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLocalBusy(false)
    }
  }

  /** FR-DL-08: stop pointing the engine at a folder; titles already indexed stay in the engine. */
  async function clearLocalFolder(): Promise<void> {
    setLocalBusy(true)
    try {
      await window.api.settingsSet({ localSourceDir: null })
      setLocalDir(null)
      setLocalStatus(null)
      await window.api.localSourceApply(null)
    } catch (cause) {
      toast.error(
        'Could not clear the local source folder',
        cause instanceof Error ? cause.message : String(cause)
      )
    } finally {
      setLocalBusy(false)
    }
  }

  if (settings === null) {
    return <p className="text-sm text-text-muted">Loading download settings…</p>
  }

  return (
    <div className="space-y-4" data-testid="settings-downloads-board">
      <div className="rounded-card bg-surface-raised p-4">
        <label className="block" htmlFor="settings-downloads-concurrency">
          <span className="block text-sm font-medium">Maximum concurrent downloads</span>
          <span className="mt-1 block text-xs text-text-muted">
            Stored preference for app-side scheduling. 1 to 8, default 2; it does not change the
            running engine.
          </span>
        </label>
        <input
          id="settings-downloads-concurrency"
          data-testid="settings-downloads-concurrency"
          type="number"
          min={1}
          max={8}
          step={1}
          value={settings.maxConcurrent}
          disabled={saving}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (Number.isInteger(value) && value >= 1 && value <= 8) void write({ maxConcurrent: value })
          }}
          className="mt-3 w-20 rounded-card border border-border bg-surface px-2 py-1 text-sm"
        />
      </div>

      <div className="rounded-card bg-surface-raised p-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={settings.dataSaver}
            data-testid="settings-downloads-data-saver"
            disabled={saving}
            onChange={(event) => void write({ dataSaver: event.target.checked })}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span>
            <span className="block text-sm font-medium">Data saver</span>
            <span className="mt-1 block text-xs text-text-muted">
              Caps the engine at one source at a time, applied at the next launch.
              Lower-quality page images and metered-network cover skipping are not supported by
              the engine yet.
            </span>
          </span>
        </label>
      </div>

      <div className="rounded-card bg-surface-raised p-4">
        <label className="block" htmlFor="settings-downloads-sources">
          <span className="block text-sm font-medium">Sources downloaded in parallel</span>
          <span className="mt-1 block text-xs text-text-muted">
            How many sources the engine works on at once. 1 to 20, default 6 — written to the
            engine's config at the next launch, so a change needs a restart.
          </span>
        </label>
        <input
          id="settings-downloads-sources"
          data-testid="settings-downloads-sources"
          type="number"
          min={1}
          max={20}
          step={1}
          value={settings.maxSourcesInParallel}
          disabled={saving}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (Number.isInteger(value) && value >= 1 && value <= 20) {
              void write({ maxSourcesInParallel: value })
            }
          }}
          className="mt-3 w-20 rounded-card border border-border bg-surface px-2 py-1 text-sm"
        />
      </div>

      {(
        [
          ['autoDownloadNext', 'auto-download-next', 'Auto-download the next chapter', 'Queue the next chapter when one finishes.'],
          ['keepAfterRead', 'keep-after-read', 'Keep files after reading', 'Downloaded chapters stay readable offline until removed.'],
          ['compress', 'compress', 'Compress downloads', 'Store chapters as .cbz where the engine supports it.']
        ] as const
      ).map(([key, slug, label, description]) => (
        <label key={key} className="flex cursor-pointer items-start gap-3 rounded-card bg-surface-raised p-4">
          <input
            type="checkbox"
            checked={settings[key]}
            data-testid={`settings-downloads-${slug}`}
            onChange={(event) => void write({ [key]: event.target.checked })}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span>
            <span className="block text-sm font-medium">{label}</span>
            <span className="mt-1 block text-xs text-text-muted">{description}</span>
          </span>
        </label>
      ))}

      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-smart-downloads">
        <p className="text-sm font-medium">Smart downloads</p>
        <p className="mt-1 text-xs text-text-muted">
          All off by default. The free-space check still runs before anything is queued.
        </p>
        <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-text-muted">
          Queue the next
          <input
            type="number"
            min={0}
            max={10}
            value={settings.nextWhileReading}
            data-testid="settings-downloads-next-while-reading"
            onChange={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value >= 0 && value <= 10) {
                void write({ nextWhileReading: value })
              }
            }}
            className="w-16 rounded-card border border-border bg-surface px-2 py-1 text-sm"
          />
          unread chapters while reading (0 is off)
        </label>
        <label className="mt-3 flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={settings.autoDeleteAfterRead}
            data-testid="settings-downloads-auto-delete"
            onChange={(event) => {
              if (event.target.checked) setConfirmAutoDelete(true)
              else void write({ autoDeleteAfterRead: false })
            }}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span>
            <span className="block text-sm font-medium">Delete after reading</span>
            <span className="mt-1 block text-xs text-text-muted">
              A chapter&apos;s files are removed once it is read. This cannot be undone.
            </span>
          </span>
        </label>
        <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-text-muted">
          Keep the newest
          <input
            type="number"
            min={0}
            max={1000}
            value={settings.keepLastPerManga}
            data-testid="settings-downloads-keep-last"
            onChange={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value >= 0 && value <= 1000) {
                void write({ keepLastPerManga: value })
              }
            }}
            className="w-20 rounded-card border border-border bg-surface px-2 py-1 text-sm"
          />
          downloaded chapters per title (0 keeps all)
        </label>
        <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-text-muted">
          Storage cap
          <input
            type="number"
            min={0}
            max={1048576}
            step={100}
            value={settings.storageCapMb}
            data-testid="settings-downloads-storage-cap"
            onChange={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value >= 0) {
                void write({ storageCapMb: value })
              }
            }}
            className="w-24 rounded-card border border-border bg-surface px-2 py-1 text-sm"
          />
          MB (0 is no cap; queueing warns at 90 % and refuses past it)
        </label>
        {settings.storageCapMb > 0 && usage !== null ? (
          <p
            data-testid="settings-downloads-cap-usage"
            className={`mt-1 text-xs ${
              usage.downloadsBytes >= settings.storageCapMb * 1024 * 1024 * 0.9
                ? 'text-warning'
                : 'text-text-muted'
            }`}
          >
            Downloads use {Math.round(usage.downloadsBytes / (1024 * 1024))} MB of the{' '}
            {settings.storageCapMb} MB cap
            {usage.downloadsBytes >= settings.storageCapMb * 1024 * 1024 * 0.9
              ? ' — near the cap. New chapters are refused once it is reached.'
              : '.'}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmAutoDelete}
        title="Delete downloaded chapters after reading?"
        description="Once a chapter is read, its downloaded files are removed. This cannot be undone, and reading it again means downloading it again."
        confirmLabel="Turn on"
        destructive
        onCancel={() => setConfirmAutoDelete(false)}
        onConfirm={() => {
          setConfirmAutoDelete(false)
          void write({ autoDeleteAfterRead: true })
        }}
      />

      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-local-source">
        <p className="text-sm font-medium">Local source folder</p>
        <p className="mt-1 text-xs text-text-muted">
          Read .cbz/.zip archives and image folders from your own disk. Each subfolder or archive
          becomes a title under the engine&apos;s Local source in Browse, and opens in the reader
          like any other title.
        </p>
        <p className="mt-2 break-all text-xs text-text" data-testid="settings-local-source-dir">
          {localDir ?? 'No folder chosen.'}
        </p>
        {localStatus !== null ? (
          <p className="text-xs text-text-muted" data-testid="settings-local-source-status">
            {localSourceSummary(localStatus)}
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void chooseLocalFolder()}
            disabled={localBusy}
            className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
          >
            Choose folder…
          </button>
          <button
            type="button"
            data-testid="settings-local-source-rescan"
            onClick={() => void rescanLocal()}
            disabled={localBusy || localDir === null}
            className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
          >
            Rescan
          </button>
          <button
            type="button"
            onClick={() => void clearLocalFolder()}
            disabled={localBusy || localDir === null}
            className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
          >
            Clear
          </button>
        </div>
      </div>

      <p className="text-xs text-text-muted">
        The Download folder and cache live on the{' '}
        <Link className="text-accent hover:underline" to="/storage">
          Data and storage
        </Link>{' '}
        screen. Preferences are saved to <code>settings.json</code>. Source parallelism is also
        written to the engine's <code>server.conf</code> on the next launch; it keeps its own queue.
      </p>
    </div>
  )
}
