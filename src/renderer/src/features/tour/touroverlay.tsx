/**
 * Generic tour overlay: dim scrim + spotlight cutout + card (FR-UI-09 / FR-RDR-50).
 *
 * Geometry is style props only — no injected <style> (D-38). Reduced motion keeps the
 * highlight static (`motion-safe:` on the pulse). Missing `data-tour` target renders null.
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
  onFinish: () => void
  onCancel: () => void
  /**
   * Pre-measured highlight rect. Omitted → measured from `[data-tour]` in the live DOM.
   * Tests (node env, no DOM) pass a rect so static markup can still render the card.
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

export function TourOverlay({
  step,
  index,
  total,
  onNext,
  onBack,
  onSkipStep,
  onFinish,
  onCancel,
  rect: rectProp
}: TourOverlayProps) {
  const [rect, setRect] = useState<DOMRect | null>(() =>
    rectProp !== undefined ? rectProp : measure(step.target)
  )
  // Adjust during render when the target/prop changes (no effect setState).
  const measureKey = rectProp === undefined ? `t:${step.target}` : 'prop'
  const [lastKey, setLastKey] = useState(measureKey)
  if (lastKey !== measureKey) {
    setLastKey(measureKey)
    setRect(rectProp !== undefined ? rectProp : measure(step.target))
  }
  const cardRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const isLast = index >= total - 1
  const isAction = step.mode === 'action'

  const remeasure = useCallback(() => {
    if (rectProp !== undefined) {
      setRect(rectProp)
      return
    }
    setRect(measure(step.target))
  }, [step.target, rectProp])

  useEffect(() => {
    if (rectProp !== undefined || typeof window === 'undefined') return
    const onScrollOrResize = (): void => remeasure()
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    const ro = new ResizeObserver(onScrollOrResize)
    const el = document.querySelector(`[data-tour="${step.target}"]`)
    if (el) ro.observe(el)
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
      ro.disconnect()
    }
  }, [step.target, remeasure, rectProp])

  // Focus trap + Esc, same pattern as AppShortcutOverlay.
  useEffect(() => {
    closeRef.current?.focus()
    const previous = document.activeElement as HTMLElement | null
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onBack()
        return
      }
      if (event.key === 'ArrowRight' && !isAction) {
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
  }, [isAction, isLast, onBack, onCancel, onFinish, onNext])

  if (rect === null) return null

  const card = placeCard(rect)
  const pad = HIGHLIGHT_PAD
  const spot = {
    top: rect.top - pad,
    left: rect.left - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2
  }

  // Four scrim panels leave a hole for the spotlight (no CSS clip-path injection).
  const panels = [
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
      <div
        className="pointer-events-none absolute rounded-md border-2 border-accent motion-safe:animate-pulse"
        style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
        aria-hidden="true"
      />
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={step.title}
        data-testid="tour-card"
        className="absolute w-[var(--tour-card-w)] rounded-card border border-border bg-surface-raised p-4 shadow-2xl"
        style={{ top: card.top, left: card.left, width: CARD_WIDTH }}
      >
        <p className="text-[11px] text-text-subtle" data-testid="tour-progress">
          {index + 1} / {total}
        </p>
        <h2 className="mt-1 text-sm font-semibold text-text">{step.title}</h2>
        <p className="mt-2 text-xs leading-relaxed text-text-muted">{step.body}</p>
        {isAction ? (
          <p className="mt-2 text-[11px] text-text-subtle" data-testid="tour-action-hint">
            Do the highlighted action, or skip this step.
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <button
            ref={closeRef}
            type="button"
            onClick={onCancel}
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
              onClick={onSkipStep}
              data-testid="tour-skip-step"
              className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted hover:border-accent hover:text-text"
            >
              Skip step
            </button>
            {isAction ? null : (
              <button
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
      </div>
    </div>
  )
}
