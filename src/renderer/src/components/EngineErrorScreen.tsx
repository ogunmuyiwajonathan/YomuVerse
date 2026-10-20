import { useEffect, useRef, useState } from 'react'

import type { EngineStatusView } from '@shared/engine'

interface EngineErrorScreenProps {
  view: EngineStatusView
  retrying: boolean
  onRetry: () => void
}

/**
 * The screen SYS-09 asks for when the engine has spent its restart budget.
 *
 * It must answer three questions without opening DevTools: what failed (reason + exit code),
 * what can I do (Retry), and what exactly was the engine saying (last 50 lines). The lines come
 * from main already scrubbed of the launch password (D-27).
 */
export function EngineErrorScreen({ view, retrying, onRetry }: EngineErrorScreenProps) {
  const [showingLogs, setShowingLogs] = useState(false)
  const [logs, setLogs] = useState<string[] | null>(null)
  const [logsError, setLogsError] = useState<string | null>(null)
  const retryRef = useRef<HTMLButtonElement>(null)

  // Focus Retry, not a log panel: a keyboard user who lands here needs the recovery path first.
  useEffect(() => {
    retryRef.current?.focus()
  }, [])

  const toggleLogs = async (): Promise<void> => {
    if (showingLogs) {
      setShowingLogs(false)
      return
    }
    setShowingLogs(true)
    setLogsError(null)
    setLogs(null)
    try {
      setLogs(await window.api.engineLogs())
    } catch (error) {
      setLogsError(error instanceof Error ? error.message : String(error))
    }
  }

  const openFolder = (): void => {
    void window.api.engineOpenLogs().catch(() => undefined)
  }

  return (
    <div
      data-testid="engine-error-screen"
      data-status="failed"
      className="grid min-h-dvh place-items-center bg-bg p-6"
    >
      <div role="alert" aria-labelledby="engine-error-title" className="card w-full max-w-2xl p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-danger">Engine</p>
        <h1 id="engine-error-title" className="mt-2 text-xl font-semibold">
          The local engine could not start
        </h1>
        <p className="mt-2 text-sm text-text-muted">
          YomuVerse runs its manga engine on this computer. Sources, browsing and pages will not
          load until it is running. Your library and settings are stored separately and are safe.
        </p>

        <dl className="mt-4 grid gap-1 rounded-card bg-surface-raised p-3 font-mono text-xs">
          <div className="flex gap-2">
            <dt className="shrink-0 text-text-subtle">reason</dt>
            <dd className="min-w-0 break-words text-text">{view.reason ?? 'unknown'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="shrink-0 text-text-subtle">exit code</dt>
            <dd className="text-text">
              {view.lastExitCode === null ? 'not exited (stopped or timed out)' : view.lastExitCode}
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="shrink-0 text-text-subtle">restarts</dt>
            <dd className="text-text">{view.restarts}</dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            ref={retryRef}
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:cursor-wait disabled:opacity-70"
          >
            {retrying ? 'Starting…' : 'Retry'}
          </button>
          <button
            type="button"
            onClick={() => void toggleLogs()}
            aria-expanded={showingLogs}
            aria-controls="engine-logs"
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            {showingLogs ? 'Hide logs' : 'View logs'}
          </button>
          <button
            type="button"
            onClick={openFolder}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            Open log folder
          </button>
        </div>

        {showingLogs ? (
          <div id="engine-logs" className="mt-4">
            <p className="mb-2 text-xs text-text-subtle">
              Last lines from the engine, most recent last. The launch password is removed.
            </p>
            {logsError ? (
              <p role="alert" className="text-sm text-danger">
                Could not read the log buffer: {logsError}
              </p>
            ) : (
              <pre className="max-h-64 overflow-auto rounded-card border border-border bg-bg p-3 font-mono text-xs leading-relaxed text-text-muted">
                {logs === null
                  ? 'Loading…'
                  : logs.length > 0
                    ? logs.join('\n')
                    : 'No engine output was captured.'}
              </pre>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
