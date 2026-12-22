/**
 * Tour Director (FR-UI-09/FR-RDR-50, automatic tours): performs a step's script on the real UI.
 *
 * The user only presses Next/Back/Skip. The director glides a virtual cursor to each scripted
 * target, presses (a genuine click dispatched on the real element), types character by character
 * through the native input setter so React controlled inputs see real input events, and waits —
 * so what the user watches is the actual interface reacting, never a mock. Navigation goes
 * through the router the host passes in.
 *
 * Failure rule: an anchor that does not mount within ~2 s logs and skips that ACTION, never the
 * whole step silently — the script carries on and the card stays honest. Cancellation is by run
 * token: stepping away (Next/Back/exit) invalidates the in-flight run.
 *
 * Three speeds, one script:
 * - `play` is the normal watchable speed.
 * - `fast` is the Next fast-forward: the same actions on the same real UI, visibly accelerated
 *   (short glides, capped waits, near-instant typing). `accelerate()` flips the IN-FLIGHT run to
 *   fast immediately, waking whatever sleep or glide is pending, and every later wait in that run
 *   uses the fast timings too.
 * - `silent` is the fast-forward used on resume: same actions, no glide, minimal waits, so
 *   demo state can be rebuilt to the resumed step without playing the whole tour again.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

import type { TourStep } from './steps'

export interface TourCursorState {
  readonly x: number
  readonly y: number
  readonly visible: boolean
  readonly pressing: boolean
}

export type TourDirectorMode = 'play' | 'fast' | 'silent'

const HIDDEN_CURSOR: TourCursorState = { x: -100, y: -100, visible: false, pressing: false }
const ANCHOR_WAIT_MS = 2000
const ANCHOR_POLL_MS = 100
const GLIDE_MS = 750
const PRESS_MS = 180
/** Fast-forward timings (Next pressed while a script is running). */
const FAST_GLIDE_MS = 120
const FAST_WAIT_CAP_MS = 250
const FAST_NAVIGATE_WAIT_MS = 60
const FAST_SCROLL_WAIT_MS = 60
const FAST_PRESS_MS = 15
const FAST_POST_PRESS_MS = 15
/** Backstop for a forwarded script: if it has not finished this long after Next, cancel and advance. */
export const FORWARD_CAP_MS = 3000

/** Media-query hook: true while the user prefers reduced motion. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => undefined
      }
      const query = window.matchMedia('(prefers-reduced-motion: reduce)')
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () =>
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false,
    () => false
  )
}

function findEl(anchor: string, nth = 0): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${anchor}"]`)
  return all[nth] ?? null
}

/** The clickable control for a script target: itself, or the first real control inside it. */
function clickableOf(el: HTMLElement): HTMLElement {
  if (
    el instanceof HTMLButtonElement ||
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLAnchorElement
  ) {
    return el
  }
  const control = el.querySelector<HTMLElement>('button, a[href], [role="button"]')
  if (control !== null) return control
  const inner = el.querySelector<HTMLElement>('input, select, textarea')
  return inner ?? el
}

function inputOf(el: HTMLElement): HTMLInputElement | HTMLTextAreaElement | null {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el
  return el.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
}

function setNativeValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter !== undefined) setter.call(input, value)
  else input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

export interface TourDirectorCoreOptions {
  readonly getReducedMotion: () => boolean
  readonly navigate: (route: string) => void
  readonly onHighlight: (anchor: string | null) => void
  readonly onCursor: (cursor: TourCursorState) => void
}

export interface TourDirectorCore {
  runStep: (step: TourStep, silent?: boolean) => Promise<boolean>
  accelerate: () => void
  cancel: () => void
  hideCursor: () => void
  isRunning: () => boolean
}

function timerSet(fn: () => void, ms: number): number {
  return globalThis.setTimeout(fn, ms) as unknown as number
}

function timerClear(id: number): void {
  globalThis.clearTimeout(id as unknown as ReturnType<typeof setTimeout>)
}

/**
 * The director without React: one script runner that can be cancelled or accelerated mid-flight.
 * Every sleep is a single pending waker, so `accelerate()` and `cancel()` resolve a pending glide
 * or wait at once instead of leaving the script stuck until its timer ends.
 */
export function createTourDirectorCore(options: TourDirectorCoreOptions): TourDirectorCore {
  let sequence = 0
  let cursor: TourCursorState = HIDDEN_CURSOR
  let active: { token: number; mode: TourDirectorMode; wake: (() => void) | null } | null = null

  const setCursor = (next: TourCursorState): void => {
    cursor = next
    options.onCursor(next)
  }

  const wakeActive = (): void => {
    const run = active
    if (run === null || run.wake === null) return
    const wake = run.wake
    run.wake = null
    wake()
  }

  const cancel = (): void => {
    sequence += 1
    wakeActive()
    active = null
    setCursor(HIDDEN_CURSOR)
    options.onHighlight(null)
  }

  const hideCursor = (): void => {
    setCursor(HIDDEN_CURSOR)
    options.onHighlight(null)
  }

  const accelerate = (): void => {
    const run = active
    if (run === null) return
    // Silent restore is already faster than fast; only a watching run needs speeding up.
    if (run.mode === 'play') run.mode = 'fast'
    wakeActive()
  }

  const runStep = async (step: TourStep, silent = false): Promise<boolean> => {
    const previous = active
    if (previous !== null) {
      sequence += 1
      previous.mode = 'silent'
      const wake = previous.wake
      previous.wake = null
      wake?.()
      active = null
    }
    const token = ++sequence
    const run: { token: number; mode: TourDirectorMode; wake: (() => void) | null } = {
      token,
      mode: silent ? 'silent' : 'play',
      wake: null
    }
    active = run
    const alive = (): boolean => active === run && sequence === token
    const mode = (): TourDirectorMode => run.mode

    /** A sleep that accelerate()/cancel() can cut short (resolves early). */
    const wait = (ms: number): Promise<void> =>
      new Promise<void>((resolve) => {
        if (!alive() || ms <= 0) {
          resolve()
          return
        }
        let done = false
        let timer = 0
        const finish = (): void => {
          if (done) return
          done = true
          timerClear(timer)
          if (run.wake === finish) run.wake = null
          resolve()
        }
        run.wake = finish
        timer = timerSet(finish, ms)
      })

    const glideMs = (): number => {
      if (mode() === 'silent') return 0
      if (mode() === 'fast') return FAST_GLIDE_MS
      return options.getReducedMotion() ? 60 : GLIDE_MS
    }

    const cap = (ms: number): number => {
      if (mode() === 'silent') return Math.min(ms, 80)
      if (mode() === 'fast') return Math.min(ms, FAST_WAIT_CAP_MS)
      return ms
    }

    const waitAnchor = async (anchor: string, nth = 0): Promise<HTMLElement | null> => {
      const deadline = Date.now() + ANCHOR_WAIT_MS
      for (;;) {
        const el = findEl(anchor, nth)
        if (el !== null) {
          const rect = el.getBoundingClientRect()
          if (rect.width > 0 || rect.height > 0) return el
        }
        if (!alive() || Date.now() >= deadline) return null
        await wait(mode() === 'fast' ? 50 : ANCHOR_POLL_MS)
      }
    }

    const centreOf = (el: HTMLElement): { x: number; y: number } => {
      const rect = el.getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    }

    const ensureVisible = async (el: HTMLElement): Promise<HTMLElement> => {
      const rect = el.getBoundingClientRect()
      const vw = window.innerWidth
      const vh = window.innerHeight
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) {
        el.scrollIntoView({ block: 'center', inline: 'center' })
        await wait(mode() === 'fast' ? FAST_SCROLL_WAIT_MS : cap(300))
      }
      return el
    }

    const glideTo = async (anchor: string, nth = 0): Promise<HTMLElement | null> => {
      const found = await waitAnchor(anchor, nth)
      if (!alive()) return null
      if (found === null) {
        console.warn(`[tour] anchor "${anchor}" did not mount within ${ANCHOR_WAIT_MS}ms — action skipped`)
        return null
      }
      const el = await ensureVisible(found)
      if (!alive()) return null
      options.onHighlight(anchor)
      if (mode() !== 'silent') {
        const { x, y } = centreOf(el)
        setCursor({ x, y, visible: true, pressing: false })
        await wait(glideMs())
      }
      return el
    }

    const pressOn = async (target: HTMLElement): Promise<void> => {
      if (mode() === 'silent') {
        target.focus?.()
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        return
      }
      const { x, y } = centreOf(target)
      setCursor({ ...cursor, x, y, visible: true, pressing: true })
      target.focus?.()
      if (mode() === 'fast') {
        await wait(FAST_PRESS_MS)
        if (!alive()) return
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        setCursor({ ...cursor, pressing: false })
        await wait(FAST_POST_PRESS_MS)
        return
      }
      await wait(options.getReducedMotion() ? 40 : PRESS_MS)
      if (!alive()) return
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      setCursor({ ...cursor, pressing: false })
      await wait(cap(450))
    }

    for (const action of step.script ?? []) {
      if (!alive()) return false
      switch (action.type) {
        case 'navigate': {
          options.navigate(action.route)
          await wait(mode() === 'fast' ? FAST_NAVIGATE_WAIT_MS : cap(450))
          break
        }
        case 'wait': {
          await wait(cap(action.ms))
          break
        }
        case 'highlight': {
          await glideTo(action.anchor)
          break
        }
        case 'moveTo': {
          await glideTo(action.anchor)
          break
        }
        case 'click': {
          const el = await glideTo(action.anchor, action.nth ?? 0)
          if (el === null || !alive()) break
          const target = clickableOf(el)
          if (mode() === 'play') {
            const { x, y } = centreOf(target)
            setCursor({ x, y, visible: true, pressing: false })
            await wait(glideMs())
            if (!alive()) break
          }
          await pressOn(target)
          break
        }
        case 'type': {
          const el = await glideTo(action.anchor)
          if (el === null || !alive()) break
          const input = inputOf(el)
          if (input === null) {
            console.warn(`[tour] type target "${action.anchor}" has no input — action skipped`)
            break
          }
          input.focus()
          const chars = [...action.text]
          if (mode() !== 'play' || options.getReducedMotion()) {
            setNativeValue(input, action.text)
          } else {
            let value = ''
            for (const ch of chars) {
              if (!alive()) return false
              if (mode() !== 'play') {
                // Fast-forwarded mid-word: finish the field in one go.
                setNativeValue(input, action.text)
                break
              }
              value += ch
              setNativeValue(input, value)
              await wait(45)
            }
          }
          break
        }
      }
    }
    const finished = sequence === token
    if (active === run) active = null
    return finished
  }

  return { runStep, accelerate, cancel, hideCursor, isRunning: () => active !== null }
}

export interface TourDirectorOptions {
  readonly reducedMotion: boolean
  readonly navigate: (route: string) => void
  readonly onHighlight: (anchor: string | null) => void
}

export function useTourDirector(options: TourDirectorOptions) {
  const { reducedMotion, navigate, onHighlight } = options
  const [cursor, setCursor] = useState<TourCursorState>(HIDDEN_CURSOR)
  const latest = useRef({ reducedMotion, navigate, onHighlight })
  useEffect(() => {
    latest.current = { reducedMotion, navigate, onHighlight }
  })
  // The core is created in the mount effect (the hook's effects run before the host's), reads
  // the latest props from `latest`, and is cancelled on unmount so no script outlives the host.
  const coreRef = useRef<TourDirectorCore | null>(null)
  useEffect(() => {
    const core = createTourDirectorCore({
      getReducedMotion: () => latest.current.reducedMotion,
      navigate: (route) => latest.current.navigate(route),
      onHighlight: (anchor) => latest.current.onHighlight(anchor),
      onCursor: setCursor
    })
    coreRef.current = core
    return () => {
      core.cancel()
      if (coreRef.current === core) coreRef.current = null
    }
  }, [])
  const runStep = useCallback(async (step: TourStep, silent = false): Promise<boolean> => {
    const core = coreRef.current
    if (core === null) return false
    return core.runStep(step, silent)
  }, [])
  const cancel = useCallback((): void => {
    coreRef.current?.cancel()
  }, [])
  const hideCursor = useCallback((): void => {
    coreRef.current?.hideCursor()
  }, [])
  const accelerate = useCallback((): void => {
    coreRef.current?.accelerate()
  }, [])
  return { cursor, runStep, cancel, hideCursor, accelerate }
}

/** A host's in-flight per-step run, registered so Next can wait for the script instead of cancelling it. */
export interface TourStepRun {
  readonly stepIndex: number
  readonly promise: Promise<boolean>
}

export interface TourForwardOptions {
  /** Speed up the run in flight. */
  accelerate: () => void
  /** Cancel a run that overran the hard cap. */
  cancel: () => void
  /** Advance the tour one step (the store's next()). */
  advance: () => void
  /** The host's in-flight step run, or null when the current step is idle/finished. */
  getRun: () => TourStepRun | null
  getStepIndex: () => number
  /** True for the welcome/closing cards: Next advances immediately, no script to finish. */
  isCard: () => boolean
  onForwardingChange?: (forwarding: boolean) => void
  capMs?: number
}

export interface TourForwardController {
  /** Next: fast-forward a running script then advance; advance immediately when nothing is running. */
  next: () => void
  /** True while a forwarded script is finishing; repeated Next/Back are ignored. */
  isForwarding: () => boolean
  /** Step changed or the host unmounted: drop any pending advance and its cap timer. */
  clear: () => void
}

/**
 * Next-while-running coordinator shared by both tour hosts. A running script is NOT cancelled by
 * Next: the current run is accelerated, and the tour advances only when that run actually finishes
 * (so its demo state/actions are complete for the next step). A hard cap cancels a script that
 * cannot finish (a missing anchor) and advances anyway, so the user is never trapped.
 */
export function createForwardController(options: TourForwardOptions): TourForwardController {
  let forwarding = false
  let timer: number | null = null
  let generation = 0

  const clearTimer = (): void => {
    if (timer !== null) {
      timerClear(timer)
      timer = null
    }
  }

  const setForwarding = (on: boolean): void => {
    if (forwarding === on) return
    forwarding = on
    options.onForwardingChange?.(on)
  }

  const clear = (): void => {
    generation += 1
    clearTimer()
    setForwarding(false)
  }

  const next = (): void => {
    if (forwarding) return
    if (options.isCard()) {
      options.advance()
      return
    }
    const run = options.getRun()
    const stepIndex = options.getStepIndex()
    if (run === null || run.stepIndex !== stepIndex) {
      options.advance()
      return
    }
    const id = ++generation
    let settled = false
    setForwarding(true)
    const finish = (): void => {
      if (settled || id !== generation) return
      settled = true
      clearTimer()
      setForwarding(false)
      if (options.getStepIndex() === stepIndex) options.advance()
    }
    options.accelerate()
    timer = timerSet(() => {
      if (settled || id !== generation) return
      // Still stuck (e.g. a missing anchor): cancel the script and move on regardless.
      options.cancel()
      finish()
    }, options.capMs ?? FORWARD_CAP_MS)
    void run.promise.then(
      () => finish(),
      () => finish()
    )
  }

  return { next, isForwarding: () => forwarding, clear }
}
