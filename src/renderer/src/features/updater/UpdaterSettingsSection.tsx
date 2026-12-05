/**
 * The Tray & updates rows for the updater (FR-ABOUT-05i/05r).
 *
 * This is the mirror of the panel's controls, not a second update UI: every switch and button
 * writes the one updater store (FR-ABOUT-05j), so the icon, the sidebar dot and this board always
 * agree. The board deliberately owns no rules of its own — offline wording, the restart warning
 * and the "is there anything to install" question all come from the shared policy, exactly as they
 * do in the panel.
 *
 * Advanced gets only "Check for updates" and the last-checked time; keeping the restart out of
 * Advanced matters because "Restart engine" already lives there and two restarts side by side
 * would be indistinguishable (FR-ABOUT-05i).
 */

import { useState, type ReactElement } from 'react'

import { hasUpdate } from '@shared/updater/policy'
import { useUpdaterStore } from '@/store/updater'
import {
  lastCheckedText,
  pressRestart,
  restartWarningText,
  restartWarningVisible
} from './updateLayout'

const SWITCH_ON = 'border-accent bg-accent/70'
const SWITCH_OFF = 'border-border bg-surface'
const SECONDARY =
  'hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-50'
const PRIMARY =
  'hit-target cursor-pointer rounded-pill bg-accent px-4 text-sm font-medium text-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50'

/** The user's own clock: checks are stored as ISO, shown in local time (UTC storage rule). */
function Switch({
  id,
  label,
  hint,
  checked,
  onChange
}: {
  id: string
  label: string
  hint: string
  checked: boolean
  onChange: (value: boolean) => void
}): ReactElement {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label className="text-sm font-medium" htmlFor={`settings-tray-${id}`}>
          {label}
        </label>
        <button
          type="button"
          id={`settings-tray-${id}`}
          role="switch"
          aria-checked={checked}
          data-testid={`settings-tray-${id}`}
          onClick={() => onChange(!checked)}
          className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
            checked ? SWITCH_ON : SWITCH_OFF
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      <p className="mt-1 text-xs text-text-muted">{hint}</p>
    </div>
  )
}

export function UpdaterSettingsSection(): ReactElement {
  const online = useUpdaterStore((store) => store.online)
  const phase = useUpdaterStore((store) => store.phase)
  const release = useUpdaterStore((store) => store.release)
  const progress = useUpdaterStore((store) => store.progress)
  const lastCheckedAt = useUpdaterStore((store) => store.lastCheckedAt)
  const skippedVersion = useUpdaterStore((store) => store.skippedVersion)
  const autoCheck = useUpdaterStore((store) => store.autoCheck)
  const downloadAutomatically = useUpdaterStore((store) => store.downloadAutomatically)
  const showPrompts = useUpdaterStore((store) => store.showPrompts)
  const downloadsInProgress = useUpdaterStore((store) => store.downloadsInProgress)

  const check = useUpdaterStore((store) => store.check)
  const restart = useUpdaterStore((store) => store.restart)
  const resetSkip = useUpdaterStore((store) => store.resetSkip)
  const setAutoCheck = useUpdaterStore((store) => store.setAutoCheck)
  const setDownloadAutomatically = useUpdaterStore((store) => store.setDownloadAutomatically)
  const setShowPrompts = useUpdaterStore((store) => store.setShowPrompts)
  const resetIconPosition = useUpdaterStore((store) => store.resetIconPosition)

  /** The same two-step the panel uses, so settings can never restart past the warning. */
  const [restartWarned, setRestartWarned] = useState(false)

  const update = useUpdaterStore((store) => hasUpdate(store))
  const ready = phase === 'ready' && release !== null
  const checking = phase === 'checking'
  const warning = restartWarningVisible(restartWarned, downloadsInProgress)

  const status = !online
    ? "You're offline. Updates will be checked when you're back online."
    : ready && release !== null
      ? `Version ${release.version} is downloaded and ready to install.`
      : phase === 'downloading'
        ? `Downloading version ${release?.version ?? ''} — ${Math.round(progress ?? 0)}%. The icon's ring shows the same progress.`
        : update && release !== null
          ? `Version ${release.version} is available.`
          : checking
            ? 'Checking for updates…'
            : 'YomuVerse is up to date.'

  function onRestartPress(): void {
    pressRestart({ warned: restartWarned, warn: () => setRestartWarned(true) })
  }

  return (
    <div className="space-y-3" data-testid="settings-updater-section">
      <div className="rounded-card bg-surface-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Updates</span>
          <span className="font-mono text-xs text-text-muted">{release ? `v${release.version}` : ''}</span>
        </div>
        <p className="mt-1 text-xs text-text-muted" data-testid="settings-updater-status" role="status">
          {status}
        </p>
        <p className="mt-1 text-xs text-text-subtle">
          Last checked: <span data-testid="settings-updater-checked">{lastCheckedText(lastCheckedAt)}</span>
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="settings-updater-check"
            onClick={() => void check({ manual: true })}
            disabled={!online || checking}
            className={SECONDARY}
          >
            {checking ? 'Checking…' : 'Check for updates'}
          </button>
          {ready ? (
            <button type="button" data-testid="settings-updater-restart" onClick={onRestartPress} className={PRIMARY}>
              Restart to update
            </button>
          ) : null}
        </div>

        {warning ? (
          <div className="mt-3 rounded-card border border-warning/40 bg-warning/10 p-3" data-testid="settings-updater-warning">
            <p className="text-xs text-text">{restartWarningText(downloadsInProgress)}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={SECONDARY} onClick={() => setRestartWarned(false)}>
                Not now
              </button>
              <button
                type="button"
                data-testid="settings-updater-restart-anyway"
                className={PRIMARY}
                onClick={() => {
                  setRestartWarned(false)
                  restart(true)
                }}
              >
                Restart anyway
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-4 rounded-card bg-surface-raised p-4">
        <Switch
          id="auto-check"
          label="Check for updates automatically"
          hint="On launch after the app settles, then every few hours. A check is one small request and never blocks startup."
          checked={autoCheck}
          onChange={setAutoCheck}
        />
        <Switch
          id="auto-download"
          label="Download updates automatically"
          hint="Off by default. When on, the download waits until no chapters are downloading, so it never competes with your reading."
          checked={downloadAutomatically}
          onChange={setDownloadAutomatically}
        />
        <Switch
          id="show-prompts"
          label="Show update prompts at launch"
          hint="The small “What's new” card when a release is waiting. Turning it off leaves the icon and the sidebar dot."
          checked={showPrompts}
          onChange={setShowPrompts}
        />
      </div>

      <div className="rounded-card bg-surface-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Update icon position</p>
            <p className="mt-1 text-xs text-text-muted">
              Drag the floating icon anywhere in the window and it stays where you leave it, on
              every screen except the reader. Reset puts it back at the bottom-right.
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-updater-reset-position"
            onClick={resetIconPosition}
            className={SECONDARY}
          >
            Reset position
          </button>
        </div>
      </div>

      <div className="rounded-card bg-surface-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">Skipped version</p>
            <p className="mt-1 text-xs text-text-muted">
              {skippedVersion === null
                ? 'Nothing is skipped. A skipped version still shows a dimmed icon and is never announced again.'
                : `v${skippedVersion} is skipped: no launch card and no notification, but the icon stays.`}
            </p>
          </div>
          <button
            type="button"
            data-testid="settings-updater-reset-skip"
            onClick={resetSkip}
            disabled={skippedVersion === null}
            className={SECONDARY}
          >
            Reset skipped version
          </button>
        </div>
      </div>

      <div className="rounded-card bg-surface-raised p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-medium">Update channel</span>
          <span className="font-mono text-xs text-text-muted">Stable</span>
        </div>
        <p className="mt-1 text-xs text-text-muted">
          YomuVerse ships one channel. Beta releases arrive with the release channel, and a
          different channel would be a different build, not a switch here.
        </p>
      </div>
    </div>
  )
}
