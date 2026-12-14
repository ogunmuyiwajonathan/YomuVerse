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
 * `silent` mode is the fast-forward used on resume: same actions, no glide, minimal waits, so
 * demo state can be rebuilt to the resumed step without playing the whole tour again.
 */

import { useCallback, useRef, useState, useSyncExternalStore } from 'react'

import type { TourStep } from './steps'

export interface TourCursorState {
  readonly x: number
  readonly y: number
  readonly visible: boolean
  readonly pressing: boolean
}

const HIDDEN_CURSOR: TourCursorState = { x: -100, y: -100, visible: false, pressing: false }
const ANCHOR_WAIT_MS = 2000
const ANCHOR_POLL_MS = 100
const GLIDE_MS = 750
const PRESS_MS = 180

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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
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

export interface TourDirectorOptions {
  readonly reducedMotion: boolean
  readonly navigate: (route: string) => void
  readonly onHighlight: (anchor: string | null) => void
}

export function useTourDirector(options: TourDirectorOptions) {
  const { reducedMotion, navigate, onHighlight } = options
  const [cursor, setCursor] = useState<TourCursorState>(HIDDEN_CURSOR)
  const runRef = useRef(0)

  const cancel = useCallback((): void => {
    runRef.current += 1
    setCursor(HIDDEN_CURSOR)
    onHighlight(null)
  }, [onHighlight])

  const hideCursor = useCallback((): void => {
    setCursor(HIDDEN_CURSOR)
    onHighlight(null)
  }, [onHighlight])

  const runStep = useCallback(
    async (step: TourStep, silent: boolean): Promise<boolean> => {
      const token = ++runRef.current
      const alive = (): boolean => runRef.current === token
      const glideMs = silent || reducedMotion ? 60 : GLIDE_MS
      const cap = (ms: number): number => (silent ? Math.min(ms, 80) : ms)

      const waitAnchor = async (anchor: string, nth = 0): Promise<HTMLElement | null> => {
        const deadline = Date.now() + ANCHOR_WAIT_MS
        for (;;) {
          const el = findEl(anchor, nth)
          if (el !== null) {
            const rect = el.getBoundingClientRect()
            if (rect.width > 0 || rect.height > 0) return el
          }
          if (!alive() || Date.now() >= deadline) return null
          await sleep(ANCHOR_POLL_MS)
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
          await sleep(cap(300))
        }
        return el
      }

      const glideTo = async (anchor: string, nth = 0): Promise<HTMLElement | null> => {
        const found = await waitAnchor(anchor, nth)
        if (found === null) {
          console.warn(`[tour] anchor "${anchor}" did not mount within ${ANCHOR_WAIT_MS}ms — action skipped`)
          return null
        }
        const el = await ensureVisible(found)
        if (!alive()) return null
        onHighlight(anchor)
        if (!silent) {
          const { x, y } = centreOf(el)
          setCursor({ x, y, visible: true, pressing: false })
          await sleep(glideMs)
        }
        return el
      }

      const pressOn = async (target: HTMLElement): Promise<void> => {
        if (silent) {
          target.focus?.()
          target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
          return
        }
        const { x, y } = centreOf(target)
        setCursor((c) => ({ ...c, x, y, visible: true, pressing: true }))
        target.focus?.()
        await sleep(reducedMotion ? 40 : PRESS_MS)
        if (!alive()) return
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
        setCursor((c) => ({ ...c, pressing: false }))
        await sleep(cap(450))
      }

      for (const action of step.script ?? []) {
        if (!alive()) return false
        switch (action.type) {
          case 'navigate': {
            navigate(action.route)
            await sleep(cap(450))
            break
          }
          case 'wait': {
            await sleep(cap(action.ms))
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
            if (!silent) {
              const { x, y } = centreOf(target)
              setCursor({ x, y, visible: true, pressing: false })
              await sleep(glideMs)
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
            if (silent || reducedMotion) {
              setNativeValue(input, action.text)
            } else {
              let value = ''
              for (const ch of action.text) {
                if (!alive()) return false
                value += ch
                setNativeValue(input, value)
                await sleep(45)
              }
            }
            break
          }
        }
      }
      return alive()
    },
    [navigate, onHighlight, reducedMotion]
  )

  return { cursor, runStep, cancel, hideCursor }
}
