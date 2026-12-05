/**
 * The floating update icon (FR-ABOUT-05f).
 *
 * One draggable button, the only always-available way into the update panel. It appears only while
 * an update waits (`iconVisible`), pulses until the panel has been opened once, dims instead of
 * vanishing when the version was skipped, and shows a progress ring while the download runs.
 *
 * Position is a persisted edge spot (`IconSpot`), never raw pixels: the spot survives a window
 * resize, a different display scale and a maximised window, and `spotToPixels`/`snapToEdge` are the
 * only code that converts between the two (FR-ABOUT-05f).
 */

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactElement
} from 'react'
import { Download } from 'lucide-react'

import {
  clampProgress,
  iconDimmed,
  iconPulses,
  iconVisible,
  snapToEdge,
  spotToPixels
} from '@shared/updater/policy'
import { useUpdaterStore } from '@/store/updater'

export interface UpdateButtonProps {
  /** Lets the host hide the icon for a moment (a full-screen surface, a modal it owns). */
  hidden?: boolean
}

/** `size-10` below is 40px, and the policy maths must use the same square. */
const ICON_SIZE = 40

/** Up to this distance the pointer is tapping, not dragging, so a shaky hand still opens the panel. */
const CLICK_SLOP_PX = 4

/** A click that ends a drag arrives right after it; anything later is a real, separate click. */
const DRAG_CLICK_WINDOW_MS = 500

/** The ring sits 2px inside the 40px button, leaving room for its 2px stroke. */
const RING_RADIUS = 18
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

/** A dev build can render before the window is measured; the icon must still land in a real place. */
const FALLBACK_VIEWPORT = { width: 1280, height: 800 }

interface Viewport {
  width: number
  height: number
}

interface Point {
  x: number
  y: number
}

interface DragSession {
  pointerId: number
  startX: number
  startY: number
  originX: number
  originY: number
  moved: boolean
}

function readViewport(): Viewport {
  // `renderToStaticMarkup` in tests and any pre-DOM render has no window; a zero-sized window
  // (minimised on some platforms) would place the icon at 0,0 and is treated the same way.
  if (typeof window === 'undefined') return FALLBACK_VIEWPORT
  const width = window.innerWidth
  const height = window.innerHeight
  if (!(width > 0) || !(height > 0)) return FALLBACK_VIEWPORT
  return { width, height }
}

/** Keep the square fully on screen: dragging past an edge parks the icon against it instead. */
function clampPosition(x: number, y: number, viewport: Viewport): Point {
  return {
    x: Math.min(Math.max(0, x), Math.max(0, viewport.width - ICON_SIZE)),
    y: Math.min(Math.max(0, y), Math.max(0, viewport.height - ICON_SIZE))
  }
}

export function UpdateButton({ hidden = false }: UpdateButtonProps): ReactElement | null {
  // Booleans straight from the policy, selected as primitives: zustand compares the slice, so the
  // icon re-renders when a skip, a "Later" or the first open changes its look, and not on the
  // store's every unrelated write (FR-ABOUT-05j). `state()` is never the selector — it builds a
  // fresh object each call and would re-render forever.
  const visible = useUpdaterStore((store) => iconVisible(store))
  const pulses = useUpdaterStore((store) => iconPulses(store))
  const dimmed = useUpdaterStore((store) => iconDimmed(store))
  const phase = useUpdaterStore((store) => store.phase)
  const progress = useUpdaterStore((store) => store.progress)
  const version = useUpdaterStore((store) => store.release?.version ?? null)
  const spot = useUpdaterStore((store) => store.iconSpot)
  const panelOpen = useUpdaterStore((store) => store.panelOpen)
  const setIconSpot = useUpdaterStore((store) => store.setIconSpot)
  const togglePanel = useUpdaterStore((store) => store.togglePanel)

  const [viewport, setViewport] = useState<Viewport>(readViewport)
  /** The dragged square while a drag is in flight; nothing is persisted until the pointer is up. */
  const [dragPosition, setDragPosition] = useState<Point | null>(null)
  const drag = useRef<DragSession | null>(null)
  /** When the last drag ended, so its trailing click is swallowed but a later one is not. */
  const dragEndedAt = useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    // FR-ABOUT-05f: a shrunk window must not leave the icon stranded outside it, so a resize
    // re-clamps whatever is on screen. The stored spot needs no fix-up: `spotToPixels` already
    // clamps it against the new viewport.
    const onResize = (): void => {
      const next = readViewport()
      setViewport(next)
      setDragPosition((current) => (current === null ? null : clampPosition(current.x, current.y, next)))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const resting = spotToPixels(spot, ICON_SIZE, viewport)
  const position = dragPosition ?? resting

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) return
    // A press is the start of a possible tap or drag; forget any previous drag's trailing click.
    dragEndedAt.current = null
    const origin = clampPosition(position.x, position.y, viewport)
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: origin.x,
      originY: origin.y,
      moved: false
    }
    // Capture so the drag keeps tracking after the pointer leaves the button (a fast flick).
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
    // 1:1 with the pointer and held locally: persisting per frame would write localStorage on
    // every mousemove for no gain (FR-ABOUT-05f).
    setDragPosition(clampPosition(session.originX + dx, session.originY + dy, viewport))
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
      // A tap: no movement means the user meant the panel, not a new position. The trailing
      // click is marked so `onClick` does not toggle a second time.
      dragEndedAt.current = Date.now()
      setDragPosition(null)
      togglePanel()
      return
    }

    const released = clampPosition(session.originX + dx, session.originY + dy, viewport)
    // FR-ABOUT-05f: the icon always lands flush on an edge, and only the released spot is written.
    setIconSpot(snapToEdge(released.x, released.y, ICON_SIZE, viewport))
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
    // An interrupted drag still has to finish somewhere; park it on the nearest edge from the
    // last place it was, rather than leaving a floating position that was never persisted.
    const current = dragPosition ?? { x: session.originX, y: session.originY }
    if (session.moved) {
      setIconSpot(snapToEdge(current.x, current.y, ICON_SIZE, viewport))
      dragEndedAt.current = Date.now()
    }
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
    'hit-target fixed z-40 grid size-10 cursor-pointer place-items-center rounded-full bg-surface-raised text-text shadow-lg',
    // During a download the ring is the border, so the plain edge would double-draw it.
    downloading ? '' : 'border border-border',
    // FR-ABOUT-05f: pulse until the panel has been opened once, then stay still.
    pulses ? 'animate-pulse' : '',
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
      onClick={onClick}
    >
      {downloading ? (
        // -90° puts the 3 o'clock start of the arc at 12 o'clock, so progress fills clockwise from
        // the top like every other downloader (FR-ABOUT-05h).
        <svg
          viewBox="0 0 40 40"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-10 -rotate-90"
        >
          <circle
            cx="20"
            cy="20"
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
