import { useCallback, useEffect, useState, type ReactNode } from 'react'

import type { EngineStatusView } from '@shared/engine'

import { EngineErrorScreen } from './EngineErrorScreen'

/**
 * SYS-09: once the engine has failed for good, the app shows the error screen instead of a shell
 * whose screens can never load.
 *
 * The gate is deliberately thin. It does not decide that the engine failed — main already did —
 * it only swaps the tree when the published status says `failed`, and hands the screen the one
 * recovery action there is.
 */
export function EngineGate({ children }: { children: ReactNode }) {
  const [view, setView] = useState<EngineStatusView | null>(null)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    // Plain-browser preview: no bridge, so no engine and no gate.
    const bridge = window.api
    if (!bridge?.engineStatus) return undefined

    let active = true
    void bridge.engineStatus().then((current) => {
      if (active) setView(current)
    })
    const unsubscribe = bridge.onEngineStatus((next) => {
      setView(next)
      // Any transition means main heard the Retry. `starting` is the usual first one.
      setRetrying(false)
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

  if (view?.status !== 'failed') return <>{children}</>
  return <EngineErrorScreen view={view} retrying={retrying} onRetry={retry} />
}
