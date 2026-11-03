import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

import { clampScrollPosition, frameDistancePx, isAtScrollEnd } from '@shared/reader/autoScroll'
import {
  clearPause,
  createAutoScrollState,
  isAutoScrolling,
  pauseAutoScroll,
  resumeAutoScroll,
  setAutoScrollSpeed,
  stopAutoScroll,
  toggleAutoScroll,
  type AutoScrollState,
  type PauseReason
} from '@shared/reader/autoScrollState'
import {
  READER_SPEED_PRESETS,
  clampSpeedStep,
  shiftSpeedStep,
  speedStepToPxPerSecond
} from '@shared/reader/speed'

/**
 * Auto-scroll driver (FR-RDR-49): the rAF loop, separated from React so the frame math can be
 * tested with a fake clock.
 *
 * - delta-time motion, so 60 Hz and 144 Hz panels cover the same distance;
 * - `frameDistancePx` clamps a stalled frame to 100 ms, so a throttled tab never teleports;
 * - sub-pixel positions are written straight to `scrollTop` (no rounding per frame);
 * - the speed ceiling is Fast (800 px/s); Turbo stays unmeasured and therefore unwired.
 */
export interface AutoScrollDriverOptions {
  getPosition(): number
  getMax(): number
  setPosition(position: number): void
  /** Hard ceiling; never above Fast, whatever a caller asks for. */
  maxPxPerSecond?: number
  initialSpeedStep?: number
  onState?(state: AutoScrollState): void
  onEnd?(): void
  requestFrame?(callback: (timeMs: number) => void): number
  cancelFrame?(handle: number): void
}

export interface AutoScrollDriver {
  state(): AutoScrollState
  speedPxPerSecond(): number
  start(): void
  stop(): void
  toggle(): void
  pause(reason: PauseReason): void
  clearPause(reason: PauseReason): void
  setSpeed(speedStep: number): void
  pageReady(ready: boolean): void
}

export function createAutoScrollDriver(options: AutoScrollDriverOptions): AutoScrollDriver {
  const requestFrame =
    options.requestFrame ??
    ((callback: (timeMs: number) => void) => requestAnimationFrame(callback))
  const cancelFrame = options.cancelFrame ?? ((handle: number) => cancelAnimationFrame(handle))
  const maxPxPerSecond = Math.min(
    options.maxPxPerSecond ?? READER_SPEED_PRESETS.fast,
    READER_SPEED_PRESETS.fast
  )

  let state = createAutoScrollState(options.initialSpeedStep)
  let frame = 0
  let lastFrameAt: number | null = null
  let endReported = false

  const moving = (): boolean => isAutoScrolling(state)
  const speedPxPerSecond = (): number =>
    speedStepToPxPerSecond(state.speedStep, maxPxPerSecond)

  const cancel = (): void => {
    if (frame !== 0) cancelFrame(frame)
    frame = 0
    lastFrameAt = null
  }

  const tick = (timeMs: number): void => {
    frame = 0
    if (!moving()) {
      lastFrameAt = null
      return
    }
    const dtMs = lastFrameAt === null ? 0 : timeMs - lastFrameAt
    lastFrameAt = timeMs

    const position = options.getPosition()
    const max = options.getMax()
    if (max > 0 && isAtScrollEnd(position, max)) {
      state = stopAutoScroll(state)
      if (!endReported) {
        endReported = true
        options.onEnd?.()
      }
      options.onState?.(state)
      return
    }
    endReported = false
    const distance = frameDistancePx(speedPxPerSecond(), dtMs)
    if (distance > 0) {
      options.setPosition(clampScrollPosition(position + distance, max))
    }
    schedule()
  }

  const schedule = (): void => {
    if (frame !== 0 || !moving()) return
    frame = requestFrame(tick)
  }

  const apply = (next: AutoScrollState): void => {
    if (next === state) return
    const wasMoving = moving()
    state = next
    options.onState?.(state)
    if (!state.running) {
      cancel()
      return
    }
    if (moving() && !wasMoving) {
      lastFrameAt = null
      schedule()
    } else if (!moving()) {
      cancel()
    }
  }

  return {
    state: () => state,
    speedPxPerSecond,
    start(): void {
      if (state.running) {
        apply(resumeAutoScroll(state))
      } else {
        endReported = false
        apply(toggleAutoScroll(state))
      }
    },
    stop(): void {
      endReported = false
      apply(stopAutoScroll(state))
    },
    toggle(): void {
      endReported = false
      if (state.running && state.pausedBy.length > 0) {
        // Space is the explicit "carry on": clear every cause at once.
        apply(resumeAutoScroll(state))
      } else if (state.running) {
        apply(stopAutoScroll(state))
      } else {
        apply(toggleAutoScroll(state))
      }
    },
    pause(reason: PauseReason): void {
      apply(pauseAutoScroll(state, reason))
    },
    clearPause(reason: PauseReason): void {
      apply(clearPause(state, reason))
    },
    setSpeed(speedStep: number): void {
      apply(setAutoScrollSpeed(state, speedStep))
    },
    pageReady(ready: boolean): void {
      apply(ready ? clearPause(state, 'stalled') : pauseAutoScroll(state, 'stalled'))
    }
  }
}

/** Wheel gestures settle; the pause clears itself so a scroll does not stick. */
const WHEEL_CLEAR_MS = 250
/** Arrow/PageUp/Home navigation: one short hold per key press. */
const KEY_CLEAR_MS = 400

export interface UseAutoScrollOptions {
  readonly scrollerRef: RefObject<HTMLElement | null>
  /** False in the paged modes: the loop stops and Space is left to the browser. */
  readonly enabled: boolean
  /** FR-RDR-34: false while the page under the viewport is still decoding. */
  readonly pageReady: boolean
  readonly initialSpeedStep?: number
  /** Persist the slider position (FR-RDR-11); called for keys and the UI slider alike. */
  readonly onSpeedChange?: (speedStep: number) => void
  /** Reached the end: the Reader shows its prompt and never switches chapter by itself. */
  readonly onEnd?: () => void
}

export interface AutoScrollApi {
  readonly running: boolean
  readonly pausedBy: readonly PauseReason[]
  readonly moving: boolean
  readonly speedStep: number
  readonly speedPxPerSecond: number
  toggle(): void
  stop(): void
  pause(reason: PauseReason): void
  clearPause(reason: PauseReason): void
  setSpeed(speedStep: number): void
}

function isEditable(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  if (element.isContentEditable) return true
  return /^(input|textarea|select)$/i.test(element.tagName)
}

/** Keys that move the reader by themselves (FR-RDR-14: pause while the user drives). */
const NAVIGATION_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End'
])

export function useAutoScroll(options: UseAutoScrollOptions): AutoScrollApi {
  const [state, setState] = useState<AutoScrollState>(() =>
    createAutoScrollState(options.initialSpeedStep)
  )

  const [driver] = useState(() =>
    createAutoScrollDriver({
      getPosition: () => options.scrollerRef.current?.scrollTop ?? 0,
      getMax: () => {
        const element = options.scrollerRef.current
        return element ? Math.max(0, element.scrollHeight - element.clientHeight) : 0
      },
      setPosition: (position) => {
        const element = options.scrollerRef.current
        if (element) element.scrollTop = position
      },
      initialSpeedStep: options.initialSpeedStep,
      onState: setState,
      onEnd: () => options.onEnd?.()
    })
  )

  const { enabled, pageReady, scrollerRef, onSpeedChange } = options

  useEffect(() => {
    if (!enabled) driver.stop()
  }, [enabled, driver])

  useEffect(() => {
    driver.pageReady(pageReady)
  }, [pageReady, driver])

  useEffect(() => {
    return () => driver.stop()
  }, [driver])

  useEffect(() => {
    if (!enabled) return
    const element = scrollerRef.current
    let wheelTimer = 0
    let keyTimer = 0

    const onWheel = (): void => {
      driver.pause('wheel')
      window.clearTimeout(wheelTimer)
      wheelTimer = window.setTimeout(() => driver.clearPause('wheel'), WHEEL_CLEAR_MS)
    }
    const onScrollerPointerDown = (): void => driver.pause('drag')
    const onPointerUp = (): void => driver.clearPause('drag')
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (isEditable(event.target)) return
      if (event.code === 'Space') {
        event.preventDefault()
        driver.toggle()
        return
      }
      if (driver.state().running && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        // FR-RDR-13: while auto-scroll is active the arrows tune speed, they do not scroll.
        event.preventDefault()
        const next = shiftSpeedStep(driver.state().speedStep, event.key === 'ArrowUp' ? 1 : -1)
        driver.setSpeed(next)
        onSpeedChange?.(next)
        return
      }
      if (NAVIGATION_KEYS.has(event.key) && driver.state().running) {
        driver.pause('key')
        window.clearTimeout(keyTimer)
        keyTimer = window.setTimeout(() => driver.clearPause('key'), KEY_CLEAR_MS)
      }
    }
    const onBlur = (): void => driver.pause('blur')
    const onFocus = (): void => driver.clearPause('blur')

    element?.addEventListener('wheel', onWheel, { passive: true })
    element?.addEventListener('pointerdown', onScrollerPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearTimeout(wheelTimer)
      window.clearTimeout(keyTimer)
      element?.removeEventListener('wheel', onWheel)
      element?.removeEventListener('pointerdown', onScrollerPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [enabled, driver, scrollerRef, onSpeedChange])

  return {
    running: state.running,
    pausedBy: state.pausedBy,
    moving: isAutoScrolling(state),
    speedStep: state.speedStep,
    speedPxPerSecond: speedStepToPxPerSecond(state.speedStep, READER_SPEED_PRESETS.fast),
    toggle: () => driver.toggle(),
    stop: () => driver.stop(),
    pause: (reason) => driver.pause(reason),
    clearPause: (reason) => driver.clearPause(reason),
    setSpeed: (speedStep) => {
      const next = clampSpeedStep(speedStep)
      driver.setSpeed(next)
      options.onSpeedChange?.(next)
    }
  }
}


