import {
  useCallback,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent
} from 'react'

import {
  RAIL_FEEL,
  clampScroll,
  flingDistance,
  glideDuration,
  glideOffset,
  isDragStart,
  isPlainVerticalWheel,
  keyTarget,
  railKeyAction,
  railStride,
  settleLeft,
  snapTarget,
  stepTarget,
  velocityFromSamples
} from './rail'

/** The nearest ancestor that actually scrolls vertically (the page, from inside a row). */
function verticalScroller(from: HTMLElement): HTMLElement | null {
  let node = from.parentElement
  while (node !== null && node !== document.body) {
    const overflow = getComputedStyle(node).overflowY
    if ((overflow === 'auto' || overflow === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node
    }
    node = node.parentElement
  }
  return (document.scrollingElement as HTMLElement | null) ?? null
}

/** The reader asked the system for less motion: no glide, no eased settle. */
function reducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export interface RailDragOptions {
  /** Card strips snap card by card after a release; free strips only glide. */
  snap?: boolean
  /** Called when the strip scrolls or is re-measured, so the caller can update its edges. */
  onScroll?: (element: HTMLDivElement) => void
}

/**
 * The pointer half of a horizontal rail: mouse drag, a frame-rate-independent glide, an optional
 * eased snap onto the nearest card, a keyboard step and a plain-vertical-wheel hand-off to the
 * page. One `RAIL_FEEL` for every row, so Discover's carousel and the Library's Continue row feel
 * the same (owner, 2026-11-15).
 *
 * Scrolling itself stays the browser's normal horizontal scroll, so a touchpad swipe works
 * untouched. `snap` only adds the settle after a release — the CSS snap classes belong to the
 * caller, because a chip strip and a card strip look different.
 */
export function useRailDrag({ snap = false, onScroll }: RailDragOptions = {}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{
    pointerId: number
    startX: number
    startLeft: number
    samples: { t: number; x: number }[]
    active: boolean
  } | null>(null)
  const suppressClick = useRef(false)
  const glide = useRef<number | null>(null)
  const observer = useRef<ResizeObserver | null>(null)
  const wheel = useRef<((event: WheelEvent) => void) | null>(null)
  const [dragging, setDragging] = useState(false)

  const handleScroll = useCallback(() => {
    const element = ref.current
    if (element) onScroll?.(element)
  }, [onScroll])

  /** Re-measure without a scroll event (the child count changed). */
  const remeasure = useCallback(() => {
    const element = ref.current
    if (element) onScroll?.(element)
  }, [onScroll])

  /** Stop any glide and give the strip its native snapping back. */
  const cancelGlide = useCallback(() => {
    if (glide.current !== null) {
      cancelAnimationFrame(glide.current)
      glide.current = null
    }
    const element = ref.current
    if (element) {
      element.style.scrollSnapType = ''
      element.style.scrollBehavior = ''
    }
  }, [])

  /** Ease onto the nearest card edge, then hand control back to CSS scroll-snap. */
  const settle = useCallback((element: HTMLElement, from: number, step: number) => {
    const target = snapTarget(from, step, element.clientWidth, element.scrollWidth)
    const duration = reducedMotion() ? 0 : RAIL_FEEL.snapMs
    if (duration === 0) {
      element.scrollLeft = target
      element.style.scrollSnapType = ''
      element.style.scrollBehavior = ''
      glide.current = null
      setDragging(false)
      return
    }
    const started = performance.now()
    const tick = (now: number) => {
      element.scrollLeft = settleLeft(from, target, now - started, duration)
      if (now - started >= duration) {
        element.scrollLeft = target
        element.style.scrollSnapType = ''
        element.style.scrollBehavior = ''
        glide.current = null
        setDragging(false)
        return
      }
      glide.current = requestAnimationFrame(tick)
    }
    glide.current = requestAnimationFrame(tick)
  }, [])

  /**
   * The release: one closed-form curve, sampled every frame. `glideOffset` is the integral of the
   * same `friction ^ (dt / 16.67)` decay, so a 60 Hz and a 144 Hz machine travel the same distance
   * and stop at the same moment. The fling is capped at `RAIL_FEEL.maxFlingCards` cards and every
   * end is a hard stop (no bounce).
   */
  const glideFrom = useCallback(
    (element: HTMLElement, pointerVelocity: number) => {
      const step = snap ? railStride(element) : 0
      const velocity = -pointerVelocity // the content moves against the pointer
      if (reducedMotion() || Math.abs(velocity) < RAIL_FEEL.minVelocity) {
        if (step > 0) settle(element, element.scrollLeft, step)
        else setDragging(false)
        return
      }

      element.style.scrollSnapType = 'none'
      element.style.scrollBehavior = 'auto'

      const origin = element.scrollLeft
      const cap = flingDistance(velocity, step, RAIL_FEEL.maxFlingCards)
      const limit = glideDuration(velocity)
      const started = performance.now()

      const finish = () => {
        if (step > 0) settle(element, element.scrollLeft, step)
        else {
          element.style.scrollSnapType = ''
          element.style.scrollBehavior = ''
          glide.current = null
          setDragging(false)
        }
      }

      const tick = (now: number) => {
        const elapsed = Math.min(limit, Math.max(0, now - started))
        const planned = glideOffset(velocity, elapsed)
        const travelled = Math.abs(planned) >= Math.abs(cap) && cap !== 0 ? cap : planned
        const next = clampScroll(origin + travelled, element.clientWidth, element.scrollWidth)
        element.scrollLeft = next
        const atEnd = next !== origin + travelled
        if (elapsed >= limit || atEnd) return finish()
        glide.current = requestAnimationFrame(tick)
      }
      glide.current = requestAnimationFrame(tick)
    },
    [settle, snap]
  )

  /**
   * A ref callback, not an effect: the first measure happens as the node is attached, and the
   * wheel listener is native (non-passive) so a plain vertical wheel can be handed to the page.
   */
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      const previous = ref.current
      if (previous !== null && previous !== element) {
        if (wheel.current !== null) previous.removeEventListener('wheel', wheel.current)
        observer.current?.disconnect()
        wheel.current = null
        observer.current = null
      }
      ref.current = element
      if (!element) return
      onScroll?.(element)
      const onWheel = (event: WheelEvent) => {
        if (!isPlainVerticalWheel(event.deltaX, event.deltaY, event.shiftKey)) {
          cancelGlide()
          return
        }
        const scroller = verticalScroller(element)
        if (scroller === null) return
        // Chromium would otherwise turn this into horizontal scrolling on the strip.
        event.preventDefault()
        cancelGlide()
        scroller.scrollTop += event.deltaY
      }
      element.addEventListener('wheel', onWheel, { passive: false })
      wheel.current = onWheel
      if (typeof ResizeObserver === 'undefined') return
      observer.current = new ResizeObserver(() => onScroll?.(element))
      observer.current.observe(element)
    },
    [cancelGlide, onScroll]
  )

  const scrollByViewport = useCallback(
    (direction: -1 | 1) => {
      const element = ref.current
      if (!element) return
      cancelGlide()
      element.scrollTo({
        left: stepTarget(element.scrollLeft, element.clientWidth, element.scrollWidth, direction),
        behavior: reducedMotion() ? 'auto' : 'smooth'
      })
    },
    [cancelGlide]
  )

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const element = ref.current
    if (!element) return
    cancelGlide()
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startLeft: element.scrollLeft,
      samples: [{ t: performance.now(), x: event.clientX }],
      active: false
    }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current
    const element = ref.current
    if (!state || !element) return
    state.samples.push({ t: performance.now(), x: event.clientX })
    if (state.samples.length > 24) state.samples.shift()
    const dx = event.clientX - state.startX
    if (!state.active) {
      if (!isDragStart(state.startX, event.clientX)) return
      state.active = true
      setDragging(true)
      // Snap and smooth scrolling would fight the pointer, 1:1.
      element.style.scrollSnapType = 'none'
      element.style.scrollBehavior = 'auto'
      element.setPointerCapture?.(event.pointerId)
    }
    element.scrollLeft = state.startLeft - dx
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current
    const element = ref.current
    drag.current = null
    if (!state?.active || !element) return
    // The release must not open the card the drag started on; a 4 px wobble still clicks.
    suppressClick.current = true
    window.setTimeout(() => {
      suppressClick.current = false
    }, 0)
    element.releasePointerCapture?.(event.pointerId)
    const velocity = velocityFromSamples(state.samples, performance.now(), RAIL_FEEL.velocityWindowMs)
    glideFrom(element, velocity)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const action = railKeyAction(event.key)
    if (action === null) return
    const element = ref.current
    if (!element) return
    event.preventDefault()
    cancelGlide()
    element.scrollTo({
      left: keyTarget(
        action,
        element.scrollLeft,
        element.clientWidth,
        element.scrollWidth,
        snap ? railStride(element) : 0
      ),
      behavior: reducedMotion() ? 'auto' : 'smooth'
    })
  }

  return {
    dragging,
    attach,
    remeasure,
    cancelGlide,
    scrollByViewport,
    onScroll: handleScroll,
    onKeyDown,
    onPointerDown,
    onPointerMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onDragStart: (event: DragEvent<HTMLDivElement>) => event.preventDefault(),
    onClickCapture: (event: MouseEvent<HTMLDivElement>) => {
      if (!suppressClick.current) return
      event.preventDefault()
      event.stopPropagation()
    }
  }
}
