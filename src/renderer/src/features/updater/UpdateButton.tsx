/**
 * The floating update icon (FR-ABOUT-05f).
 *
 * One draggable button, the only always-available way into the update panel. It appears only while
 * an update waits (`iconVisible`), pulses until the panel has been opened once, dims instead of
 * vanishing when the version was skipped, and shows a progress ring while the download runs.
 *
 * Position is free: the store keeps it as fractions of the window size, and this component only
 * clamps it inside the safe area. There is no edge to snap to and no settle animation after a
 * drop; a press that moves less than `CLICK_SLOP_PX` is a click, anything more is a drag.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement
} from 'react'
import { Download } from 'lucide-react'
import { useReducedMotion } from 'framer-motion'

import {
  clampIconPoint,
  clampProgress,
  iconDimmed,
  iconPositionToPixels,
  iconPulses,
  iconVisible,
  pixelsToIconPosition
} from '@shared/updater/policy'
import { useSettings } from '@/store/settings'
import { useUpdaterStore } from '@/store/updater'
import {
  ICON_CLASS,
  ICON_SIZE,
  iconInsets,
  readViewport,
  type Point,
  type Viewport
} from './updateLayout'

export interface UpdateButtonProps {
  /** Lets the host hide the icon for a moment (a full-screen surface, a modal it owns). */
  hidden?: boolean
}

/** Up to this distance the pointer is tapping, not dragging, so a shaky hand still opens the panel. */
const CLICK_SLOP_PX = 4

/** A click that ends a drag arrives right after it; anything later is a real, separate click. */
const DRAG_CLICK_WINDOW_MS = 500

/** The ring sits 2px inside the 40px button, leaving room for its 2px stroke. */
const RING_RADIUS = ICON_SIZE / 2 - 2
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

interface DragSession {
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
  moved: boolean
}

export function UpdateButton({ hidden = false }: UpdateButtonProps): ReactElement | null {
  // Booleans straight from the policy, selected as primitives: zustand compares the slice, so the
  // icon re-renders when a skip, a "Later" or the first open changes its look, and not on the
  // store's every unrelated write (FR-ABOUT-05j). `state()` is never the selector -- it builds a
  // fresh object each call and would re-render forever.
  const visible = useUpdaterStore((store) => iconVisible(store))
  const pulses = useUpdaterStore((store) => iconPulses(store))
  const dimmed = useUpdaterStore((store) => iconDimmed(store))
  const phase = useUpdaterStore((store) => store.phase)
  const progress = useUpdaterStore((store) => store.progress)
  const version = useUpdaterStore((store) => store.release?.version ?? null)
  const iconPosition = useUpdaterStore((store) => store.iconPosition)
  const panelOpen = useUpdaterStore((store) => store.panelOpen)
  const setIconPosition = useUpdaterStore((store) => store.setIconPosition)
  const togglePanel = useUpdaterStore((store) => store.togglePanel)

  // The safe area moves with the sidebar and the app's motion preference, so both are read live.
  const sidebarCollapsed = useSettings((state) => state.sidebarCollapsed === true)
  const motionSetting = useSettings((state) => state.reduceMotion)
  const osReducedMotion = useReducedMotion() === true
  const reducedMotion = motionSetting === 'system' ? osReducedMotion : motionSetting === 'on'

  const [viewport, setViewport] = useState<Viewport>(readViewport)
  /** The dragged square while a drag is in flight; nothing is persisted until the pointer is up. */
  const [dragPosition, setDragPosition] = useState<Point | null>(null)
  const drag = useRef<DragSession | null>(null)
  /** When the last drag ended, so its trailing click is swallowed but a later one is not. */
  const dragEndedAt = useRef<number | null>(null)

  const insets = useMemo(() => iconInsets(sidebarCollapsed), [sidebarCollapsed])

  useEffect(() => {
    if (typeof window === 'undefined') return
    // FR-ABOUT-05f: a resized window re-clamps what is on screen. The stored fraction needs no
    // fix-up: `iconPositionToPixels` clamps it against the new viewport on the next render.
    const onResize = (): void => setViewport(readViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const resting = iconPositionToPixels(iconPosition, ICON_SIZE, viewport, insets)
  // A drag in flight is clamped against the current viewport and insets, so a resize or a sidebar
  // toggle mid-drag can never leave it outside; nothing is persisted until release.
  const position =
    dragPosition === null
      ? resting
      : clampIconPoint(dragPosition, ICON_SIZE, viewport, insets)

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) return
    // A press is the start of a possible tap or drag; forget any previous drag's trailing click.
    dragEndedAt.current = null
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: position.x,
      originY: position.y,
      moved: false
    }
    // Capture so the drag keeps tracking after the pointer leaves the button (a fast flick) and
    // over any other element it crosses -- mouse, touch and pen alike.
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const session = drag.current
    if (session === null || session.pointerId !== event.pointerId) return
    const dx = event.clientX - session.startX
    const dy = event.clientY - session.startY
    // Below the slop the icon stays put, so a tap does not make it jitter under the cursor.
    if (!session.moved && Math.hypot(dx, dy) <= CLICK_SLOP_PX) return
    session.moved = true
    // 1:1 with the pointer and held locally: no easing, and no localStorage write per mousemove.
    setDragPosition(
      clampIconPoint(
        { x: session.originX + dx, y: session.originY + dy },
        ICON_SIZE,
        viewport,
        insets
      )
    )
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const session = drag.current
    if (session === null || session.pointerId !== event.pointerId) return
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    const dx = event.clientX - session.startX
    const dy = event.clientY - session.startY

    if (!session.moved) {
      // A tap: no movement means the user meant the panel, not a new position.
      dragEndedAt.current = Date.now()
      setDragPosition(null)
      togglePanel()
      return
    }

    // The exact drop, clamped inside the safe area and stored as window fractions. No snapping
    // to an edge and no settle animation afterwards (FR-ABOUT-05f).
    const released = clampIconPoint(
      { x: session.originX + dx, y: session.originY + dy },
      ICON_SIZE,
      viewport,
      insets
    )
    setIconPosition(pixelsToIconPosition(released, ICON_SIZE, viewport, insets))
    setDragPosition(null)
    dragEndedAt.current = Date.now()
  }

  const onPointerCancel = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const session = drag.current
    if (session === null) return
    drag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    // An interrupted drag is not a drop: the icon returns to its persisted place rather than
    // guessing a new one or snapping to an edge.
    setDragPosition(null)
  }

  const onClick = (): void => {
    const endedAt = dragEndedAt.current
    if (endedAt !== null && Date.now() - endedAt < DRAG_CLICK_WINDOW_MS) {
      dragEndedAt.current = null
      return
    }
    // Keyboard activation (Enter/Space) never fires pointer events and must still open the panel.
    togglePanel()
  }

  if (hidden || !visible) return null

  const downloading = phase === 'downloading'
  const percent = clampProgress(progress ?? 0)
  const ringOffset = RING_CIRCUMFERENCE * (1 - percent / 100)
  const label = version === null ? 'Update available' : `Update available, version ${version}`

  const classes = [
    `hit-target fixed z-40 grid ${ICON_CLASS} cursor-pointer place-items-center rounded-full bg-surface-raised text-text shadow-lg`,
    // During a download the ring is the border, so the plain edge would double-draw it.
    downloading ? '' : 'border border-border',
    // FR-ABOUT-05f: pulse until the panel has been opened once, then stay still -- and never
    // pulse when the app's motion preference says to reduce motion.
    pulses && !reducedMotion ? 'animate-pulse' : '',
    // FR-ABOUT-05o: a skipped version dims the icon but stays clickable, so a manual update is
    // still one press away.
    dimmed ? 'opacity-60' : ''
  ]
    .filter((part) => part !== '')
    .join(' ')

  return (
    <button
      type="button"
      data-testid="update-button"
      // The panel returns focus here when it closes (FR-ABOUT-05h); the panel is portalled, so it
      // finds the icon by this attribute rather than by a ref it cannot hold.
      data-updater-icon=""
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      aria-expanded={panelOpen}
      className={`${classes} touch-none`}
      style={{ left: position.x, top: position.y }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      // A drag that leaves the window can lose capture without a cancel event; the icon then
      // returns to its persisted place, never to an edge it was not dropped on.
      onLostPointerCapture={onPointerCancel}
      onClick={onClick}
    >
      {downloading ? (
        // -90 degrees puts the 3 o'clock start of the arc at 12 o'clock, so progress fills
        // clockwise from the top like every other downloader (FR-ABOUT-05h).
        <svg
          viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 -rotate-90 ${ICON_CLASS}`}
        >
          <circle
            cx={ICON_SIZE / 2}
            cy={ICON_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={ringOffset}
            className="text-accent"
          />
        </svg>
      ) : null}
      <Download className="size-5" aria-hidden="true" />
    </button>
  )
}