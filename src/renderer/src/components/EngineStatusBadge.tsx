import { useEffect, useState } from 'react'

import type { EngineStatusView } from '@shared/engine'

/**
 * Engine lifecycle, visible in the shell (SYS-01, SYS-09).
 *
 * The renderer never decides whether the engine is healthy: main publishes a snapshot, this
 * component only renders it. `role="status"` makes a transition to `failed` audible to a screen
 * reader instead of leaving the user staring at screens that quietly never load.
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

  useEffect(() => {
    // A plain browser preview (no preload bridge) simply renders nothing.
    const bridge = window.api
    if (!bridge?.engineStatus) return undefined

    let active = true
    void bridge.engineStatus().then((current) => {
      if (active) setView(current)
    })
    const unsubscribe = bridge.onEngineStatus((next) => setView(next))

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  if (!view) return null

  return (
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
  )
}
