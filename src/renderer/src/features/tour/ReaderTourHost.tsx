/**
 * Reader tour host (FR-RDR-50, automatic): plays the reader tour over the real reader the first
 * time a chapter reaches ready (and `tours.reader` is still false). The Tour Director performs
 * the script — highlights, the fit button, the settings drawer — while the user only presses
 * Next/Back/Skip. The reading settings are snapshotted before the tour and restored on every
 * exit, so the demo toggles never change what the user saved.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useSettings } from '@/store/settings'
import type { ReadingState } from '@shared/reading'

import { currentTourStep, useTour } from './tourstore'
import { isCardStep, stepsFor } from './steps'
import { TourOverlay } from './touroverlay'
import { usePrefersReducedMotion, useTourDirector } from './useTourDirector'

const AUTOPLAY_PAUSE_MS = 2600

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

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
  const next = useTour((s) => s.next)
  const skipStep = useTour((s) => s.skipStep)
  const navigate = useNavigate()
  const reducedMotion = usePrefersReducedMotion()

  const [highlightAnchor, setHighlightAnchor] = useState<string | null>(null)
  const [autoplay, setAutoplay] = useState(false)
  const [paused, setPaused] = useState(false)
  const autoplayRef = useRef(false)
  const pausedRef = useRef(false)
  const startedRef = useRef(false)
  const snapshotRef = useRef<ReadingState | null>(null)
  const autoplayTimerRef = useRef<number | null>(null)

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
    directorRef.current.cancel()
    clearAutoplayTimer()
    restoreSettings()
    finish()
    void setTourSeen('reader')
  }, [clearAutoplayTimer, finish, restoreSettings, setTourSeen])

  const pauseTour = useCallback((): void => {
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

    void (async (): Promise<void> => {
      if (isCardStep(step)) {
        director.hideCursor()
        return
      }
      const finished = await director.runStep(step, false)
      if (!finished || cancelled) return
      if (autoplayRef.current && !pausedRef.current && stepIndex < stepsFor('reader').length - 2) {
        autoplayTimerRef.current = window.setTimeout(() => {
          useTour.getState().next()
        }, AUTOPLAY_PAUSE_MS)
      }
    })()

    return () => {
      cancelled = true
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

  const goNext = useCallback((): void => {
    clearAutoplayTimer()
    next()
  }, [clearAutoplayTimer, next])

  const goBack = useCallback((): void => {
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
        useTour.getState().next()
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
      onToggleAutoplay={toggleAutoplay}
      onTogglePause={togglePaused}
      onNext={goNext}
      onBack={goBack}
      onSkipStep={skipStep}
      onFinish={finishTour}
      onEndTour={finishTour}
      onPause={pauseTour}
    />
  )
}

// Kept for parity with AppTourHost's autoplay pause constant (reader steps are shorter).
void sleep
