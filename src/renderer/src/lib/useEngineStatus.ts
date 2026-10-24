import { useEffect, useState } from 'react'

import type { EngineStatusView } from '@shared/engine'

/**
 * The engine snapshot main publishes (SYS-01, SYS-09), for screens that must tell
 * "the engine is still booting" apart from "the engine answered and the answer was bad".
 *
 * Two places already subscribed by hand (`EngineGate`, `EngineStatusBadge`); screens need the
 * same stream, and a screen must not guess from an error string alone because the failure
 * arrives as `engine_unavailable` both while the engine is warming up and when it is dead.
 *
 * A plain-browser preview has no bridge, so this resolves to `null` and screens fall back to
 * their normal error handling.
 */
export function useEngineStatus(): EngineStatusView | null {
  const [view, setView] = useState<EngineStatusView | null>(null)

  useEffect(() => {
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

  return view
}
