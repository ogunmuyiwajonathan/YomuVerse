import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { toast } from '@/store/toasts'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { localSourceSummary, type LocalSourceStatus } from '@shared/localSource'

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
