/**
 * App tour host (FR-UI-09): mounts the overlay for the app tour and auto-starts it once setup
 * is complete and `tours.app` is still false.
 *
 * The host owns everything that used to make the tour vanish:
 * - it navigates to the step's `route` before measuring;
 * - it waits up to ~2 s for the step's `data-tour` anchor, then skips the step (never a blank,
 *   blocking overlay) and ends with a toast if that was the last step;
 * - a watchdog skips a step if no card has been visible for 3 s;
 * - it persists the step index, so quitting mid-tour resumes instead of restarting;
 * - it starts from a single rescheduled timer once the shell is idle (no splash, no popup), and
 *   never restarts a tour the user just paused this session.
 *
 * Finish (last step or End tour) writes `tours.app = true`; Pause only keeps the resume point.
 */

import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useSettings } from '@/store/settings'
import { toast } from '@/store/toasts'

import { currentTourStep, useTour } from './tourstore'
import { stepsFor } from './steps'
import type { TourFinishAction } from './steps'
import { TourOverlay } from './touroverlay'

const START_DELAY_MS = 600
/** How long an anchor may take to mount before its step is skipped. */
const ANCHOR_WAIT_MS = 2000
/** Backstop: if no card has been visible for this long, skip the step. */
const WATCHDOG_MS = 3000
const WATCHDOG_TICK_MS = 500
const ANCHOR_POLL_MS = 100
/** How long the card holds an action step's success beat before the tour moves on. */
const CELEBRATE_MS = 520

function findAnchor(anchor: string): DOMRect | null {
  if (typeof document === 'undefined') return null
  const el = document.querySelector(`[data-tour="${anchor}"]`)
  if (el === null) return null
  const rect = el.getBoundingClientRect()
  // A mounted-but-hidden element (display:none, zero-size) is not a usable anchor.
  if (rect.width === 0 && rect.height === 0) return null
  return rect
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
  const celebrate = useTour((s) => s.celebrate)
  const start = useTour((s) => s.start)
  const finish = useTour((s) => s.finish)
  const pause = useTour((s) => s.pause)
  const back = useTour((s) => s.back)
  const next = useTour((s) => s.next)
  const skipStep = useTour((s) => s.skipStep)
  const location = useLocation()
  const navigate = useNavigate()
  const pausedThisSession = useRef(false)

  const step = activeTour === 'app' ? currentTourStep('app', stepIndex) : null
  const total = stepsFor('app').length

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
      // A saved index from an older, longer tour would land on the closing card: start over.
      const saved = settings.tourProgress.app
      start('app', saved >= stepsFor('app').length ? 0 : saved)
    }
    timer = window.setTimeout(fire, START_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [loaded, toursApp, activeTour, completed, idle, start, location.pathname])

  // Open the step's screen before measuring.
  useEffect(() => {
    if (step === null || step.route === undefined) return
    if (location.pathname !== step.route) {
      // Arriving on the completion route IS this step's action (click Discover): stay there
      // through the success beat instead of bouncing back to the screen the step started on.
      if (step.completeOnRoute !== undefined && location.pathname.startsWith(step.completeOnRoute)) return
      if (celebrate) return
      navigate(step.route)
    }
  }, [step, location.pathname, navigate, celebrate])

  // A step that is its own navigation (click Discover) completes when the user actually arrives.
  useEffect(() => {
    if (step === null || step.completion === undefined || step.completeOnRoute === undefined) return
    if (!location.pathname.startsWith(step.completeOnRoute)) return
    useTour.getState().completeAction(step.completion)
  }, [step, location.pathname])

  // Wait for the anchor so the overlay can measure it. Still missing at the deadline → skip,
  // never block: the overlay renders a card without a spotlight in the meantime.
  useEffect(() => {
    if (step === null || step.anchor === '') return
    if (step.route !== undefined && location.pathname !== step.route) return
    // A step on a page the user opens themselves (a title page) waits for that page instead of
    // being skipped while it is closed; its card stays up with the hint and no spotlight.
    if (step.waitUntilRoute !== undefined && !location.pathname.startsWith(step.waitUntilRoute)) {
      return
    }
    // A step with a real-world completion (install, pick, open) never deadline-skips: it
    // completes early when the user does the thing, its anchor appears whenever the screen is
    // ready, and Next always works — so there is nothing to rescue by skipping.
    if (step.completion !== undefined) return
    if (findAnchor(step.anchor) !== null) return
    let cancelled = false
    const deadline = Date.now() + ANCHOR_WAIT_MS
    const poll = window.setInterval(() => {
      if (cancelled) return
      if (findAnchor(step.anchor) !== null) {
        window.clearInterval(poll)
        return
      }
      if (Date.now() < deadline) return
      window.clearInterval(poll)
      const state = useTour.getState()
      const wasLast = state.stepIndex >= stepsFor('app').length - 1
      console.warn(
        `[tour] anchor "${step.anchor}" did not mount within ${ANCHOR_WAIT_MS}ms — skipping step ${state.stepIndex + 1}`
      )
      state.skipStep()
      if (wasLast) {
        toast.info(
          'Tour finished early',
          'A screen was not ready. You can replay the tour from Settings > About.'
        )
      }
    }, ANCHOR_POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(poll)
    }
  }, [step, stepIndex, location.pathname])

  // Resume point: written on every step change while the tour is running.
  useEffect(() => {
    if (activeTour !== 'app') return
    void setTourProgress('app', stepIndex)
  }, [activeTour, stepIndex, setTourProgress])

  // Only a finished tour is marked seen; a pause keeps `tours.app` false.
  useEffect(() => {
    if (!completed) return
    void setTourSeen('app')
  }, [completed, setTourSeen])

  // An action step's real event fired (never a button): hold the card on its success beat for a
  // moment so the user sees that it registered, then move on automatically.
  useEffect(() => {
    if (!celebrate) return
    const id = window.setTimeout(() => useTour.getState().skipStep(), CELEBRATE_MS)
    return () => window.clearTimeout(id)
  }, [celebrate])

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

  const endTour = useCallback(() => finish(), [finish])
  const pauseTour = useCallback(() => {
    pausedThisSession.current = true
    pause()
  }, [pause])

  // The closing card's next steps are real destinations: close the tour, then go there.
  const finishStep = useCallback(
    (action: TourFinishAction) => {
      finish()
      if (action === 'shortcuts') {
        // The same chord the shell listens for (FR-UI-07); dispatched on the body so the
        // handler's input guard sees a real element target.
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }))
        return
      }
      navigate(action === 'backup' ? '/storage' : '/categories')
    },
    [finish, navigate]
  )

  if (activeTour !== 'app' || step === null) return null

  return (
    <TourOverlay
      step={step}
      index={stepIndex}
      total={total}
      celebrate={celebrate}
      onNext={next}
      onBack={back}
      onSkipStep={skipStep}
      onFinish={finish}
      onEndTour={endTour}
      onPause={pauseTour}
      onFinishStep={finishStep}
    />
  )
}
