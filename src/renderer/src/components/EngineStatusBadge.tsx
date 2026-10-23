import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'

import type { EngineStatusView } from '@shared/engine'

/**
 * Engine lifecycle, visible in the shell (SYS-01, SYS-09).
 *
 * The renderer never decides whether the engine is healthy: main publishes a snapshot, this
 * component only renders it. `role="status"` makes a transition to `failed` audible to a screen
 * reader instead of leaving the user staring at screens that quietly never load.
 *
 * Owner request: when the engine is down, the sidebar is where recovery lives — a Restart
 * button, not just a red dot. It calls the same `engine:restart` channel as the error gate.
 */

const DOT: Record<EngineStatusView['status'], string> = {
  stopped: 'bg-text-subtle',
  starting: 'bg-warning animate-pulse',
  ready: 'bg-success',
  restarting: 'bg-warning animate-pulse',
  failed: 'bg-danger'
}

function label(view: EngineStatusView): string {
  switch (view.status) {
    case 'ready':
      return view.engineVersion ? `Engine ${view.engineVersion}` : 'Engine ready'
    case 'starting':
      return 'Engine starting…'
    case 'restarting':
      return `Engine restarting (${view.restarts})…`
    case 'failed':
      return 'Engine failed'
    default:
      return 'Engine stopped'
  }
}

export function EngineStatusBadge() {
  const [view, setView] = useState<EngineStatusView | null>(null)
  const [restarting, setRestarting] = useState(false)

  useEffect(() => {
    // A plain browser preview (no preload bridge) simply renders nothing.
    const bridge = window.api
    if (!bridge?.engineStatus) return undefined

    let active = true
    void bridge.engineStatus().then((current) => {
      if (active) setView(current)
    })
    const unsubscribe = bridge.onEngineStatus((next) => {
      setView(next)
      // Once the engine is moving again the button goes back to its idle label.
      if (next.status !== 'failed' && next.status !== 'stopped') setRestarting(false)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  if (!view) return null

  const down = view.status === 'failed' || view.status === 'stopped'

  function restart(): void {
    setRestarting(true)
    void window.api?.engineRestart().catch(() => setRestarting(false))
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <div
        data-testid="engine-status"
        data-status={view.status}
        role="status"
        aria-live="polite"
        title={view.reason ?? undefined}
        className="flex min-w-0 items-center gap-2"
      >
        <span className={`size-2 shrink-0 rounded-pill ${DOT[view.status]}`} aria-hidden="true" />
        <span className="truncate">{label(view)}</span>
      </div>

      {down ? (
        <button
          type="button"
          data-testid="engine-restart"
          onClick={restart}
          disabled={restarting}
          title="Start the engine again"
          className="hit-target ml-auto inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-pill border border-border px-2 py-0.5 text-[11px] text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
        >
          <RefreshCw className={`size-3 ${restarting ? 'animate-spin' : ''}`} aria-hidden="true" />
          {restarting ? 'Starting…' : view.status === 'failed' ? 'Restart' : 'Start'}
        </button>
      ) : null}
    </div>
  )
}
