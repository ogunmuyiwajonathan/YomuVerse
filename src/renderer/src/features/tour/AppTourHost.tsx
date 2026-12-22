/**
 * App tour host (FR-UI-09, automatic tours): mounts the overlay, enters demo mode, and lets the
 * Tour Director perform each step on the real UI while the user only presses Next/Back/Skip.
 *
 * Demo lifecycle: entering a tour (fresh, replay or resume) calls `demoEnter` and fast-forwards
 * silently through earlier steps' scripts so demo state matches the resumed step. A snapshot of
 * demo state is taken at every step start, so Back restores that step's world exactly. Any exit
 * (finish, Skip tour, Esc-leave via the overlay's confirm → End, or Pause) tears demo mode down
 * and returns to the route the tour started from; demo state lives only in the main process
 * memory, so a crash mid-tour leaves nothing behind to clean up.
 *
 * Next on a step whose script is still running does not skip the script: the director
 * accelerates the in-flight run, and the tour advances once that run finishes (or after the
 * hard cap, if it cannot finish). Next on a card or a finished script advances immediately.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'

import { useSettings } from '@/store/settings'
import { useShortcutOverlay } from '@/store/shortcutOverlay'

import { currentTourStep, useTour } from './tourstore'
import { isCardStep, stepsFor, type TourFinishAction } from './steps'
import { TourOverlay } from './touroverlay'
import {
  createForwardController,
  usePrefersReducedMotion,
  useTourDirector,
  type TourForwardController,
  type TourStepRun
} from './useTourDirector'

const START_DELAY_MS = 600
const ANCHOR_POLL_MS = 200
/** Backstop: if no card has been visible for this long, skip the step. */
const WATCHDOG_MS = 3000
const WATCHDOG_TICK_MS = 500
/** Auto-play: pause after a step's script finished before moving on. */
const AUTOPLAY_PAUSE_MS = 2600

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

export interface AppTourHostProps {
  /**
   * The shell is painted and no popup is open. Passed by `AppLayout`; defaults to true so tests
   * and fixtures can mount the host on its own.
   */
  idle?: boolean
}

export function AppTourHost({ idle = true }: AppTourHostProps) {
  // SetupGate only mounts the shell after setup completes, so reaching this host means
  // setup is already done — no setupCompleted check on the store (it does not expose one).
  const loaded = useSettings((s) => s.loaded)
  const toursApp = useSettings((s) => s.tours.app)
  const setTourSeen = useSettings((s) => s.setTourSeen)
  const setTourProgress = useSettings((s) => s.setTourProgress)
  const activeTour = useTour((s) => s.activeTour)
  const stepIndex = useTour((s) => s.stepIndex)
  const completed = useTour((s) => s.completed)
  const start = useTour((s) => s.start)
  const finish = useTour((s) => s.finish)
  const pause = useTour((s) => s.pause)
  const back = useTour((s) => s.back)
  const location = useLocation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const pausedThisSession = useRef(false)
  const wasAppTourRef = useRef(false)
  const reducedMotion = usePrefersReducedMotion()

  const [highlightAnchor, setHighlightAnchor] = useState<string | null>(null)
  const [autoplay, setAutoplay] = useState(false)
  const [paused, setPaused] = useState(false)
  const [forwarding, setForwarding] = useState(false)
  const autoplayRef = useRef(false)
  const pausedRef = useRef(false)
  const demoEnteredRef = useRef(false)
  /** Bumped by teardown so an in-flight demo enter/replay knows it no longer owns demo mode. */
  const demoTeardownGenRef = useRef(0)
  /** Latest `enterDemo` attempt; an older attempt must not exit a newer attempt's demo state. */
  const demoAttemptRef = useRef(0)
  const snapshotsRef = useRef(new Map<number, string>())
  const startRouteRef = useRef<string | null>(null)
  const prevIndexRef = useRef(0)
  const autoplayTimerRef = useRef<number | null>(null)
  /** The script run currently in flight for the active step, so Next can forward it. */
  const stepRunRef = useRef<TourStepRun | null>(null)
  /** Latest host finish, so forwarding the last scripted step still tears down properly. */
  const finishRef = useRef<() => void>(() => {})

  const step = activeTour === 'app' ? currentTourStep('app', stepIndex) : null
  const total = stepsFor('app').length

  const director = useTourDirector({
    reducedMotion,
    navigate,
    onHighlight: setHighlightAnchor
  })
  const directorRef = useRef(director)
  useEffect(() => {
    directorRef.current = director
  })

  const clearAutoplayTimer = useCallback((): void => {
    if (autoplayTimerRef.current !== null) {
      window.clearTimeout(autoplayTimerRef.current)
      autoplayTimerRef.current = null
    }
  }, [])

  // One Next/Back coordinator for the lifetime of the host: it reads the live director and
  // in-flight run through refs so its timers never capture a stale step.
  const forwardRef = useRef<TourForwardController | null>(null)
  useEffect(() => {
    const forward = createForwardController({
      accelerate: () => directorRef.current.accelerate(),
      cancel: () => directorRef.current.cancel(),
      advance: () => {
        clearAutoplayTimer()
        const state = useTour.getState()
        const tour = state.activeTour
        if (tour !== null && state.stepIndex >= stepsFor(tour).length - 1) {
          // The last scripted step finishes through the host so demo teardown still runs.
          finishRef.current()
          return
        }
        state.next()
      },
      getRun: () => stepRunRef.current,
      getStepIndex: () => useTour.getState().stepIndex,
      isCard: () => {
        const current = currentTourStep('app', useTour.getState().stepIndex)
        return current === null || isCardStep(current)
      },
      onForwardingChange: setForwarding
    })
    forwardRef.current = forward
    return () => {
      forward.clear()
      if (forwardRef.current === forward) forwardRef.current = null
    }
  }, [clearAutoplayTimer])

  const goNext = useCallback((): void => {
    clearAutoplayTimer()
    forwardRef.current?.next()
  }, [clearAutoplayTimer])
  const goNextRef = useRef(goNext)
  useEffect(() => {
    goNextRef.current = goNext
  })

  const snapshotNow = useCallback(async (): Promise<string> => {
    const result = await window.api.demoSnapshot()
    return result.ok ? result.data : ''
  }, [])

  /** Enter demo mode and silently rebuild demo state up to `fromIndex`. */
  const enterDemo = useCallback(
    async (fromIndex: number, isCancelled?: () => boolean): Promise<void> => {
      const teardownGen = demoTeardownGenRef.current
      const attempt = ++demoAttemptRef.current
      const stale = (): boolean =>
        isCancelled?.() === true ||
        demoTeardownGenRef.current !== teardownGen ||
        demoAttemptRef.current !== attempt

      const entered = await window.api.demoEnter()
      if (stale()) {
        // Teardown/End while `demoEnter` was pending: if no newer attempt owns demo mode, leave
        // it now that the enter finished, otherwise demo mode would stay ON with no host.
        if (demoAttemptRef.current === attempt) {
          void window.api.demoExit().catch((error: unknown) => {
            console.warn('[tour] demo exit after cancelled enter failed', error)
          })
        }
        return
      }
      if (!entered.ok || entered.data !== true) {
        console.warn('[tour] demo mode did not enter; the tour will show the real (possibly empty) screens')
      }
      demoEnteredRef.current = true
      snapshotsRef.current.clear()
      // Drop every cached real response so demo screens can never show a mix
      // of real and demo cards (owner, 2026-12-15 demo-leak fix).
      queryClient.clear()
      const steps = stepsFor('app')
      for (let k = 1; k < fromIndex; k++) {
        const snapshot = await snapshotNow()
        if (stale()) return
        snapshotsRef.current.set(k, snapshot)
        const prior = steps[k]
        if (prior !== undefined) {
          const finished = await directorRef.current.runStep(prior, true)
          if (!finished || stale()) return
        }
      }
      const fromSnapshot = await snapshotNow()
      if (stale()) return
      snapshotsRef.current.set(fromIndex, fromSnapshot)
    },
    [queryClient, snapshotNow]
  )

  /** Leave demo mode completely and return to the route the tour started from. */
  const teardown = useCallback((): void => {
    demoTeardownGenRef.current += 1
    forwardRef.current?.clear()
    directorRef.current.cancel()
    clearAutoplayTimer()
    if (demoEnteredRef.current) {
      demoEnteredRef.current = false
      void window.api
        .demoExit()
        .catch((error: unknown) => {
          console.warn('[tour] demo exit failed', error)
        })
        .finally(() => {
          // Purge again once the main side has actually left demo mode, so a
          // refetch can never race back into demo data.
          queryClient.clear()
          void queryClient.invalidateQueries()
        })
    }
    snapshotsRef.current.clear()
    // Purge ALL demo responses from the renderer cache right away, so no demo
    // card, cover or download can show in the real app after the tour ends
    // (owner, 2026-12-15). clear() drops the data; invalidate refetches
    // anything currently mounted with real data.
    queryClient.clear()
    void queryClient.invalidateQueries()
    const startRoute = startRouteRef.current
    if (startRoute !== null && `${location.pathname}${location.search}` !== startRoute) {
      navigate(startRoute)
    }
    startRouteRef.current = null
  }, [clearAutoplayTimer, location.pathname, location.search, navigate, queryClient])

  const finishTour = useCallback((): void => {
    teardown()
    finish()
  }, [finish, teardown])
  useEffect(() => {
    finishRef.current = finishTour
  }, [finishTour])

  const pauseTour = useCallback((): void => {
    pausedThisSession.current = true
    teardown()
    pause()
  }, [pause, teardown])

  // Auto-start: one timer, rescheduled whenever a dependency changes. No one-shot ref, so a
  // dependency change during the delay cannot cancel the start for good (the old race).
  useEffect(() => {
    if (!loaded || toursApp || activeTour !== null || completed || !idle) return
    if (pausedThisSession.current) return
    let timer = 0
    const fire = (): void => {
      const settings = useSettings.getState()
      if (settings.tours.app) return
      if (useTour.getState().activeTour !== null) return
      // The update card is on screen; the tour may not stack on it. Wait for it to close.
      if (document.querySelector('[data-testid="updater-launch-card"]') !== null) {
        timer = window.setTimeout(fire, ANCHOR_POLL_MS * 2)
        return
      }
      startRouteRef.current = `${location.pathname}${location.search}`
      // A saved index from an older, longer tour would land on the closing card: start over.
      const saved = settings.tourProgress.app
      start('app', saved >= stepsFor('app').length ? 0 : saved)
    }
    timer = window.setTimeout(fire, START_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [loaded, toursApp, activeTour, completed, idle, start, location.pathname, location.search])

  // Per-step driver: enter/restore demo state, navigate, then perform the step's script.
  useEffect(() => {
    if (activeTour !== 'app' || step === null) return
    let cancelled = false
    const teardownGen = demoTeardownGenRef.current
    const cancelledOrTornDown = (): boolean => cancelled || demoTeardownGenRef.current !== teardownGen
    clearAutoplayTimer()

    // Register the whole per-step work as the in-flight run, so Next while it is running
    // accelerates this exact run and advances only once it finishes (see forward).
    const entry: { stepIndex: number; promise: Promise<boolean> } = {
      stepIndex,
      promise: Promise.resolve(false)
    }
    const body = (async (): Promise<boolean> => {
      if (!demoEnteredRef.current) {
        await enterDemo(stepIndex, cancelledOrTornDown)
        if (cancelledOrTornDown()) return false
      } else if (stepIndex < prevIndexRef.current) {
        const snapshot = snapshotsRef.current.get(stepIndex)
        if (snapshot !== undefined && snapshot !== '') {
          await window.api.demoRestore(snapshot)
          if (cancelledOrTornDown()) return false
        }
      } else if (stepIndex > prevIndexRef.current) {
        const snapshot = await snapshotNow()
        if (cancelledOrTornDown()) return false
        snapshotsRef.current.set(stepIndex, snapshot)
      }
      if (cancelledOrTornDown()) return false
      prevIndexRef.current = stepIndex

      if (isCardStep(step)) {
        director.hideCursor()
        return true
      }
      if (step.route !== undefined && location.pathname !== step.route) {
        navigate(step.route)
        await sleep(reducedMotion ? 120 : 450)
        if (cancelledOrTornDown()) return false
      }
      return director.runStep(step, false)
    })()
    entry.promise = body.then(
      (finished) => {
        if (stepRunRef.current === entry) stepRunRef.current = null
        return finished
      },
      (error: unknown) => {
        console.warn('[tour] step script stopped unexpectedly', error)
        if (stepRunRef.current === entry) stepRunRef.current = null
        return false
      }
    )
    stepRunRef.current = entry

    void entry.promise.then((finished) => {
      if (!finished || cancelled) return
      if (autoplayRef.current && !pausedRef.current && stepIndex < stepsFor('app').length - 1) {
        autoplayTimerRef.current = window.setTimeout(() => {
          goNextRef.current()
        }, AUTOPLAY_PAUSE_MS)
      }
    })

    return () => {
      cancelled = true
      if (stepRunRef.current === entry) stepRunRef.current = null
      forwardRef.current?.clear()
      director.cancel()
      clearAutoplayTimer()
    }
    // step.route / location.pathname are read once per step entry on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTour, stepIndex])

  useEffect(() => {
    if (activeTour === 'app') wasAppTourRef.current = true
  }, [activeTour])

  // Resume point: written on every step change while the tour is running.
  useEffect(() => {
    if (activeTour !== 'app') return
    void setTourProgress('app', stepIndex)
  }, [activeTour, stepIndex, setTourProgress])

  // Only a finished APP tour is marked seen here; a pause keeps `tours.app` false. The reader
  // host marks its own flag, so a completed reader tour must not finish the app tour for it.
  useEffect(() => {
    if (!completed || !wasAppTourRef.current) return
    wasAppTourRef.current = false
    void setTourSeen('app')
  }, [completed, setTourSeen])

  // Watchdog: an overlay with no visible card is a dead end. Skip and log.
  useEffect(() => {
    if (activeTour !== 'app') return
    let hiddenSince = 0
    const id = window.setInterval(() => {
      const card = document.querySelector('[data-testid="tour-overlay"] [role="dialog"]')
      if (card !== null) {
        hiddenSince = 0
        return
      }
      if (hiddenSince === 0) {
        hiddenSince = Date.now()
        return
      }
      if (Date.now() - hiddenSince < WATCHDOG_MS) return
      hiddenSince = 0
      console.warn('[tour] watchdog: no visible card for 3s — skipping the step')
      useTour.getState().skipStep()
    }, WATCHDOG_TICK_MS)
    return () => window.clearInterval(id)
  }, [activeTour])

  const goBack = useCallback((): void => {
    // Back always works: drop any pending forward (so it cannot advance later), then step back.
    forwardRef.current?.clear()
    clearAutoplayTimer()
    back()
  }, [back, clearAutoplayTimer])

  const toggleAutoplay = useCallback((): void => {
    const on = !autoplayRef.current
    autoplayRef.current = on
    pausedRef.current = false
    setAutoplay(on)
    setPaused(false)
    clearAutoplayTimer()
  }, [clearAutoplayTimer])

  const togglePaused = useCallback((): void => {
    const nextPaused = !pausedRef.current
    pausedRef.current = nextPaused
    setPaused(nextPaused)
    if (nextPaused) {
      clearAutoplayTimer()
    } else if (autoplayRef.current) {
      clearAutoplayTimer()
      autoplayTimerRef.current = window.setTimeout(() => {
        goNextRef.current()
      }, AUTOPLAY_PAUSE_MS)
    }
  }, [clearAutoplayTimer])

  // The closing card's next steps are real destinations: close the tour, then go there.
  const finishStep = useCallback(
    (action: TourFinishAction) => {
      teardown()
      finish()
      if (action === 'shortcuts') {
        // Open the shell's overlay through the same store the `?` shortcut toggles instead of
        // dispatching a synthetic key while this overlay's capture guard is still mounted.
        useShortcutOverlay.getState().setOpen(true)
        return
      }
      navigate(action === 'backup' ? '/storage' : '/categories')
    },
    [finish, navigate, teardown]
  )

  if (activeTour !== 'app' || step === null) return null

  return (
    <TourOverlay
      step={step}
      index={stepIndex}
      total={total}
      cursor={director.cursor}
      highlightAnchor={highlightAnchor}
      autoplay={autoplay}
      paused={paused}
      forwarding={forwarding}
      onToggleAutoplay={toggleAutoplay}
      onTogglePause={togglePaused}
      onNext={goNext}
      onBack={goBack}
      onFinish={finishTour}
      onEndTour={finishTour}
      onPause={pauseTour}
      onFinishStep={finishStep}
    />
  )
}
