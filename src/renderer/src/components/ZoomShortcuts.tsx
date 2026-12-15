import { useCallback, useEffect, useRef, useState } from 'react'
import {
  UI_ZOOM_RESET,
  UI_ZOOM_STEP,
  clampUiZoom
} from '@shared/settings'
import { zoomIntentFor } from '@/lib/shellZoom'

/** How long the percentage pill stays up after the last change. */
const HUD_MS = 1200
/** One step per this many ms: a trackpad fires dozens of wheel events for one gesture. */
const WHEEL_STEP_MS = 80

/** The Reader is full-screen and owns these chords for page zoom (FR-RDR-04). */
function inReader(): boolean {
  return window.location.hash.startsWith('#/read/')
}

/** `WindowBar` reads this to keep its 64 px caption strip at a constant device height. */
function paintZoom(value: number): void {
  document.documentElement.style.setProperty('--ui-zoom', String(value))
}

/**
 * Shell zoom (D-71): Ctrl +/=, Ctrl −, Ctrl 0 and Ctrl+wheel, 80–125 %, remembered across
 * launches. Two separate factors are tracked:
 *
 * - `saved` is the user's choice from the shortcuts, persisted in `settings.uiZoom`.
 * - `effective` is what the page currently uses. Inside the Reader it is forced to 100 %
 *   without touching `saved`, because the Reader has its own page zoom (FR-RDR-04) and the
 *   shell factor must never compound it. Leaving the Reader restores the saved factor.
 *
 * The saved factor is re-applied on mount because main cannot read settings before the window
 * exists; `lockShellZoom` then holds that factor against Chromium's persisted per-origin zoom.
 */
export function ZoomShortcuts() {
  const api = window.api
  const saved = useRef(UI_ZOOM_RESET)
  const effective = useRef(UI_ZOOM_RESET)
  const lastWheel = useRef(0)
  const hudTimer = useRef<number | null>(null)
  const [hud, setHud] = useState<number | null>(null)

  const apply = useCallback(
    (next: number, persist: boolean, withHud: boolean) => {
      const clamped = clampUiZoom(next)
      if (persist) saved.current = clamped
      effective.current = clamped
      paintZoom(clamped)
      if (withHud) {
        setHud(clamped)
        if (hudTimer.current !== null) window.clearTimeout(hudTimer.current)
        hudTimer.current = window.setTimeout(() => {
          hudTimer.current = null
          setHud(null)
        }, HUD_MS)
      }
      void api.setUiZoom(clamped, persist)
    },
    [api]
  )

  // Restore the saved factor. A failure just leaves the shell at 100 %.
  useEffect(() => {
    let alive = true
    void api
      .settingsGet()
      .then((settings) => {
        if (!alive) return
        const restored = clampUiZoom(settings.uiZoom)
        saved.current = restored
        // A reload while inside the Reader must not scale its page either.
        apply(inReader() ? UI_ZOOM_RESET : restored, false, false)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [api, apply])

  // The Reader's page is always 100 %; every other screen gets the user's factor back.
  useEffect(() => {
    const onRouteChange = (): void => {
      apply(inReader() ? UI_ZOOM_RESET : saved.current, false, false)
    }
    window.addEventListener('hashchange', onRouteChange)
    return () => window.removeEventListener('hashchange', onRouteChange)
  }, [apply])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      if (inReader()) return
      const intent = zoomIntentFor(event.key, event.code)
      if (intent === null) return
      event.preventDefault()
      if (intent === 'reset') apply(UI_ZOOM_RESET, true, true)
      else apply(effective.current + (intent === 'in' ? UI_ZOOM_STEP : -UI_ZOOM_STEP), true, true)
    }

    // Bubble phase on purpose: anything that handled Ctrl+wheel first (the Reader) has already
    // called preventDefault, and the page must never receive Chromium's own zoom.
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey || event.deltaY === 0) return
      if (event.defaultPrevented) return
      if (inReader()) return
      event.preventDefault()
      const now = performance.now()
      if (now - lastWheel.current < WHEEL_STEP_MS) return
      lastWheel.current = now
      apply(effective.current + (event.deltaY < 0 ? UI_ZOOM_STEP : -UI_ZOOM_STEP), true, true)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('wheel', onWheel)
      if (hudTimer.current !== null) window.clearTimeout(hudTimer.current)
    }
  }, [apply])

  if (hud === null) return null

  return (
    <div
      role="status"
      data-testid="zoom-hud"
      className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-text shadow-lg"
    >
      Zoom {Math.round(hud * 100)}%
    </div>
  )
}
