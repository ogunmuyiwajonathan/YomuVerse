/**
 * App tour host (FR-UI-09): mounts the overlay for the app tour and auto-starts it
 * once setup is complete and `tours.app` is still false.
 *
 * Finish, Skip-all (End tour) and Esc all write `tours.app = true` via `setTourSeen`
 * (D-61). Replay from Settings (B3.5 / later) only calls `start('app')` and does not
 * clear the flag.
 */
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import { useSettings } from '@/store/settings'

import { TourOverlay } from './touroverlay'
import { stepsFor } from './steps'
import { useTour } from './tourstore'

const START_DELAY_MS = 600

export function AppTourHost() {
  // SetupGate only mounts the shell after setup completes, so reaching this host means
  // setup is already done — no setupCompleted check on the store (it does not expose one).
  const loaded = useSettings((s) => s.loaded)
  const toursApp = useSettings((s) => s.tours.app)
  const setTourSeen = useSettings((s) => s.setTourSeen)
  const activeTour = useTour((s) => s.activeTour)
  const stepIndex = useTour((s) => s.stepIndex)
  const start = useTour((s) => s.start)
  const finish = useTour((s) => s.finish)
  const cancel = useTour((s) => s.cancel)
  const back = useTour((s) => s.back)
  const next = useTour((s) => s.next)
  const skipStep = useTour((s) => s.skipStep)
  const location = useLocation()
  const startedRef = useRef(false)

  // Auto-start once: only when the flag is still false. Never on the reader route
  // (the reader tour is B4).
  useEffect(() => {
    if (!loaded || toursApp || activeTour !== null) return
    if (location.pathname.startsWith('/read')) return
    if (startedRef.current) return
    startedRef.current = true
    const timer = setTimeout(() => {
      // Re-check: the flag may have been written while the delay ran.
      if (useSettings.getState().tours.app) return
      if (useTour.getState().activeTour !== null) return
      start('app')
    }, START_DELAY_MS)
    return () => clearTimeout(timer)
  }, [loaded, toursApp, activeTour, location.pathname, start])

  // When the app tour ends (finish, last skip, or cancel), mark it seen.
  const wasActive = useRef(false)
  useEffect(() => {
    if (activeTour === 'app') {
      wasActive.current = true
      return
    }
    if (wasActive.current && activeTour === null) {
      wasActive.current = false
      void setTourSeen('app')
    }
  }, [activeTour, setTourSeen])

  if (activeTour !== 'app') return null
  const steps = stepsFor(activeTour)
  const step = steps[stepIndex] ?? null
  if (step === null) return null

  return (
    <TourOverlay
      step={step}
      index={stepIndex}
      total={steps.length}
      onNext={next}
      onBack={back}
      onSkipStep={skipStep}
      onFinish={finish}
      onCancel={cancel}
    />
  )
}
