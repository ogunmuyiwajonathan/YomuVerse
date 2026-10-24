import { useCallback, useEffect, useState } from 'react'

/**
 * Turns "still loading" into "stuck" after `timeoutMs` of no answer (NFR-01, FR-UI-01).
 *
 * The timer only runs while `active` is true and restarts on every `reset()`, so pressing Retry
 * buys a fresh window instead of leaving the old one to fire immediately. A screen that goes
 * back to idle and starts loading again also gets a fresh window — a stale "stuck" flag from a
 * previous attempt would otherwise flash an error before the new request had a chance.
 *
 * The timeouts themselves live in `@shared/config`: 15 s for data, 20 s while the engine is
 * still booting (a measured cold start is ~18 s).
 */
export function useSlowLoad(
  active: boolean,
  timeoutMs: number
): { slow: boolean; reset: () => void } {
  const [slow, setSlow] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [wasActive, setWasActive] = useState(active)

  // New load, new window: deriving this during render is the React-sanctioned way to reset
  // state on a prop change, and it avoids the lint rule against setState inside an effect.
  if (wasActive !== active) {
    setWasActive(active)
    if (active && slow) setSlow(false)
  }

  useEffect(() => {
    if (!active || slow) return
    // setState lives in the timer callback, not the effect body: the timer is the external
    // system this effect synchronises with.
    const timer = setTimeout(() => setSlow(true), timeoutMs)
    return () => clearTimeout(timer)
  }, [active, slow, attempt, timeoutMs])

  const reset = useCallback(() => {
    setSlow(false)
    setAttempt((current) => current + 1)
  }, [])

  return { slow, reset }
}
