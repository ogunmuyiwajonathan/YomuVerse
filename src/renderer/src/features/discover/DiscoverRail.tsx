import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { edgeState, isDragStart, railMask, snapIndex, snapLeft, stepFor, stepTarget } from './rail'

/**
 * One horizontal rail, shared by every strip in Discover (carousel, rows, genre chips).
 *
 * Scrolling is the browser's normal horizontal scroll, so a two-finger touchpad swipe works
 * untouched. On top of that the rail adds mouse drag (a drag that passes 5 px never becomes a
 * card click), hover arrows that disappear at the ends, a soft mask over the page gutter at an
 * edge that still has cards past it (owner kept the fade, 2026-11-15), a focused keyboard step
 * and a hidden scrollbar. A plain vertical wheel is never captured — the page keeps scrolling.
 */
export function DiscoverRail({
  label,
  snap = false,
  gap = 'gap-3',
  className = '',
  children
}: {
  /** Accessible name, also used in the arrow labels. */
  label: string
  /** Card strips snap card by card; chip strips scroll freely. */
  snap?: boolean
  /** Spacing between children; the default suits poster rows. */
  gap?: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ x: number; left: number; active: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [edges, setEdges] = useState({ start: true, end: true })

  const sync = useCallback(() => {
    const element = ref.current
    if (!element) return
    const next = edgeState(element.scrollLeft, element.clientWidth, element.scrollWidth)
    setEdges((previous) =>
      previous.start === next.start && previous.end === next.end ? previous : next
    )
  }, [])

  /** A ref callback, not an effect: the first measure happens as the node is attached. */
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      ref.current = element
      if (!element) return
      sync()
      if (typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(sync)
      observer.observe(element)
    },
    [sync]
  )

  const reduced = () =>
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const scrollByViewport = (direction: -1 | 1) => {
    const element = ref.current
    if (!element) return
    element.scrollTo({
      left: stepTarget(element.scrollLeft, element.clientWidth, element.scrollWidth, direction),
      behavior: reduced() ? 'auto' : 'smooth'
    })
  }

  const scrollByCard = (direction: -1 | 1) => {
    const element = ref.current
    const first = element?.firstElementChild as HTMLElement | null
    if (!element || !first) return
    const gap = Number.parseFloat(getComputedStyle(element).columnGap || '0') || 0
    const stride = first.offsetWidth + gap
    const next = snapIndex(element.scrollLeft, stride, element.children.length) + direction
    element.scrollTo({
      left: snapLeft(next, stride, element.clientWidth, element.scrollWidth),
      behavior: reduced() ? 'auto' : 'smooth'
    })
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const element = ref.current
    if (!element) return
    drag.current = { x: event.clientX, left: element.scrollLeft, active: false }
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current
    const element = ref.current
    if (!state || !element) return
    const dx = event.clientX - state.x
    if (!state.active && isDragStart(0, dx)) {
      state.active = true
      element.setPointerCapture?.(event.pointerId)
    }
    if (state.active) element.scrollLeft = state.left - dx
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current
    drag.current = null
    if (!state?.active) return
    // The release must not open the card the drag started on.
    suppressClick.current = true
    window.setTimeout(() => {
      suppressClick.current = false
    }, 0)
    ref.current?.releasePointerCapture?.(event.pointerId)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = stepFor(event.key)
    if (step === 0) return
    event.preventDefault()
    if (snap) scrollByCard(step)
    else scrollByViewport(step)
  }

  const arrowClass =
    'absolute top-1/2 z-10 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-pill border border-white/10 bg-surface/70 text-text shadow-lg backdrop-blur transition-opacity hover:border-accent group-hover/rail:opacity-100 focus-visible:opacity-100 motion-reduce:transition-none'

  // The row's soft edge is the row's own mask (see `railMask`), so it follows whatever width the
  // layout gives the strip — expanded rail, collapsed rail, shell zoom.
  const mask = railMask(edges.start, edges.end)

  return (
    <div className="group/rail relative min-w-0">
      <div
        ref={attach}
        role="group"
        aria-label={label}
        tabIndex={0}
        onScroll={sync}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={(event) => {
          if (!suppressClick.current) return
          event.preventDefault()
          event.stopPropagation()
        }}
        style={mask === undefined ? undefined : { maskImage: mask, WebkitMaskImage: mask }}
        className={`flex cursor-grab overflow-x-auto scroll-smooth pb-1 select-none active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${gap} ${
          snap ? 'snap-x snap-mandatory' : ''
        } focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
      >
        {children}
      </div>

      {!edges.start ? (
        <button
          type="button"
          aria-label={`Scroll ${label} left`}
          onClick={() => scrollByViewport(-1)}
          className={`${arrowClass} left-1 opacity-0`}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
      ) : null}
      {!edges.end ? (
        <button
          type="button"
          aria-label={`Scroll ${label} right`}
          onClick={() => scrollByViewport(1)}
          className={`${arrowClass} right-1 opacity-0`}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}
