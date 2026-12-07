import {
  Children,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode
} from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import {
  RAIL_FEEL,
  RAIL_WINDOW_THRESHOLD,
  edgeState,
  railFeelVersion,
  railMask,
  railStride,
  railWindow,
  subscribeRailFeel
} from '@/lib/rail'
import { useRailDrag } from '@/lib/useRailDrag'

/**
 * One horizontal rail, shared by every strip in Discover (carousel, rows, genre chips, origin
 * chips) and by the See-all page's rail of genres.
 *
 * Scrolling is the browser's normal horizontal scroll, so a two-finger touchpad swipe works
 * untouched. On top of that the rail adds mouse drag with a frame-rate-independent glide (owner,
 * 2026-11-15: one `RAIL_FEEL` for every row — `useRailDrag` owns that half, so the Library's
 * Continue row feels identical), an eased snap onto the nearest card, hover arrows that disappear
 * at the ends, a soft mask over the page gutter at an edge that still has cards past it, a focused
 * keyboard step and a hidden scrollbar. A plain vertical wheel is forwarded to the page: the row
 * never eats it.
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
  const [edges, setEdges] = useState({ start: true, end: true })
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

  const sync = useCallback((element: HTMLDivElement) => {
    const next = edgeState(element.scrollLeft, element.clientWidth, element.scrollWidth)
    setEdges((previous) =>
      previous.start === next.start && previous.end === next.end ? previous : next
    )
    const total = countRef.current
    if (total <= RAIL_WINDOW_THRESHOLD) {
      setWin((previous) => (previous === null ? previous : null))
      return
    }
    const stride = railStride(element)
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

  // Pointer drag, glide, snap and the keyboard step are one shared behaviour (`useRailDrag`).
  const {
    attach,
    dragging,
    remeasure,
    scrollByViewport,
    onScroll,
    onKeyDown,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onDragStart,
    onClickCapture
  } = useRailDrag({ snap, onScroll: sync })

  // The child count can change after a load; keep the ref the ref-callback reads in step, then
  // measure once more so a rail that just grew past the threshold windows itself.
  useEffect(() => {
    countRef.current = count
    remeasure()
  }, [count, remeasure])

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
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onDragStart={onDragStart}
        onClickCapture={onClickCapture}
        style={mask === undefined ? undefined : { maskImage: mask, WebkitMaskImage: mask }}
        className={`flex cursor-grab overflow-x-auto scroll-smooth py-2 select-none active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          dragging ? '**:pointer-events-none' : ''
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
