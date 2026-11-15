import {
  Children,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type CSSProperties,
  type PointerEvent,
  type ReactNode
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import {
  RAIL_FEEL,
  clampScroll,
  glideDuration,
  glideOffset,
  edgeState,
  flingDistance,
  isDragStart,
  isPlainVerticalWheel,
  keyTarget,
  railFeelVersion,
  railKeyAction,
  railMask,
  railWindow,
  RAIL_WINDOW_THRESHOLD,
  settleLeft,
  snapTarget,
  stepTarget,
  subscribeRailFeel,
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

/** Card width plus the gap: one snap step. `0` when the children vary (chips or a spacer). */
function strideOf(element: HTMLElement): number {
  const first = element.querySelector<HTMLElement>(':scope > :not([data-rail-spacer])')
  if (!first) return 0
  const gapPx = Number.parseFloat(getComputedStyle(element).columnGap || '0') || 0
  return first.getBoundingClientRect().width + gapPx
}

/**
 * One horizontal rail, shared by every strip in Discover (carousel, rows, genre chips, origin
 * chips) and by the See-all page's rail of genres.
 *
 * Scrolling is the browser's normal horizontal scroll, so a two-finger touchpad swipe works
 * untouched. On top of that the rail adds mouse drag with a frame-rate-independent glide (owner,
 * 2026-11-15: one `RAIL_FEEL` for every row), an eased snap onto the nearest card, hover arrows
 * that disappear at the ends, a soft mask over the page gutter at an edge that still has cards
 * past it, a focused keyboard step and a hidden scrollbar. A plain vertical wheel is forwarded to
 * the page: the row never eats it.
 */
export function DiscoverRail({
  label,
  noun = 'titles',
  snap = false,
  gap = 'gap-3',
  className = '',
  children
}: {
  /** Accessible name; the count is appended for screen readers. */
  label: string
  /** What one child is called in that name ("titles", "genres", "origins"). */
  noun?: string
  /** Card strips snap card by card; chip strips scroll freely. */
  snap?: boolean
  /** Spacing between children; the default suits poster rows. */
  gap?: string
  className?: string
  children: ReactNode
}) {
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
  const [edges, setEdges] = useState({ start: true, end: true })
  const [dragging, setDragging] = useState(false)
  /**
   * Which children are mounted. Every row on Discover is well under the threshold, so this stays
   * `null` and all children render; a strip of hundreds only mounts the run near the viewport.
   */
  const [win, setWin] = useState<{
    start: number
    end: number
    windowed: boolean
    stride: number
    itemWidth: number
  } | null>(null)

  const items = Children.toArray(children)
  const count = items.length
  // `sync` is a stable ref callback, so it reads the current child count from here; the effect
  // below refreshes it after every render that changes the count (never during render).
  const countRef = useRef(count)

  // The dev panel can tune RAIL_FEEL live; this re-renders the strip so the hover values follow.
  useSyncExternalStore(subscribeRailFeel, railFeelVersion, railFeelVersion)

  const sync = useCallback(() => {
    const element = ref.current
    if (!element) return
    const next = edgeState(element.scrollLeft, element.clientWidth, element.scrollWidth)
    setEdges((previous) =>
      previous.start === next.start && previous.end === next.end ? previous : next
    )
    const total = countRef.current
    if (total <= RAIL_WINDOW_THRESHOLD) {
      setWin((previous) => (previous === null ? previous : null))
      return
    }
    const stride = strideOf(element)
    const itemWidth = stride - (Number.parseFloat(getComputedStyle(element).columnGap || '0') || 0)
    const range = railWindow(element.scrollLeft, stride, element.clientWidth, total)
    setWin((previous) =>
      previous !== null &&
      previous.start === range.start &&
      previous.end === range.end &&
      previous.windowed === range.windowed &&
      previous.stride === stride
        ? previous
        : { ...range, stride, itemWidth }
    )
  }, [])

  // The child count can change after a load; keep the ref the ref-callback reads in step, then
  // measure once more so a rail that just grew past the threshold windows itself.
  useEffect(() => {
    countRef.current = count
    sync()
  }, [count, sync])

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
  const settle = useCallback(
    (element: HTMLElement, from: number, step: number) => {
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
    },
    []
  )

  /**
   * The release: one closed-form curve, sampled every frame. `glideOffset` is the integral of the
   * same `friction ^ (dt / 16.67)` decay, so a 60 Hz and a 144 Hz machine travel the same distance
   * and stop at the same moment. The fling is capped at `RAIL_FEEL.maxFlingCards` cards and every
   * end is a hard stop (no bounce).
   */
  const glideFrom = useCallback(
    (element: HTMLElement, pointerVelocity: number) => {
      const step = snap ? strideOf(element) : 0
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
      ref.current = element
      if (!element) return
      sync()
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
      if (typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(sync)
      observer.observe(element)
    },
    [cancelGlide, sync]
  )

  const scrollByViewport = (direction: -1 | 1) => {
    const element = ref.current
    if (!element) return
    cancelGlide()
    element.scrollTo({
      left: stepTarget(element.scrollLeft, element.clientWidth, element.scrollWidth, direction),
      behavior: reducedMotion() ? 'auto' : 'smooth'
    })
  }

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
        snap ? strideOf(element) : 0
      ),
      behavior: reducedMotion() ? 'auto' : 'smooth'
    })
  }

  // Hidden arrows must not sit over the cards as invisible click targets: they take no pointer
  // until the rail is hovered or something inside it has focus, and they never steal the first
  // Tab stop (the strip itself is the focusable control).
  const arrowClass =
    'absolute top-1/2 z-10 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-pill border border-white/10 bg-surface/70 text-text opacity-0 shadow-lg backdrop-blur transition-opacity pointer-events-none hover:border-accent group-hover/rail:pointer-events-auto group-hover/rail:opacity-100 group-focus-within/rail:pointer-events-auto group-focus-within/rail:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none'

  // The row's soft edge is the row's own mask (see `railMask`), so it follows whatever width the
  // layout gives the strip — expanded rail, collapsed rail, shell zoom.
  const mask = railMask(edges.start, edges.end)
  // Past the threshold only the run near the viewport is mounted; the spacers stand in for the
  // rest at exactly the width they would have taken, so the strip scrolls as if nothing were
  // missing (`railWindow`).
  const gapPx = win === null ? 0 : win.stride - win.itemWidth
  const mounted = win !== null && win.windowed ? items.slice(win.start, win.end) : items

  return (
    <div
      className="group/rail relative min-w-0"
      style={
        {
          '--rail-hover-scale': String(RAIL_FEEL.hoverScale),
          '--rail-hover-ms': `${RAIL_FEEL.hoverMs}ms`
        } as CSSProperties
      }
      data-dragging={dragging ? 'true' : 'false'}
      data-testid="rail"
    >
      <div
        ref={attach}
        role="group"
        aria-label={count > 0 ? `${label}, ${count} ${noun}` : label}
        tabIndex={0}
        onScroll={sync}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDragStart={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          if (!suppressClick.current) return
          event.preventDefault()
          event.stopPropagation()
        }}
        style={mask === undefined ? undefined : { maskImage: mask, WebkitMaskImage: mask }}
        className={`flex cursor-grab overflow-x-auto scroll-smooth py-2 select-none active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          dragging ? '[&_*]:pointer-events-none' : ''
        } ${gap} ${snap ? 'snap-x snap-mandatory' : ''} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
      >
        {win !== null && win.start > 0 ? (
          <div
            data-rail-spacer="true"
            aria-hidden="true"
            className="shrink-0"
            style={{ width: win.start * win.stride - gapPx }}
          />
        ) : null}
        {mounted}
        {win !== null && win.end < count ? (
          <div
            data-rail-spacer="true"
            aria-hidden="true"
            className="shrink-0"
            style={{ width: (count - win.end) * win.stride - gapPx }}
          />
        ) : null}
      </div>

      {!edges.start ? (
        <button
          type="button"
          aria-label="Scroll left"
          title={`Scroll ${label} left`}
          onClick={() => scrollByViewport(-1)}
          className={`${arrowClass} left-1 opacity-0`}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
      ) : null}
      {!edges.end ? (
        <button
          type="button"
          aria-label="Scroll right"
          title={`Scroll ${label} right`}
          onClick={() => scrollByViewport(1)}
          className={`${arrowClass} right-1 opacity-0`}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}
