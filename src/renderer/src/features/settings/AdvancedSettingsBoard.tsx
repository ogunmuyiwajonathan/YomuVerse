import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import type { EngineStatusView } from '@shared/engine'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useUpdaterStore } from '@/store/updater'
import { useSettings } from '@/store/settings'
import { useTour } from '@/features/tour/tourstore'
import { lastCheckedText } from '@/features/updater/updateLayout'

import { SettingsBoard } from './SettingsBoard'

const STATUS_LABEL: Record<EngineStatusView['status'], string> = {
  stopped: 'Stopped',
  starting: 'Starting…',
  ready: 'Ready',
  restarting: 'Restarting…',
  failed: 'Failed'
}

const DOT: Record<EngineStatusView['status'], string> = {
  stopped: 'bg-text-subtle',
  starting: 'bg-warning animate-pulse',
  ready: 'bg-success',
  restarting: 'bg-warning animate-pulse',
  failed: 'bg-danger'
}

function Row({
  label,
  value,
  hint,
  children
}: {
  readonly label: string
  readonly value?: string
  readonly hint?: string
  readonly children?: ReactNode
}) {
  return (
    <div className="rounded-card bg-surface-raised p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {value ? <span className="font-mono text-xs text-text-muted">{value}</span> : null}
      </div>
      {hint ? <p className="mt-1 text-xs text-text-muted">{hint}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  )
}

/**
 * FR-SET-06 (the part this build can honour) and SYS-01/SYS-09.
 *
 * The engine snapshot comes from main through `useEngineStatus`, never from a renderer guess, so
 * "starting" and "failed" stay different things here too. Restart asks first: it drops every open
 * request, and the button sits beside "Open logs" precisely for the person already reading them.
 *
 * Debug mode, the GPU and KCEF toggles, update channel, reset and clear-data are listed in
 * FR-SET-06 but none of them has an implementation yet, so they are named in the closing note
 * instead of shipped as switches that would appear to work.
 */
export function AdvancedSettingsBoard() {
  const view = useEngineStatus()
  const [appVersion, setAppVersion] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [logError, setLogError] = useState<string | null>(null)
  // Owner 2026-12-07: the throwaway-profile actions. `profile` is null in a normal launch, which
  // is what keeps this card out of the real app — the main handlers refuse it there too.
  const [profile, setProfile] = useState<string | null>(null)
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [offline, setOffline] = useState<boolean | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const setTourUnseen = useSettings((store) => store.setTourUnseen)
  const startTour = useTour((store) => store.start)
  // FR-ABOUT-05i: Advanced gets only a manual check and the last-checked time. No restart here —
  // "Restart engine" above is the one restart this tab owns.
  const lastCheckedAt = useUpdaterStore((store) => store.lastCheckedAt)
  const checking = useUpdaterStore((store) => store.phase === 'checking')
  const online = useUpdaterStore((store) => store.online)
  const check = useUpdaterStore((store) => store.check)

  useEffect(() => {
    let active = true
    void window.api
      ?.getVersion()
      .then((version) => {
        if (active) setAppVersion(version)
      })
      .catch(() => {
        if (active) setAppVersion(null)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    void window.api
      ?.appProfile()
      .then((name) => {
        if (active) setProfile(name)
      })
      .catch(() => {
        // A failed read only means no card: it must never take the board down.
        if (active) setProfile(null)
      })
    return () => {
      active = false
    }
  }, [])

  function openLogs(): void {
    setLogError(null)
    void window.api?.engineOpenLogs().catch((cause: unknown) => {
      setLogError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  function restart(): void {
    setConfirming(false)
    setRestarting(true)
    void window.api?.engineRestart().catch(() => setRestarting(false))
  }

  function replayTour(): void {
    setProfileError(null)
    void setTourUnseen('app').then(() => startTour('app'))
  }

  function resetFirstRun(): void {
    setConfirmingReset(false)
    setProfileError(null)
    void window.api?.profileResetFirstRun().catch((cause: unknown) => {
      setProfileError(cause instanceof Error ? cause.message : String(cause))
    })
  }

  function toggleOffline(): void {
    setProfileError(null)
    void window.api
      ?.profileSetOffline(offline !== true)
      .then((now) => setOffline(now))
      .catch((cause: unknown) => {
        setProfileError(cause instanceof Error ? cause.message : String(cause))
      })
  }

  const status = view?.status ?? 'stopped'

  return (
    <SettingsBoard
      title="Advanced"
      description="Engine health, log files and the version of the app. Nothing here changes how chapters are read."
    >
      <div className="rounded-card bg-surface-raised p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium">Engine</span>
          <span
            data-testid="settings-engine-status"
            data-status={status}
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 text-xs text-text-muted"
          >
            <span className={`size-2 rounded-pill ${DOT[status]}`} aria-hidden="true" />
            {STATUS_LABEL[status]}
          </span>
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <dt className="text-text-subtle">Version</dt>
          <dd data-testid="settings-engine-version" className="font-mono text-text-muted">
            {view?.engineVersion ?? '—'}
          </dd>
          <dt className="text-text-subtle">Port</dt>
          <dd className="font-mono text-text-muted">{view?.port ?? '—'}</dd>
          <dt className="text-text-subtle">Self-test</dt>
          <dd className="font-mono text-text-muted">{view?.selfTest ?? 'pending'}</dd>
          <dt className="text-text-subtle">Restarts</dt>
          <dd className="font-mono text-text-muted">{view?.restarts ?? 0}</dd>
        </dl>
        {view?.reason ? (
          <p className="mt-3 text-xs text-text-muted" data-testid="settings-engine-reason">
            {view.reason}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="settings-engine-logs"
            onClick={openLogs}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            Open logs
          </button>
          <button
            type="button"
            data-testid="settings-engine-restart"
            onClick={() => setConfirming(true)}
            disabled={restarting}
            className="hit-target cursor-pointer rounded-pill border border-warning px-4 text-sm text-warning transition-colors hover:bg-warning/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {restarting ? 'Restarting…' : 'Restart engine'}
          </button>
        </div>
        {logError ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            Could not open the logs: {logError}
          </p>
        ) : null}
      </div>

      <Row label="YomuVerse" value={appVersion ?? '…'}>
        <p className="text-xs text-text-muted">
          Engine and app run separately: restarting the engine never closes this window.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="settings-advanced-update-check"
            onClick={() => void check({ manual: true })}
            disabled={!online || checking}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-50"
          >
            {checking ? 'Checking…' : 'Check for updates'}
          </button>
          <span className="text-xs text-text-subtle">
            Last checked: <span data-testid="settings-advanced-checked">{lastCheckedText(lastCheckedAt)}</span>
          </span>
        </div>
        {!online ? (
          <p className="mt-2 text-xs text-text-muted">
            You're offline. Updates will be checked when you're back online.
          </p>
        ) : null}
      </Row>

      {profile !== null ? (
        <div
          data-testid="settings-test-profile"
          className="rounded-card border border-warning/40 bg-warning/5 p-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-medium">
              Test profile: <span className="font-mono text-warning">{profile}</span>
            </span>
            <span className="text-xs text-warning">throwaway — deleted with profile:reset</span>
          </div>
          <p className="mt-1 text-xs text-text-muted">
            This launch keeps everything under{' '}
            <span className="font-mono">%TEMP%\yomuverse-profiles\{profile}</span>. The real library,
            settings and login item are not read or written. These three actions exist only here.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="settings-profile-replay-tour"
              onClick={replayTour}
              className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
            >
              Replay tour
            </button>
            <button
              type="button"
              data-testid="settings-profile-offline"
              aria-pressed={offline === true}
              onClick={toggleOffline}
              className={`hit-target cursor-pointer rounded-pill border px-4 text-sm transition-colors ${
                offline === true
                  ? 'border-warning text-warning hover:bg-warning/10'
                  : 'border-border text-text-muted hover:border-accent hover:text-text'
              }`}
            >
              {offline === true ? 'Stop simulating offline' : 'Simulate offline'}
            </button>
            <button
              type="button"
              data-testid="settings-profile-reset"
              onClick={() => setConfirmingReset(true)}
              className="hit-target cursor-pointer rounded-pill border border-danger/60 px-4 text-sm text-danger transition-colors hover:bg-danger/10"
            >
              Reset first-run state…
            </button>
          </div>
          {offline === true ? (
            <p role="status" className="mt-2 text-xs text-warning">
              Offline simulation is on: Discover's catalogue requests fail as if the network were
              down, and this window's other internet requests are cancelled. The engine and your
              library keep working.
            </p>
          ) : null}
          {profileError ? (
            <p role="alert" className="mt-2 text-xs text-danger">
              {profileError}
            </p>
          ) : null}
        </div>
      ) : null}

      <p className="text-xs text-text-muted">
        Debug mode, GPU acceleration, the embedded engine browser, resetting defaults and clearing
        app data are listed in the SRS for a later build. They are not shown here because none of
        them is wired yet. Re-running setup exists only inside a test profile (the card above). The
        update channel lives in Tray &amp; updates.
      </p>

      <ConfirmDialog
        open={confirmingReset}
        title="Reset first-run state?"
        description={`This deletes the test profile "${profile ?? ''}" settings and Data-folder pointer, then relaunches at the wizard with the tours unseen. Nothing outside %TEMP%\\yomuverse-profiles is touched, and the real library keeps everything.`}
        confirmLabel="Reset and relaunch"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setConfirmingReset(false)}
        onConfirm={resetFirstRun}
      />

      <ConfirmDialog
        open={confirming}
        title="Restart the engine?"
        description="Every source request in flight is dropped and the engine takes a few seconds to come back. Your library, settings and reading progress are unaffected."
        confirmLabel="Restart engine"
        cancelLabel="Cancel"
        onCancel={() => setConfirming(false)}
        onConfirm={restart}
      />
    </SettingsBoard>
  )
}
