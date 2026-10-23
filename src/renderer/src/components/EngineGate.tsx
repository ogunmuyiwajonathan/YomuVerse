import { useCallback, useEffect, useState, type ReactNode } from 'react'

import type { EngineStatusView } from '@shared/engine'

import { EngineErrorScreen } from './EngineErrorScreen'

/**
 * SYS-09: a failure before the engine has ever been ready leaves nothing usable, so the app
 * shows the full-screen recovery instead of a shell whose screens can never load.
 *
 * Once the engine has been ready in this session, a later death is recoverable in place: the
 * shell stays (keeping the screen the user was on) and the sidebar's engine status grows a
 * Restart button. The gate is deliberately thin either way — it does not decide that the engine
 * failed, it only reacts to the status main already published.
 */
export function EngineGate({ children }: { children: ReactNode }) {
  const [view, setView] = useState<EngineStatusView | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [everReady, setEverReady] = useState(false)

  useEffect(() => {
    // Plain-browser preview: no bridge, so no engine and no gate.
    const bridge = window.api
    if (!bridge?.engineStatus) return undefined

    let active = true
    void bridge.engineStatus().then((current) => {
      if (!active) return
      setView(current)
      if (current.status === 'ready') setEverReady(true)
    })
    const unsubscribe = bridge.onEngineStatus((next) => {
      setView(next)
      // Any transition means main heard the Retry. `starting` is the usual first one.
      setRetrying(false)
      if (next.status === 'ready') setEverReady(true)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const retry = useCallback(() => {
    setRetrying(true)
    void window.api.engineRestart().catch(() => setRetrying(false))
  }, [])

  if (view?.status !== 'failed' || everReady) return <>{children}</>
  return <EngineErrorScreen view={view} retrying={retrying} onRetry={retry} />
}
