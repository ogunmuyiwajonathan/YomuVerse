/**
 * Reader tour host (FR-RDR-50, automatic): plays the reader tour over the real reader the first
 * time a chapter reaches ready (and `tours.reader` is still false). The Tour Director performs
 * the script — highlights, the fit button, the settings drawer — while the user only presses
 * Next/Back/Skip. The reading settings are snapshotted before the tour and restored on every
 * exit, so the demo toggles never change what the user saved.
 *
 * Next while a step's script is still running accelerates that run and advances only once it
 * settles (or the hard cap fires), matching the app tour host.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useSettings } from '@/store/settings'
import type { ReadingState } from '@shared/reading'

import { currentTourStep, useTour } from './tourstore'
import { isCardStep, stepsFor } from './steps'
import { TourOverlay } from './touroverlay'
import {
  createForwardController,
  usePrefersReducedMotion,
  useTourDirector,
  type TourForwardController,
  type TourStepRun
} from './useTourDirector'

const AUTOPLAY_PAUSE_MS = 2600

export function ReaderTourHost({ ready }: { ready: boolean }) {
  const toursReader = useSettings((s) => s.tours.reader)
  const incognito = useSettings((s) => s.incognito)
  const setTourSeen = useSettings((s) => s.setTourSeen)
  const setTourProgress = useSettings((s) => s.setTourProgress)
  const activeTour = useTour((s) => s.activeTour)
  const stepIndex = useTour((s) => s.stepIndex)
  const start = useTour((s) => s.start)
  const finish = useTour((s) => s.finish)
  const pause = useTour((s) => s.pause)
  const back = useTour((s) => s.back)
  const navigate = useNavigate()
  const reducedMotion = usePrefersReducedMotion()

  const [highlightAnchor, setHighlightAnchor] = useState<string | null>(null)
  const [autoplay, setAutoplay] = useState(false)
  const [paused, setPaused] = useState(false)
  const [forwarding, setForwarding] = useState(false)
  const autoplayRef = useRef(false)
  const pausedRef = useRef(false)
  const startedRef = useRef(false)
  const snapshotRef = useRef<ReadingState | null>(null)
  const autoplayTimerRef = useRef<number | null>(null)
  /** The script run currently in flight for the active step, so Next can forward it. */
  const stepRunRef = useRef<TourStepRun | null>(null)
  /** Latest host finish, so forwarding the last scripted step still restores settings. */
  const finishRef = useRef<() => void>(() => {})

  const step = activeTour === 'reader' ? currentTourStep('reader', stepIndex) : null
  const total = stepsFor('reader').length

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

  // One Next/Back coordinator for the lifetime of the host, reading the live director and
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
          // The last scripted step (reader settings) finishes through the host, so the saved
          // reading settings are restored and the tour is marked seen.
          finishRef.current()
          return
        }
        state.next()
      },
      getRun: () => stepRunRef.current,
      getStepIndex: () => useTour.getState().stepIndex,
      isCard: () => {
        const current = currentTourStep('reader', useTour.getState().stepIndex)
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

  const restoreSettings = useCallback((): void => {
    const snapshot = snapshotRef.current
    if (snapshot === null) return
    snapshotRef.current = null
    void useSettings.getState().replaceReading(snapshot)
  }, [])

  // Restore on unmount too (chapter closed mid-tour): the demo toggles must not outlive the tour.
  useEffect(() => {
    return () => {
      const snapshot = snapshotRef.current
      if (snapshot !== null) {
        snapshotRef.current = null
        void useSettings.getState().replaceReading(snapshot)
      }
    }
  }, [])

  const finishTour = useCallback((): void => {
    forwardRef.current?.clear()
    directorRef.current.cancel()
    clearAutoplayTimer()
    restoreSettings()
    finish()
    void setTourSeen('reader')
  }, [clearAutoplayTimer, finish, restoreSettings, setTourSeen])
  useEffect(() => {
    finishRef.current = finishTour
  }, [finishTour])

  const pauseTour = useCallback((): void => {
    forwardRef.current?.clear()
    directorRef.current.cancel()
    clearAutoplayTimer()
    restoreSettings()
    pause()
  }, [clearAutoplayTimer, pause, restoreSettings])

  // Start once, on the first ready chapter, unless seen, incognito (nothing may be recorded or
  // rehearsed there), or another tour is already playing.
  useEffect(() => {
    if (!ready || toursReader || incognito || activeTour !== null || startedRef.current) return
    startedRef.current = true
    snapshotRef.current = JSON.parse(JSON.stringify(useSettings.getState().reading)) as ReadingState
    const saved = useSettings.getState().tourProgress.reader
    start('reader', saved >= stepsFor('reader').length ? 0 : saved)
  }, [activeTour, incognito, ready, start, toursReader])

  useEffect(() => {
    if (activeTour !== 'reader' || step === null) return
    let cancelled = false
    clearAutoplayTimer()

    // Register the step's script as the in-flight run, so Next accelerates it and advances
    // only once it settles.
    const entry: { stepIndex: number; promise: Promise<boolean> } = {
      stepIndex,
      promise: Promise.resolve(false)
    }
    const body = (async (): Promise<boolean> => {
      if (isCardStep(step)) {
        director.hideCursor()
        return true
      }
      return director.runStep(step, false)
    })()
    entry.promise = body.then(
      (finished) => {
        if (stepRunRef.current === entry) stepRunRef.current = null
        return finished
      },
      (error: unknown) => {
        console.warn('[tour] reader step script stopped unexpectedly', error)
        if (stepRunRef.current === entry) stepRunRef.current = null
        return false
      }
    )
    stepRunRef.current = entry

    void entry.promise.then((finished) => {
      if (!finished || cancelled) return
      if (autoplayRef.current && !pausedRef.current && stepIndex < stepsFor('reader').length - 2) {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTour, stepIndex])

  // Resume point, written on every step change while the reader tour is running.
  useEffect(() => {
    if (activeTour !== 'reader') return
    void setTourProgress('reader', stepIndex)
  }, [activeTour, setTourProgress, stepIndex])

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

  if (activeTour !== 'reader' || step === null) return null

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
    />
  )
}
