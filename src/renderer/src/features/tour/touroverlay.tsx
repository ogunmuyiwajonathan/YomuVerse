/**
 * Generic tour overlay: dim scrim + spotlight cutout + card (FR-UI-09 / FR-RDR-50).
 *
 * Geometry is style props only — no injected <style> (D-38).
 *
 * Never renders null while a tour is active: when the anchor has not been measured yet the card
 * still renders (centred, no spotlight), so a slow screen can never leave an invisible blocking
 * tour. The host skips the step after its anchor deadline.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import type { TourStep } from './steps'

export interface TourOverlayProps {
  step: TourStep
  index: number
  total: number
  onNext: () => void
  onBack: () => void
  onSkipStep: () => void
  /** Advance past the last step (Done). */
  onFinish: () => void
  /** End the tour on purpose: marks it seen. */
  onEndTour: () => void
  /** Close for now: keeps the resume point, does not mark the tour seen. */
  onPause: () => void
  /**
   * Measured highlight rect. Omitted → measured from `[data-tour]` in the live DOM.
   * `null` → the anchor is not on screen yet; the card renders without a spotlight.
   */
  rect?: DOMRect | null
}

const CAPTION_RESERVE_TOP = 64
const CAPTION_RESERVE_RIGHT = 160
const HIGHLIGHT_PAD = 6
const CARD_WIDTH = 340
const GAP = 12

function measure(target: string): DOMRect | null {
  if (typeof document === 'undefined') return null
  const el = document.querySelector(`[data-tour="${target}"]`)
  if (el === null) return null
  return el.getBoundingClientRect()
}

function placeCard(rect: DOMRect): { top: number; left: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720
  let top = rect.bottom + GAP
  let left = rect.left
  // Prefer below; flip above when there is no room (and clear the caption strip).
  if (top + 200 > vh) {
    top = Math.max(CAPTION_RESERVE_TOP + GAP, rect.top - GAP - 200)
  }
  left = Math.min(left, vw - CAPTION_RESERVE_RIGHT - CARD_WIDTH)
  left = Math.max(16, left)
  top = Math.max(CAPTION_RESERVE_TOP + 8, Math.min(top, vh - 80))
  return { top, left }
}

/** The card's position while the anchor is not measured yet: centred, clear of the caption. */
function placeFallbackCard(): { top: number; left: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  return { top: 120, left: Math.max(16, Math.round((vw - CARD_WIDTH) / 2)) }
}

export function TourOverlay({
  step,
  index,
  total,
  onNext,
  onBack,
  onSkipStep,
  onFinish,
  onEndTour,
  onPause,
  rect: rectProp
}: TourOverlayProps) {
  const [rect, setRect] = useState<DOMRect | null>(() =>
    rectProp !== undefined ? rectProp : measure(step.anchor)
  )
  // Adjust during render when the target/prop changes (no effect setState).
  const measureKey = rectProp === undefined ? `t:${step.anchor}` : 'prop'
  const [lastKey, setLastKey] = useState(measureKey)
  if (lastKey !== measureKey) {
    setLastKey(measureKey)
    setRect(rectProp !== undefined ? rectProp : measure(step.anchor))
  }
  const cardRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const keepGoingRef = useRef<HTMLButtonElement>(null)
  const isLast = index >= total - 1
  const isAction = step.kind !== 'info'
  // A confirm belongs to the step it was opened on; a new step starts from the card's controls.
  const [confirmStep, setConfirmStep] = useState<string | null>(null)
  const confirming = confirmStep === step.id

  const remeasure = useCallback(() => {
    if (rectProp !== undefined) {
      setRect(rectProp)
      return
    }
    setRect(measure(step.anchor))
  }, [step.anchor, rectProp])

  useEffect(() => {
    if (rectProp !== undefined || typeof window === 'undefined') return
    const onScrollOrResize = (): void => remeasure()
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    const ro = new ResizeObserver(onScrollOrResize)
    const el = document.querySelector(`[data-tour="${step.anchor}"]`)
    if (el) ro.observe(el)
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
      ro.disconnect()
    }
  }, [step.anchor, remeasure, rectProp])

  // The anchor may mount after the step starts (route just changed). Poll for it, so the
  // spotlight appears without the host owning geometry. The host skips the step at the same
  // ~2 s deadline, so this loop never outlives its step.
  useEffect(() => {
    if (rectProp !== undefined || rect !== null || typeof window === 'undefined') return
    const deadline = Date.now() + 2000
    const id = window.setInterval(() => {
      const next = measure(step.anchor)
      if (next !== null) {
        window.clearInterval(id)
        setRect(next)
        return
      }
      if (Date.now() >= deadline) window.clearInterval(id)
    }, 100)
    return () => window.clearInterval(id)
  }, [step.anchor, rect, rectProp])

  // Focus: the primary action for info steps, the always-present escape for action steps.
  useEffect(() => {
    if (confirming) {
      keepGoingRef.current?.focus()
      return
    }
    primaryRef.current?.focus()
  }, [confirming, step.id, isAction])

  // Keyboard + focus trap, same pattern as AppShortcutOverlay.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setConfirmStep((open) => (open === step.id ? null : step.id))
        return
      }
      if (confirming) return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onBack()
        return
      }
      const target = event.target as HTMLElement | null
      const onButton = target?.tagName === 'BUTTON'
      if ((event.key === 'Enter' || event.key === ' ') && !onButton) {
        if (isAction) return
        event.preventDefault()
        if (isLast) onFinish()
        else onNext()
        return
      }
      if (event.key === 'ArrowRight') {
        if (isAction) return
        event.preventDefault()
        if (isLast) onFinish()
        else onNext()
        return
      }
      if (event.key !== 'Tab') return
      const focusables = cardRef.current?.querySelectorAll<HTMLElement>('button')
      if (focusables === undefined || focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [confirming, step.id, isAction, isLast, onBack, onFinish, onNext])

  const card = rect !== null ? placeCard(rect) : placeFallbackCard()
  const pad = HIGHLIGHT_PAD
  const spot =
    rect !== null
      ? {
          top: rect.top - pad,
          left: rect.left - pad,
          width: rect.width + pad * 2,
          height: rect.height + pad * 2
        }
      : null

  // Four scrim panels leave a hole for the spotlight (no CSS clip-path injection).
  const panels =
    spot === null
      ? [{ top: 0, left: 0, width: '100%', height: '100%' }]
      : [
          { top: 0, left: 0, width: '100%', height: `${Math.max(0, spot.top)}px` },
          {
            top: `${spot.top + spot.height}px`,
            left: 0,
            width: '100%',
            height: `calc(100% - ${spot.top + spot.height}px)`
          },
          { top: `${spot.top}px`, left: 0, width: `${Math.max(0, spot.left)}px`, height: `${spot.height}px` },
          {
            top: `${spot.top}px`,
            left: `${spot.left + spot.width}px`,
            width: `calc(100% - ${spot.left + spot.width}px)`,
            height: `${spot.height}px`
          }
        ]

  return (
    <div className="fixed inset-0 z-[120]" data-testid="tour-overlay" aria-live="polite">
      {panels.map((style, i) => (
        <div
          key={i}
          className="absolute bg-black/60"
          style={{ ...style, position: 'absolute' }}
          aria-hidden="true"
        />
      ))}
      {spot !== null ? (
        <div
          className="pointer-events-none absolute rounded-md border-2 border-accent motion-safe:animate-pulse"
          style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
          aria-hidden="true"
        />
      ) : null}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={step.title}
        data-testid="tour-card"
        className="absolute w-[var(--tour-card-w)] rounded-card border border-border bg-surface-raised p-4 shadow-2xl"
        style={{ top: card.top, left: card.left, width: CARD_WIDTH }}
      >
        {confirming ? (
          <div data-testid="tour-pause-confirm">
            <p className="text-[11px] text-text-subtle" data-testid="tour-progress">
              {index + 1} of {total}
            </p>
            <h2 className="mt-1 text-sm font-semibold text-text">Pause the tour?</h2>
            <p className="mt-2 text-xs leading-relaxed text-text-muted">
              Resume later and you will pick up at this step. End tour marks it done; you can
              replay it from Settings.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                ref={keepGoingRef}
                type="button"
                onClick={() => setConfirmStep(null)}
                data-testid="tour-keep-going"
                className="hit-target btn-primary cursor-pointer rounded-pill px-3 py-1 text-xs font-semibold"
              >
                Keep going
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPause}
                  data-testid="tour-pause"
                  className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
                >
                  Resume later
                </button>
                <button
                  type="button"
                  onClick={onEndTour}
                  data-testid="tour-end"
                  className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-danger hover:text-danger"
                >
                  End tour
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <p className="text-[11px] text-text-subtle" data-testid="tour-progress">
              {index + 1} of {total}
            </p>
            <h2 className="mt-1 text-sm font-semibold text-text">{step.title}</h2>
            <p className="mt-2 text-xs leading-relaxed text-text-muted">{step.body}</p>
            {isAction ? (
              <p className="mt-2 text-[11px] text-text-subtle" data-testid="tour-action-hint">
                {step.hint ?? 'Do the highlighted action, or skip this step.'}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onEndTour}
                data-testid="tour-cancel"
                className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
              >
                End tour
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onBack}
                  disabled={index === 0}
                  data-testid="tour-back"
                  className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text disabled:cursor-default disabled:opacity-40"
                >
                  Back
                </button>
                <button
                  type="button"
                  ref={isAction ? primaryRef : undefined}
                  onClick={onSkipStep}
                  data-testid="tour-skip-step"
                  className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
                >
                  Skip step
                </button>
                {isAction ? null : (
                  <button
                    ref={isAction ? undefined : primaryRef}
                    type="button"
                    onClick={() => (isLast ? onFinish() : onNext())}
                    data-testid="tour-next"
                    className="hit-target btn-primary cursor-pointer rounded-pill px-3 py-1 text-xs font-semibold"
                  >
                    {isLast ? 'Done' : 'Next'}
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
