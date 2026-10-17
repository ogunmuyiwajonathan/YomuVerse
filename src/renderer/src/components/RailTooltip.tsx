import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'

/** Gap between the trigger and the tooltip, in px. */
const GAP_PX = 8
/** The tooltip never touches a viewport edge. */
const MARGIN_PX = 8

export interface RailTooltipProps {
  /** The element the tooltip describes. The tooltip owns its own listeners, so a parent
   *  using this does not have to wire up onMouseEnter / onFocus of its own. */
  triggerRef: RefObject<HTMLElement | null>
  label: string
  /** Rendered in the muted colour after the label, e.g. "Ctrl+B". */
  shortcut?: string
  /** Extra muted text, e.g. "3 pending" for a row whose badge dot is visible. */
  detail?: string
}

/**
 * The single tooltip style for the sidebar (D-45).
 *
 * Two things force it to be a real component rather than more `group-hover:` CSS:
 *
 * 1. The native `title` attribute must NOT be used. It renders the OS box: unstyled,
 *    square, and delayed by about a second, so a rail item looked nothing like the logo.
 * 2. It is rendered in a portal, because the nav scrolls with `overflow-y-auto`. CSS forces
 *    the un-declared x axis to compute to `auto` too, so an in-flow tooltip is clipped at
 *    the 72px rail edge - the logo escaped that only because it lives in the header.
 *
 * It opens on hover AND on keyboard focus. Focus counts only when the browser reports
 * `:focus-visible`, so clicking a row with the mouse does not pin a tooltip to it. Escape
 * dismisses it, which is what people expect from a tooltip.
 *
 * The trigger keeps the accessible name (`aria-label`); the tooltip is decorative and
 * `aria-hidden`, so screen readers announce the row once instead of twice.
 */
export function RailTooltip({ triggerRef, label, shortcut, detail }: RailTooltipProps) {
  const tipRef = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useEffect(() => {
    const trigger = triggerRef.current
    if (!trigger) return

    const show = () => setOpen(true)
    const hide = () => setOpen(false)
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches(':focus-visible')) setOpen(true)
    }

    trigger.addEventListener('mouseenter', show)
    trigger.addEventListener('mouseleave', hide)
    trigger.addEventListener('focus', onFocus)
    trigger.addEventListener('blur', hide)
    return () => {
      trigger.removeEventListener('mouseenter', show)
      trigger.removeEventListener('mouseleave', hide)
      trigger.removeEventListener('focus', onFocus)
      trigger.removeEventListener('blur', hide)
    }
  }, [triggerRef])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const place = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const tip = tipRef.current
    const height = tip ? tip.offsetHeight : 32
    const centre = rect.top + rect.height / 2
    // Clamp on both edges: without it a row near the bottom or top of the rail would push
    // the tooltip off-screen.
    const top = Math.min(
      Math.max(centre, MARGIN_PX + height / 2),
      window.innerHeight - MARGIN_PX - height / 2
    )
    setPos({ left: rect.right + GAP_PX, top })
  }, [triggerRef])

  // Measure after the tooltip is in the DOM, so the clamp knows its own height. Nothing is
  // reset when it closes: while closed nothing is rendered at all, and `place()` recomputes
  // from scratch every time it opens.
  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  // Follow the trigger when the window resizes or the rail scrolls under the pointer.
  useEffect(() => {
    if (!open) return
    window.addEventListener('resize', place)
    // Capture phase, so scrolling the nav itself counts.
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  // The rail animates its width with Framer Motion, which fires no resize event, so a
  // tooltip opened while the rail is collapsing would stay at the old x. Observing the
  // trigger catches that change without polling.
  useEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    if (!trigger || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => place())
    ro.observe(trigger)
    return () => ro.disconnect()
  }, [open, place, triggerRef])

  if (typeof document === 'undefined') return null

  return createPortal(
    open ? (
      <span
        ref={tipRef}
        data-testid="rail-tooltip"
        aria-hidden="true"
        style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, transform: 'translateY(-50%)' }}
        className="pointer-events-none fixed z-50 flex items-center gap-2 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs text-text shadow-lg"
      >
        {label}
        {detail ? <span className="text-text-subtle">{detail}</span> : null}
        {shortcut ? <span className="text-text-subtle">{shortcut}</span> : null}
      </span>
    ) : null,
    document.body
  )
}