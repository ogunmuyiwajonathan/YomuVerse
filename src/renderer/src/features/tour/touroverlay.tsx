/**
 * Generic tour overlay: feathered spotlight, dim scrim and a side-placed glass card
 * (FR-UI-09 / FR-RDR-50).
 *
 * Geometry is style props only — no injected <style> (D-38).
 *
 * Never renders null while a tour is active: when the anchor has not been measured yet the card
 * still renders (centred, no spotlight), so a slow screen can never leave an invisible blocking
 * tour. The host skips the step after its anchor deadline.
 *
 * Layers, back to front:
 * 1. one scrim carrying the dim only — no blur anywhere — clipped by one path, so the spotlight
 *    holes render exactly as they do with no tour; they are visual only;
 * 2. the full-window click shield — pointer-events-auto, never focusable, never a tab stop — so
 *    every click outside the card lands on it and nothing behind the overlay is reachable (the
 *    director still dispatches clicks directly on its targets);
 * 3. the accent ring and its glow, drawn inside the cut-out, with no pulse animation;
 * 4. the ghost cursor demo, the card (draggable with a grip, with a close X that opens the leave
 *    confirm), its arrow (hidden once dragged, sheet or not) and the segmented progress.
 *
 * The card is moved with a transform, never with layout: a step change glides it to its new side
 * (and a side switch animates instead of jumping), and the content cross-fades in as it arrives.
 * All of it carries the same geometry transition, so the spotlight morphs rather than cuts.
 * Dragging adds a clamped offset to that same transform (transition off while dragging); the
 * offset stays for the rest of the tour and is re-clamped on resize. Centered welcome/finish
 * cards move the same way. Reduced motion removes the transition and the demo.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react'
import {
  BarChart3,
  BookOpen,
  Check,
  ChevronRight,
  Compass,
  Download,
  FolderOpen,
  GripHorizontal,
  HardDrive,
  PanelLeft,
  Puzzle,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import logoMark from '@/assets/logo-mark.png'
import { progressOf } from './steps'
import type { TourFinishAction, TourIcon, TourPlacement, TourStep } from './steps'
import type { TourCursorState } from './useTourDirector'

export interface TourOverlayProps {
  step: TourStep
  index: number
  total: number
  /** An action step's real event just fired: show the success beat, then the host advances. */
  celebrate?: boolean
  /** The director's virtual cursor (automatic tour); hidden when omitted or not visible. */
  cursor?: TourCursorState | null
  /** Spotlight follows this anchor instead of the step's own (director moveTo targets). */
  highlightAnchor?: string | null
  /** Auto-play toggle state (automatic tour card). */
  autoplay?: boolean
  paused?: boolean
  /** Next was pressed while this step's script was running: show disabled "Forwarding...". */
  forwarding?: boolean
  onToggleAutoplay?: () => void
  onTogglePause?: () => void
  onNext: () => void
  onBack: () => void
  /** Advance past the last step (Done). */
  onFinish: () => void
  /** End the tour on purpose: marks it seen. */
  onEndTour: () => void
  /** Close for now: keeps the resume point, does not mark the tour seen. */
  onPause: () => void
  /** The closing card's next step: the host closes the tour and takes the user there. */
  onFinishStep?: (action: TourFinishAction) => void
  /**
   * Measured highlight rect. Omitted → measured from `[data-tour]` in the live DOM.
   * `null` → the anchor is not on screen yet; the card renders without a spotlight.
   */
  rect?: DOMRect | null
}

/** Padding between the target's own box and the cut-out (owner: radius +8 px). */
const PAD = 8
/** The accent ring sits this far inside the cut-out, so it reads on targets that touch a window edge. */
const RING_INSET = 3
const CARD_WIDTH = 380
/** Below this the card stops being a side card and docks to the bottom as a sheet. */
const SHEET_BREAKPOINT = 760
/** Estimated card height: only used to pick a side and centre it vertically. */
const CARD_EST_HEIGHT = 268
const GAP = 14
const EDGE = 12
/** Keep clear of the caption strip and the window controls. */
const TOP_RESERVE = 56
const DEFAULT_RADIUS = 12
const MORPH_MS = 400

const ICONS: Record<TourIcon, LucideIcon> = {
  rail: PanelLeft,
  puzzle: Puzzle,
  compass: Compass,
  search: Search,
  library: BookOpen,
  download: Download,
  refresh: RefreshCw,
  folder: FolderOpen,
  chart: BarChart3,
  storage: HardDrive,
  settings: Settings,
  sparkles: Sparkles,
  check: Check
}

export interface Hole {
  top: number
  left: number
  width: number
  height: number
  radius: number
}

export type CardSide = 'top' | 'bottom' | 'left' | 'right'

export interface CardPlacement {
  side: CardSide
  /** Absolute position of the card's top-left corner, applied as a transform (never layout). */
  x: number
  y: number
  width: number
  /** Arrow offset from the card's left edge (top/bottom) or top edge (left/right). */
  arrow: number
  /** Narrow window: the card is a bottom sheet, so it gets no arrow. */
  sheet: boolean
}

function viewport(): { vw: number; vh: number } {
  if (typeof window === 'undefined') return { vw: 1280, vh: 720 }
  return { vw: window.innerWidth, vh: window.innerHeight }
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

/** Reduced motion turns the morph into an instant jump, stops the pulse and the demo. */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  // The app's own Settings > Reduce motion wins over the OS preference (it sets the attribute).
  if (document.documentElement.dataset.reduceMotion === 'true') return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined') return () => {}
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      mq.addEventListener('change', onChange)
      const observer = new MutationObserver(onChange)
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-reduce-motion']
      })
      return () => {
        mq.removeEventListener('change', onChange)
        observer.disconnect()
      }
    },
    prefersReducedMotion,
    () => false
  )
}

/** The viewport width, so a resize re-places the card instead of waiting for a re-render. */
function useViewportWidth(): number {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('resize', onChange)
      return () => window.removeEventListener('resize', onChange)
    },
    () => (typeof window === 'undefined' ? 1280 : window.innerWidth),
    () => 1280
  )
}

/** The viewport height, so a resize re-clamps a dragged card instead of waiting for a re-render. */
function useViewportHeight(): number {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined') return () => {}
      window.addEventListener('resize', onChange)
      return () => window.removeEventListener('resize', onChange)
    },
    () => (typeof window === 'undefined' ? 720 : window.innerHeight),
    () => 720
  )
}

/** Keys the tour itself handles; everything else (and any modifier combo) is swallowed. */
const TOUR_KEYS: ReadonlySet<string> = new Set([
  'Tab',
  'Enter',
  ' ',
  'Spacebar',
  'ArrowLeft',
  'ArrowRight',
  'Escape'
])

/**
 * Capture-phase keyboard guard test: only the tour's own keys pass. Any other key or modifier
 * combo (Ctrl+B, Ctrl+K, ?, …) is prevented and stopped so app shortcuts never fire while a tour
 * card is on screen. Shift is allowed only for Shift+Tab (reverse focus trap).
 */
export function isTourKeyAllowed(event: {
  readonly key: string
  readonly ctrlKey: boolean
  readonly metaKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
}): boolean {
  const shiftTab = event.shiftKey && event.key === 'Tab'
  const blockedModifier = event.ctrlKey || event.metaKey || event.altKey || (event.shiftKey && !shiftTab)
  return !blockedModifier && TOUR_KEYS.has(event.key)
}

/** Only the closing card ends the tour directly; every anchored step goes through Next. */
export function primaryFinishesTour(step: TourStep): boolean {
  return step.kind === 'finish'
}

export type TourKeyDisposition = 'editable' | 'handle' | 'block'

/** A text field inside the card keeps its native typing and caret keys. */
export function isEditableInCard(card: HTMLElement | null, target: EventTarget | null): boolean {
  if (card === null || typeof Node === 'undefined' || !(target instanceof Node)) return false
  if (!card.contains(target)) return false
  if (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) return true
  if (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement) {
    return true
  }
  if (typeof HTMLSelectElement !== 'undefined' && target instanceof HTMLSelectElement) return true
  return typeof HTMLElement !== 'undefined' && target instanceof HTMLElement && target.isContentEditable
}

/**
 * How the capture guard treats a key: an editable field inside the card gets it natively, the
 * tour's own keys are handled by the overlay and then stopped, and everything else (app
 * shortcuts, modifier combos) is blocked outright.
 */
export function tourKeyDisposition(
  event: Parameters<typeof isTourKeyAllowed>[0],
  editable: boolean
): TourKeyDisposition {
  if (editable) return 'editable'
  return isTourKeyAllowed(event) ? 'handle' : 'block'
}

export interface DragOffset {
  readonly dx: number
  readonly dy: number
}

export interface CardBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/**
 * Clamp a dragged card inside the window's safe margins: never above the top reserve, never past
 * the left/right/bottom edges. A resize re-clamps the same stored offset through this helper.
 */
export function clampCardOffset(
  base: CardBox,
  offset: DragOffset | null,
  vw: number,
  vh: number
): DragOffset {
  if (offset === null) return { dx: 0, dy: 0 }
  const minX = EDGE - base.x
  const maxX = vw - EDGE - base.width - base.x
  const minY = TOP_RESERVE - base.y
  const maxY = vh - EDGE - base.height - base.y
  return {
    dx: clamp(offset.dx, minX, maxX),
    dy: clamp(offset.dy, minY, maxY)
  }
}

/** Resting box of a centred card (welcome/finish), positioned like every other card via transform. */
function centeredBox(cardHeight: number, vw: number, vh: number): CardBox {
  const width = Math.min(420, Math.max(0, vw - EDGE * 2 - 8))
  const height = cardHeight > 0 ? cardHeight : 320
  const x = Math.max(EDGE, Math.round((vw - width) / 2))
  const y = clamp(Math.round((vh - height) / 2), TOP_RESERVE, Math.max(TOP_RESERVE, vh - height - EDGE))
  return { x, y, width, height }
}

/** The target's own corner radius plus the owner's 6–8 px, never more than half the cut-out. */
export function radiusFor(el: Element | null, hole: { width: number; height: number }): number {
  const max = Math.min(hole.width, hole.height) / 2
  if (el === null || typeof getComputedStyle !== 'function') return Math.min(DEFAULT_RADIUS, max)
  const raw = getComputedStyle(el).borderTopLeftRadius
  const parsed = Number.parseFloat(raw)
  const base = Number.isFinite(parsed) ? parsed : 0
  return clamp(base + PAD, 8, Math.max(8, max))
}

/** The cut-out itself stops this far from the window edge, so the mask path stays inside the bounds. */
const SCREEN_INSET = 1

export function holeFor(rect: DOMRect, radius: number): Hole {
  const { vw, vh } = viewport()
  // An anchor flush against a window edge — the rail, a bottom bar — would push the cut-out off
  // screen. Keep the cut-out inside the window; the accent ring is drawn inset, so it stays visible
  // even when the target itself runs to the edge.
  const left = Math.max(SCREEN_INSET, rect.left - PAD)
  const top = Math.max(SCREEN_INSET, rect.top - PAD)
  const right = Math.min(vw - SCREEN_INSET, rect.right + PAD)
  const bottom = Math.min(vh - SCREEN_INSET, rect.bottom + PAD)
  return {
    top,
    left,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
    radius
  }
}

/**
 * Holes a step can punch at once: its anchor plus the "next action" element the card asks for.
 * The count is fixed so the mask keeps the same command list and the browser can interpolate it.
 */
const HOLE_SLOTS = 3

/** One hole as a counter-clockwise rounded rectangle, so nonzero winding cuts it out. */
function holeSubpath(hole: Hole): string {
  const r = Math.max(0.01, Math.min(hole.radius, hole.width / 2, hole.height / 2))
  const x = hole.left
  const y = hole.top
  const right = x + hole.width
  const bottom = y + hole.height
  return (
    `M${x},${y + r}V${bottom - r}` +
    `A${r},${r} 0 0 0 ${x + r},${bottom}H${right - r}` +
    `A${r},${r} 0 0 0 ${right},${bottom - r}V${y + r}` +
    `A${r},${r} 0 0 0 ${right - r},${y}H${x + r}` +
    `A${r},${r} 0 0 0 ${x},${y + r}Z`
  )
}

/**
 * The scrim's clip path: the window rectangle with every hole cut out of it.
 *
 * One shape, applied to the only layer that dims the app, so nothing is left over any hole. Empty
 * slots collapse into the first hole's centre, so the command list never changes and CSS can morph
 * it.
 *
 * The outer rectangle is deliberately far larger than any window: it must never take part in the
 * interpolation, or a resize would animate the window edge across the screen and leave uncovered
 * bands of sharp app behind the scrim. Only the holes move.
 */
const SCRIM_OUTER = 'M-9999,-9999H9999V9999H-9999Z'

function scrimClip(holes: readonly Hole[]): string {
  const first = holes[0]
  const centreX = first === undefined ? 0 : first.left + first.width / 2
  const centreY = first === undefined ? 0 : first.top + first.height / 2
  const slots: Hole[] = []
  for (let i = 0; i < HOLE_SLOTS; i++) {
    const hole = holes[i]
    slots.push(
      hole ?? { top: centreY, left: centreX, width: 0, height: 0, radius: 0.01 }
    )
  }
  return `${SCRIM_OUTER} ${slots.map(holeSubpath).join(' ')}`
}

/** One transparent rectangle of the click blocker. */
export interface ScrimCell {
  top: number
  left: number
  width: number
  height: number
}

/** The smallest rounded box that contains every hole: what the card must not cover. */
export function unionHole(holes: readonly Hole[]): Hole | null {
  if (holes.length === 0) return null
  const first = holes[0]
  if (first === undefined) return null
  let { top, left, radius } = first
  let right = first.left + first.width
  let bottom = first.top + first.height
  for (const hole of holes) {
    top = Math.min(top, hole.top)
    left = Math.min(left, hole.left)
    right = Math.max(right, hole.left + hole.width)
    bottom = Math.max(bottom, hole.top + hole.height)
    radius = Math.max(radius, hole.radius)
  }
  return { top, left, width: right - left, height: bottom - top, radius }
}

/**
 * The complement of the cut-outs, as rectangles: the only place the tour may take a click.
 *
 * A clip-path clips paint, not hit-testing — the scrim still owns every pixel of its box — so the
 * blocker cannot be "the scrim with a hole in it". It has to be built from the empty space instead.
 * Cutting on every hole edge keeps several holes live at once (the target plus `alsoAnchors`, e.g.
 * the Repos tab and the add-repo form) without covering the space between them, and without
 * covering the holes themselves: inside a hole there is no overlay element at all, so clicks, hover,
 * focus and typing reach the real control exactly as they do with no tour.
 */
export function scrimCells(
  holes: readonly Hole[],
  width: number,
  height: number
): ScrimCell[] {
  const inside = holes
    .map((hole) => ({
      left: clamp(hole.left, 0, width),
      top: clamp(hole.top, 0, height),
      right: clamp(hole.left + hole.width, 0, width),
      bottom: clamp(hole.top + hole.height, 0, height)
    }))
    .filter((hole) => hole.right > hole.left && hole.bottom > hole.top)
  const xs = new Set<number>([0, width])
  const ys = new Set<number>([0, height])
  for (const hole of inside) {
    xs.add(hole.left)
    xs.add(hole.right)
    ys.add(hole.top)
    ys.add(hole.bottom)
  }
  const cols = [...xs].sort((a, b) => a - b)
  const rows = [...ys].sort((a, b) => a - b)
  const cells: ScrimCell[] = []
  for (let r = 0; r < rows.length - 1; r++) {
    const top = rows[r] ?? 0
    const bottom = rows[r + 1] ?? 0
    if (bottom <= top) continue
    for (let c = 0; c < cols.length - 1; c++) {
      const left = cols[c] ?? 0
      const right = cols[c + 1] ?? 0
      if (right <= left) continue
      const midX = (left + right) / 2
      const midY = (top + bottom) / 2
      const covered = inside.some(
        (hole) => midX > hole.left && midX < hole.right && midY > hole.top && midY < hole.bottom
      )
      if (covered) continue
      cells.push({ top, left, width: right - left, height: bottom - top })
    }
  }
  return cells
}

function sameHoles(a: readonly Hole[], b: readonly Hole[]): boolean {
  if (a.length !== b.length) return false
  return a.every((hole, i) => {
    const other = b[i]
    return (
      other !== undefined &&
      Math.abs(hole.top - other.top) < 0.5 &&
      Math.abs(hole.left - other.left) < 0.5 &&
      Math.abs(hole.width - other.width) < 0.5 &&
      Math.abs(hole.height - other.height) < 0.5 &&
      Math.abs(hole.radius - other.radius) < 0.5
    )
  })
}

/** No side fits: take the one with the most room, even if the card has to squeeze. */
function largestRoom(room: Record<CardSide, number>): CardSide {
  const sides: CardSide[] = ['bottom', 'top', 'right', 'left']
  return sides.reduce((best, side) => (room[side] > room[best] ? side : best), 'bottom')
}

/**
 * Pick the side with room for the card, preferring the step's own choice, then place it so it
 * never covers its target and never leaves the window. The card is positioned with a transform, so
 * moving between steps is a composited slide instead of a layout thrash — and a step that changes
 * side still animates there instead of jumping.
 */
export function placeCard(
  hole: Hole,
  preferred: TourPlacement = 'auto',
  cardHeight: number = CARD_EST_HEIGHT
): CardPlacement {
  const { vw, vh } = viewport()
  // 0 means "not measured yet": fall back to the estimate so the first frame is stable, then the
  // observer's real height refines it.
  const height = cardHeight > 0 ? cardHeight : CARD_EST_HEIGHT

  // A narrow window cannot hold a 380 px side card plus the target: dock it to the bottom.
  if (vw < SHEET_BREAKPOINT) {
    const width = vw - EDGE * 2
    return {
      side: 'bottom',
      x: EDGE,
      y: Math.max(TOP_RESERVE, vh - height - EDGE),
      width,
      arrow: 0,
      sheet: true
    }
  }

  const room: Record<CardSide, number> = {
    bottom: vh - (hole.top + hole.height) - GAP - EDGE,
    top: hole.top - GAP - EDGE - TOP_RESERVE,
    right: vw - (hole.left + hole.width) - GAP - EDGE,
    left: hole.left - GAP - EDGE
  }
  const fits: Record<CardSide, boolean> = {
    bottom: room.bottom >= height,
    top: room.top >= height,
    right: room.right >= CARD_WIDTH,
    left: room.left >= CARD_WIDTH
  }
  const all: CardSide[] = ['bottom', 'top', 'right', 'left']
  const order =
    preferred === 'auto' ? all : [preferred, ...all.filter((side) => side !== preferred)]
  const side = order.find((candidate) => fits[candidate]) ?? largestRoom(room)

  const clampX = (left: number): number => clamp(left, EDGE, vw - CARD_WIDTH - EDGE)
  const clampY = (top: number): number => clamp(top, TOP_RESERVE, vh - height - EDGE)
  const centreX = hole.left + hole.width / 2
  const centreY = hole.top + hole.height / 2
  const x = clampX(centreX - CARD_WIDTH / 2)
  const y = clampY(centreY - height / 2)
  const arrowX = (cardLeft: number): number =>
    clamp(centreX - cardLeft, 24, CARD_WIDTH - 24)
  const arrowY = (cardTop: number): number => clamp(centreY - cardTop, 24, height - 24)

  if (side === 'top') {
    const top = clampY(hole.top - GAP - height)
    return { side, x, y: top, width: CARD_WIDTH, arrow: arrowX(x), sheet: false }
  }
  if (side === 'right') {
    const left = clampX(hole.left + hole.width + GAP)
    return { side, x: left, y, width: CARD_WIDTH, arrow: arrowY(y), sheet: false }
  }
  if (side === 'left') {
    const left = clampX(hole.left - GAP - CARD_WIDTH)
    return { side, x: left, y, width: CARD_WIDTH, arrow: arrowY(y), sheet: false }
  }
  const top = clampY(hole.top + hole.height + GAP)
  return { side, x, y: top, width: CARD_WIDTH, arrow: arrowX(x), sheet: false }
}

interface Geometry {
  rect: DOMRect
  radius: number
  /** The anchor this measurement belongs to. A measurement never renders for another step. */
  anchor: string
}

function measure(target: string): Geometry | null {
  if (typeof document === 'undefined' || target === '') return null
  const el = document.querySelector(`[data-tour="${target}"]`)
  if (el === null) return null
  const rect = el.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  return { rect, radius: radiusFor(el, rect), anchor: target }
}

/** The card's resting place while the anchor is not measured yet: docked low and centred, so a
 *  card that has not found its target yet cannot sit on top of it. */
function fallbackPlacement(cardHeight: number): CardPlacement {
  const { vw, vh } = viewport()
  const height = cardHeight > 0 ? cardHeight : CARD_EST_HEIGHT
  if (vw < SHEET_BREAKPOINT) {
    return {
      side: 'bottom',
      x: EDGE,
      y: Math.max(TOP_RESERVE, vh - height - EDGE),
      width: vw - EDGE * 2,
      arrow: 0,
      sheet: true
    }
  }
  return {
    side: 'bottom',
    x: Math.max(EDGE, Math.round((vw - CARD_WIDTH) / 2)),
    y: Math.max(TOP_RESERVE, vh - height - Math.round(vh * 0.06)),
    width: CARD_WIDTH,
    arrow: CARD_WIDTH / 2,
    sheet: false
  }
}

/** The card frame shared by every moment: glass, soft shadow, one radius. */
function CardFrame({
  children,
  centered,
  label,
  ref: frameRef,
  style,
  controls,
  testId = 'tour-card'
}: {
  children: ReactNode
  centered?: boolean
  label: string
  ref?: RefObject<HTMLDivElement | null>
  style?: CSSProperties
  /** Drag handle + close button rendered on the card itself (never while confirming). */
  controls?: ReactNode
  testId?: string
}): React.JSX.Element {
  if (centered === true) {
    return (
      <div
        ref={frameRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid={testId}
        data-side="center"
        tabIndex={-1}
        className="pointer-events-auto absolute left-0 top-0 overflow-hidden rounded-[16px] border border-border/80 bg-surface-raised/95 p-6 text-center shadow-[0_32px_80px_-24px_rgba(0,0,0,0.85)] ring-1 ring-white/5"
        style={style}
      >
        {controls}
        <div className="motion-safe:animate-[tour-rise_360ms_cubic-bezier(0.22,1,0.36,1)] motion-safe:[animation-fill-mode:both] motion-reduce:animate-none">
          {children}
        </div>
      </div>
    )
  }
  return <>{children}</>
}

export function TourOverlay({
  step,
  index,
  total,
  celebrate = false,
  cursor,
  highlightAnchor,
  autoplay,
  paused,
  forwarding = false,
  onToggleAutoplay,
  onTogglePause,
  onNext,
  onBack,
  onFinish,
  onEndTour,
  onPause,
  onFinishStep,
  rect: rectProp
}: TourOverlayProps): React.JSX.Element {
  const isCard = step.kind === 'welcome' || step.kind === 'finish'
  const focusAnchor = highlightAnchor ?? step.anchor
  const [geo, setGeo] = useState<Geometry | null>(() => {
    if (rectProp !== undefined)
      return rectProp === null ? null : { rect: rectProp, radius: DEFAULT_RADIUS, anchor: step.anchor }
    return measure(focusAnchor)
  })
  // Re-measure when the step (or the injected rect) changes. Adjusting during render keeps the
  // spotlight from painting one frame of the previous step's geometry.
  const measureKey = rectProp !== undefined ? 'prop' : `t:${focusAnchor}`
  const [lastKey, setLastKey] = useState(measureKey)
  if (lastKey !== measureKey) {
    setLastKey(measureKey)
    setGeo(
      rectProp !== undefined
        ? rectProp === null
          ? null
          : { rect: rectProp, radius: DEFAULT_RADIUS, anchor: focusAnchor }
        : measure(focusAnchor)
    )
  }

  const cardRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)
  const keepGoingRef = useRef<HTMLButtonElement>(null)
  /** The card's real height, so a side card can be placed without covering its target. */
  const [cardHeight, setCardHeight] = useState(0)
  const reduced = useReducedMotion()
  const vw = useViewportWidth()
  const vh = useViewportHeight()
  const isLast = index >= total - 1
  const finishingCard = primaryFinishesTour(step)
  const progress = progressOf(step.tour, index)
  // A confirm belongs to the step it was opened on; a new step starts from the card's controls.
  const [confirmStep, setConfirmStep] = useState<string | null>(null)
  const confirming = confirmStep === step.id

  /** Drag offset, kept for the rest of the tour: changing steps never resets it. */
  const [dragOffset, setDragOffset] = useState<DragOffset | null>(null)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    base: CardBox
  } | null>(null)
  const dragged = dragOffset !== null

  /**
   * Spotlight holes stay visual only: the anchor and its `alsoAnchors` are highlighted in the
   * same scrim, but the full-window shield covers every pixel, so nothing behind is clickable or
   * tabbable. `alsoAnchors` can mount late (a tab panel opening), so they are sampled on a timer.
   */
  const [alsoHoles, setAlsoHoles] = useState<Hole[]>([])
  const alsoKey = (step.alsoAnchors ?? []).join('|')

  // Follow the target, without ever dropping the step. It can mount late (the route just changed),
  // move, or be replaced outright by a re-render (opening the Repos tab swaps the panel), so the
  // spotlight is re-measured on scroll, resize, any DOM mutation and the element's own resize. A
  // momentarily missing anchor keeps the last measured hole instead of blanking the tour.
  useEffect(() => {
    if (rectProp !== undefined || typeof window === 'undefined' || isCard) return
    const refresh = (): void => {
      const next = measure(focusAnchor)
      if (next === null) return
      setGeo((prev) => {
        if (prev === null) return next
        const a = prev.rect
        const b = next.rect
        const same =
          prev.anchor === next.anchor &&
          Math.abs(a.left - b.left) < 0.5 &&
          Math.abs(a.top - b.top) < 0.5 &&
          Math.abs(a.width - b.width) < 0.5 &&
          Math.abs(a.height - b.height) < 0.5 &&
          Math.abs(prev.radius - next.radius) < 0.5
        return same ? prev : next
      })
    }
    const onScrollOrResize = (): void => refresh()
    window.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)

    let ro: ResizeObserver | null = null
    let watched: Element | null = null
    const watch = (): void => {
      const el = document.querySelector(`[data-tour="${focusAnchor}"]`)
      if (el !== watched) {
        watched = el
        ro?.disconnect()
        ro = new ResizeObserver(onScrollOrResize)
        if (el !== null) ro.observe(el)
      }
      // Same element, new place: a sibling mounting (the Repos panel) can shift it without
      // replacing it, so a mutation always re-measures, not only a replacement.
      refresh()
    }
    watch()
    const mo = new MutationObserver((records) => {
      // The overlay mutates itself (card moves, confirm opens); reacting to its own subtree
      // would loop. Only changes to the app underneath re-measure the target.
      const overlay = document.querySelector('[data-testid="tour-overlay"]')
      const relevant = records.some(
        (record) =>
          overlay === null ||
          !(record.target instanceof Node) ||
          !overlay.contains(record.target)
      )
      if (relevant) watch()
    })
    mo.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'data-tour', 'hidden']
    })
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
      mo.disconnect()
      ro?.disconnect()
    }
  }, [focusAnchor, rectProp, isCard])

  // The secondary holes can appear after the step starts (the Repos tab opens its form), so they are
  // sampled on a slow timer instead of being measured once.
  useEffect(() => {
    if (rectProp !== undefined || isCard || alsoKey === '') return
    const anchors = alsoKey.split('|')
    const id = window.setInterval(() => {
      const next: Hole[] = []
      for (const anchor of anchors) {
        const measured = measure(anchor)
        if (measured !== null) next.push(holeFor(measured.rect, measured.radius))
      }
      setAlsoHoles((prev) => (sameHoles(prev, next) ? prev : next))
    }, 400)
    return () => {
      window.clearInterval(id)
      setAlsoHoles((prev) => (prev.length === 0 ? prev : []))
    }
  }, [alsoKey, isCard, rectProp])

  // The card's own height decides which side has room and where it centres (and how far it may
  // be dragged). It is read on an observer callback (initial fire included) so render never
  // touches layout; until then the estimate stands in for one frame.
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const el = cardRef.current
    if (el === null) return
    const ro = new ResizeObserver(() => setCardHeight(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [isCard])

  // Focus always lives on the card: the primary action, or "Keep going" while the leave confirm
  // is open. While forwarding the primary is disabled, so the card itself holds focus.
  useEffect(() => {
    if (forwarding) {
      cardRef.current?.focus()
      return
    }
    if (confirming) keepGoingRef.current?.focus()
    else primaryRef.current?.focus()
  }, [confirming, step.id, forwarding])

  // If an app dialog opened by a script tries to take focus, pull it straight back to the card:
  // an app dialog can never steal the keyboard from the tour.
  useEffect(() => {
    const pull = (event: FocusEvent): void => {
      const card = cardRef.current
      if (card === null) return
      const target = event.target
      if (target instanceof Node && card.contains(target)) return
      const primary = primaryRef.current
      if (!confirming && primary !== null && !primary.disabled) primary.focus()
      else card.focus()
    }
    document.addEventListener('focusin', pull, true)
    return () => document.removeEventListener('focusin', pull, true)
  }, [confirming])

  // Keyboard + focus trap: only the card's own enabled controls are tab stops. The dimmed page,
  // the spotlight anchors and any app dialog behind the card can never take Tab focus or keys.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const stopsIn = (): HTMLElement[] => [
      ...(cardRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])
    ]
    const trapTab = (event: KeyboardEvent): void => {
      const stops = stopsIn()
      const first = stops[0]
      const last = stops[stops.length - 1]
      if (first === undefined || last === undefined) {
        event.preventDefault()
        return
      }
      const active = document.activeElement as HTMLElement | null
      const at = active === null ? -1 : stops.indexOf(active)
      if (at < 0) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setConfirmStep((open) => (open === step.id ? null : step.id))
        return
      }
      const target = event.target as HTMLElement | null
      const onButton = target?.tagName === 'BUTTON'
      if (confirming) {
        if (event.key === 'Tab') trapTab(event)
        return
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onBack()
        return
      }
      if ((event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowRight') && !onButton) {
        event.preventDefault()
        if (forwarding) return
        if (finishingCard) onFinish()
        else onNext()
        return
      }
      if (event.key !== 'Tab') return
      trapTab(event)
    }
    // One window capture listener for both the guard and the card's own key handling. Keys the
    // app would consume outside the card are stopped here before any app listener (reader page
    // keys, dialog Escape, global shortcuts) can see them; the overlay handles its own keys
    // first. A focused text field in the card keeps native typing for everything but Tab/Esc.
    const guard = (event: KeyboardEvent): void => {
      const disposition = tourKeyDisposition(event, isEditableInCard(cardRef.current, event.target))
      if (disposition === 'editable') {
        event.stopPropagation()
        if (event.key === 'Tab' || event.key === 'Escape') onKey(event)
        return
      }
      if (disposition === 'block') {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      onKey(event)
      // Default actions (button activation, a mid-trap Tab move) stay untouched because the
      // overlay only preventDefaults what it actually replaces.
      event.stopPropagation()
    }
    window.addEventListener('keydown', guard, true)
    return () => {
      window.removeEventListener('keydown', guard, true)
      previous?.focus()
    }
  }, [confirming, step.id, forwarding, isLast, finishingCard, onBack, onFinish, onNext])

  const hole =
    geo === null || geo.anchor !== focusAnchor ? null : holeFor(geo.rect, geo.radius)
  const holes = hole === null ? [] : [hole, ...alsoHoles]
  // Place against every hole, not just the anchor: with also-holes live (tab + picker + panel),
  // a card placed from the anchor alone can sit right on top of the next control to touch.
  const placementHole = hole === null ? null : unionHole(holes)
  const placement =
    placementHole === null
      ? fallbackPlacement(cardHeight)
      : placeCard(placementHole, step.placement, cardHeight)
  const sheet = placement.sheet || vw < SHEET_BREAKPOINT
  const Icon = ICONS[step.icon ?? 'sparkles']
  const shortcutKeys = step.shortcut?.split('+') ?? []

  // Resting box of the card before the user's drag offset, for both the anchored side card and a
  // centred welcome/finish card. The offset is applied with the same transform either way.
  const baseBox: CardBox = isCard
    ? centeredBox(cardHeight, vw, vh)
    : {
        x: placement.x,
        y: placement.y,
        width: placement.width,
        height: cardHeight > 0 ? cardHeight : CARD_EST_HEIGHT
      }
  const applied = clampCardOffset(baseBox, dragOffset, vw, vh)
  const cardX = baseBox.x + applied.dx
  const cardY = baseBox.y + applied.dy
  const cardTransition =
    reduced || dragging ? undefined : `transform ${MORPH_MS}ms cubic-bezier(0.22,1,0.36,1)`

  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const origin = clampCardOffset(baseBox, dragOffset, vw, vh)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: origin.dx,
      originY: origin.dy,
      base: baseBox
    }
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    setDragging(true)
  }
  const continueDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    event.preventDefault()
    const next = clampCardOffset(
      drag.base,
      {
        dx: drag.originX + (event.clientX - drag.startX),
        dy: drag.originY + (event.clientY - drag.startY)
      },
      vw,
      vh
    )
    setDragOffset((prev) =>
      prev !== null && prev.dx === next.dx && prev.dy === next.dy ? prev : next
    )
  }
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    const el = event.currentTarget
    if (typeof el.hasPointerCapture === 'function' && el.hasPointerCapture(event.pointerId)) {
      el.releasePointerCapture(event.pointerId)
    }
    setDragging(false)
  }

  // The card's own top-right controls: a decorative drag grip (pointer/keyboard users move it by
  // dragging; it is never a tab stop) and an explicit close (x) that opens the leave confirm.
  const cardControls = confirming ? null : (
    <div className="pointer-events-auto absolute right-2 top-2 z-10 flex items-center">
      <div
        data-testid="tour-drag-handle"
        aria-hidden="true"
        title="Drag to move"
        className="grid size-7 cursor-grab touch-none place-items-center rounded-[8px] text-text-subtle transition-colors hover:bg-white/5 hover:text-text active:cursor-grabbing"
        onPointerDown={beginDrag}
        onPointerMove={continueDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        <GripHorizontal size={15} aria-hidden="true" />
      </div>
      <button
        type="button"
        aria-label="Close tour"
        data-testid="tour-close"
        onClick={() => setConfirmStep(step.id)}
        className="hit-target grid size-7 cursor-pointer place-items-center rounded-[8px] text-text-subtle transition-colors hover:bg-white/5 hover:text-text"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  )

  const cardStyle: CSSProperties = {
    transform: `translate3d(${Math.round(cardX)}px, ${Math.round(cardY)}px, 0)`,
    willChange: reduced || dragging ? undefined : 'transform',
    transition: cardTransition
  }

  const progressBar =
    progress === null ? null : (
      <div className="flex flex-1 items-center gap-1" data-testid="tour-dots" aria-hidden="true">
        {Array.from({ length: progress.total }, (_, i) => {
          const done = i < progress.index
          const current = i === progress.index
          if (current && celebrate) {
            return (
              <span
                key={i}
                className="flex h-1 flex-1 items-center justify-center rounded-full text-accent motion-safe:animate-[tour-pop_260ms_ease-out] motion-reduce:animate-none"
              >
                <Check size={10} strokeWidth={3} />
              </span>
            )
          }
          return (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full ${done || current ? 'bg-accent' : 'bg-white/15'} ${
                current ? 'opacity-100' : ''
              }`}
            />
          )
        })}
      </div>
    )

  const primaryLabel = isCard && step.kind === 'welcome' ? 'Take the 1-minute tour' : isLast ? 'Finish' : 'Next'

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[120]"
      data-testid="tour-overlay"
      aria-live="polite"
      onContextMenu={(event) => event.preventDefault()}
      onAuxClick={(event) => event.preventDefault()}
    >
      {/* 1. One scrim carries the dim, clipped by one shape with the targets cut out. No blur
             anywhere: everything inside a cut-out renders exactly as it does with no tour. The
             tour never yields to an app dialog: the dim and shield stay up until the tour ends. */}
      <Spotlight holes={holes} celebrate={celebrate} reduced={reduced} />

      {/* 2. Full-window click shield (automatic tour): the page behind the dim is inert, so a
             real click anywhere does nothing. The director acts by dispatching events on the
             targets themselves, which hit-testing arrives at regardless of the shield. It is a
             click blocker only: never focusable, never a tab stop, never dismisses on click. */}
      <div
        className="pointer-events-auto absolute inset-0"
        data-testid="tour-shield"
        aria-hidden="true"
        tabIndex={-1}
        onContextMenu={(event) => event.preventDefault()}
        onAuxClick={(event) => event.preventDefault()}
      />

      {/* 3. The director's virtual cursor, gliding between targets (transform only). */}
      {cursor !== undefined && cursor !== null && cursor.visible ? (
        <TourCursor x={cursor.x} y={cursor.y} pressing={cursor.pressing} reduced={reduced} />
      ) : null}

      {isCard ? (
        <CardFrame
          centered
          label={step.title}
          ref={cardRef}
          style={{ width: baseBox.width, ...cardStyle }}
          controls={cardControls}
        >
          {confirming ? (
            <div data-testid="tour-pause-confirm">
              <h2 className="flex items-center justify-center gap-2 text-[17px] font-semibold text-text">
                <span className="inline-block size-2 rounded-full bg-accent" aria-hidden="true" />
                Leave the tour?
              </h2>
              <p className="mx-auto mt-2 max-w-[320px] text-center text-[13.5px] leading-[1.55] text-text-muted">
                Resume later picks up at this step. Ending marks the tour done — you can replay it
                from Settings &gt; About.
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  ref={keepGoingRef}
                  type="button"
                  onClick={() => setConfirmStep(null)}
                  data-testid="tour-keep-going"
                  className="hit-target btn-primary flex-1 cursor-pointer rounded-[10px] px-4 py-2.5 text-[13px] font-semibold"
                >
                  Keep going
                </button>
                <button
                  type="button"
                  onClick={onPause}
                  data-testid="tour-pause"
                  className="hit-target cursor-pointer rounded-[10px] border border-border px-4 py-2.5 text-[13px] font-semibold text-text-muted transition-colors hover:border-accent hover:text-text"
                >
                  Resume later
                </button>
                <button
                  type="button"
                  onClick={onEndTour}
                  data-testid="tour-end"
                  className="hit-target cursor-pointer rounded-[10px] border border-border px-4 py-2.5 text-[13px] font-semibold text-danger transition-colors hover:border-danger hover:text-danger"
                >
                  End tour
                </button>
              </div>
            </div>
          ) : step.kind === 'welcome' ? (
            <div data-testid="tour-welcome">
              <span
                className="relative mx-auto mb-5 grid size-16 place-items-center rounded-[20px] bg-accent/10 ring-1 ring-accent/25 motion-safe:animate-[tour-rise_460ms_cubic-bezier(0.22,1,0.36,1)] motion-safe:[animation-delay:60ms] motion-safe:[animation-fill-mode:both] motion-reduce:animate-none"
                aria-hidden="true"
              >
                <span className="absolute inset-0 rounded-[20px] bg-[radial-gradient(circle,rgba(46,168,255,0.35),transparent_70%)]" />
                <img src={logoMark} alt="" className="relative size-10 rounded-lg" />
              </span>
              <h2 className="text-[22px] font-semibold leading-tight text-text">{step.title}</h2>
              <p className="mx-auto mt-2 max-w-[320px] text-[13.5px] leading-[1.55] text-text-muted">
                {step.body}
              </p>
              <div className="mt-6 flex flex-col items-stretch gap-2">
                <button
                  ref={primaryRef}
                  type="button"
                  disabled={forwarding}
                  onClick={onNext}
                  data-testid="tour-next"
                  aria-busy={forwarding || undefined}
                  className={`hit-target btn-primary rounded-[10px] px-4 py-2.5 text-[13px] font-semibold ${
                    forwarding ? 'cursor-default opacity-60' : 'cursor-pointer'
                  }`}
                >
                  {forwarding ? 'Forwarding...' : primaryLabel}
                </button>
                <button
                  type="button"
                  onClick={onEndTour}
                  data-testid="tour-skip-tour"
                  className="hit-target cursor-pointer rounded-[10px] px-4 py-2 text-[12.5px] text-text-subtle transition-colors hover:text-text"
                >
                  Skip, I&apos;ll explore
                </button>
              </div>
            </div>
          ) : (
            <div data-testid="tour-finish">
              <span
                className="mx-auto mb-5 grid size-14 place-items-center rounded-full bg-accent/15 text-accent ring-1 ring-accent/30 motion-safe:animate-[tour-pop_420ms_cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
                aria-hidden="true"
              >
                <Check size={26} strokeWidth={2.6} />
              </span>
              <h2 className="text-[20px] font-semibold leading-tight text-text">{step.title}</h2>
              <p className="mx-auto mt-2 max-w-[320px] text-[13.5px] leading-[1.55] text-text-muted">
                {step.body}
              </p>
              <div className="mt-4 flex flex-col gap-1.5 text-left">
                {(step.nextSteps ?? []).map((next) => (
                  <button
                    key={next.action}
                    type="button"
                    onClick={() => {
                      if (onFinishStep === undefined) onFinish()
                      else onFinishStep(next.action)
                    }}
                    data-testid="tour-next-step"
                    className="group flex w-full cursor-pointer items-center justify-between rounded-[10px] border border-border/70 bg-surface/60 px-3 py-2 text-[12.5px] text-text-muted transition-colors hover:border-accent/50 hover:text-text"
                  >
                    {next.label}
                    <ChevronRight size={14} className="text-text-subtle group-hover:text-accent" />
                  </button>
                ))}
              </div>
              <p className="mt-4 text-[11.5px] text-text-subtle" data-testid="tour-replay-note">
                Replay anytime in Settings &gt; About.
              </p>
              <button
                ref={primaryRef}
                type="button"
                disabled={forwarding}
                onClick={onFinish}
                data-testid="tour-next"
                aria-busy={forwarding || undefined}
                className={`hit-target btn-primary mt-3 w-full rounded-[10px] px-4 py-2.5 text-[13px] font-semibold ${
                  forwarding ? 'cursor-default opacity-60' : 'cursor-pointer'
                }`}
              >
                {forwarding ? 'Forwarding...' : 'Finish'}
              </button>
            </div>
          )}
        </CardFrame>
      ) : (
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-label={step.title}
          data-testid="tour-card"
          data-side={sheet ? 'sheet' : placement.side}
          data-dragged={dragged ? 'true' : 'false'}
          tabIndex={-1}
          className={`pointer-events-auto absolute left-0 top-0 rounded-[14px] border border-border/80 bg-surface-raised/95 p-4 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/5 ${
            reduced ? '' : 'animate-[tour-fade_200ms_ease-out]'
          }`}
          style={{ width: placement.width, ...cardStyle }}
        >
          {cardControls}
          {sheet || dragged ? null : (
            <span
              // Same tint as the card, so the pointer reads as part of it instead of a lighter patch.
              className="pointer-events-none absolute size-3 rotate-45 border-border/80 bg-surface-raised/92"
              data-testid="tour-arrow"
              aria-hidden="true"
              style={arrowStyle(placement)}
            />
          )}
          {confirming ? (
            <div data-testid="tour-pause-confirm">
              <h2 className="text-[15px] font-semibold text-text">Resume later or end tour?</h2>
              <p className="mt-2 text-[12.5px] leading-[1.55] text-text-muted">
                Resume later picks up at this step. Ending marks the tour done — you can replay it
                from Settings &gt; About.
              </p>
              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  ref={keepGoingRef}
                  type="button"
                  onClick={() => setConfirmStep(null)}
                  data-testid="tour-keep-going"
                  className="hit-target btn-primary cursor-pointer rounded-[9px] px-3 py-1.5 text-[12px] font-semibold"
                >
                  Keep going
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onPause}
                    data-testid="tour-pause"
                    className="hit-target cursor-pointer rounded-[9px] border border-border px-3 py-1.5 text-[12px] text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    Resume later
                  </button>
                  <button
                    type="button"
                    onClick={onEndTour}
                    data-testid="tour-end"
                    className="hit-target cursor-pointer rounded-[9px] border border-border px-3 py-1.5 text-[12px] text-text-muted transition-colors hover:border-danger hover:text-danger"
                  >
                    End tour
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              key={step.id}
              data-testid="tour-body"
              className={
                reduced ? undefined : 'animate-[tour-step-in_260ms_cubic-bezier(0.22,1,0.36,1)]'
              }
            >
              {/* Top row: the step's own icon, its place in the tour, and the segmented bar. */}
              <div className="flex items-center gap-2.5 pr-12">
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-[10px] ring-1 ${
                    celebrate
                      ? 'bg-accent/20 text-accent ring-accent/40'
                      : 'bg-accent/10 text-accent ring-accent/20'
                  }`}
                  aria-hidden="true"
                >
                  {celebrate ? (
                    <Check size={16} strokeWidth={2.8} />
                  ) : (
                    <Icon size={15} strokeWidth={2.1} />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-text-subtle"
                    data-testid="tour-progress"
                  >
                    {progress === null
                      ? step.tour === 'app'
                        ? 'Quick tour'
                        : 'Reader tour'
                      : `Step ${progress.index + 1} of ${progress.total}`}
                  </p>
                  {progressBar}
                </div>
              </div>

              <h2 className="mt-3 text-[17px] font-semibold leading-snug text-text">{step.title}</h2>
              <p className="mt-1.5 text-[13.5px] leading-[1.55] text-text-muted">{step.body}</p>

              {shortcutKeys.length > 0 ? (
                <div className="mt-2.5 flex items-center gap-1.5" data-testid="tour-keycaps">
                  {shortcutKeys.map((key) => (
                    <span
                      key={key}
                      className="rounded-[5px] border border-border bg-surface px-1.5 py-0.5 text-[10.5px] font-medium text-text-muted shadow-[0_1px_0_rgba(255,255,255,0.06)_inset]"
                    >
                      {key}
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="mt-4 flex items-center gap-2">
                {progress !== null && progress.index > 0 ? (
                  <button
                    type="button"
                    onClick={onBack}
                    data-testid="tour-back"
                    className="hit-target cursor-pointer rounded-[9px] px-2.5 py-1.5 text-[12px] text-text-muted transition-colors hover:bg-white/5 hover:text-text"
                  >
                    Back
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onEndTour}
                  data-testid="tour-skip-tour"
                  className="hit-target cursor-pointer text-[11.5px] text-text-subtle transition-colors hover:text-text-muted hover:underline hover:underline-offset-2"
                >
                  Skip tour
                </button>
                {autoplay !== undefined && onToggleAutoplay !== undefined ? (
                  <>
                    <button
                      type="button"
                      data-testid="tour-autoplay"
                      aria-pressed={autoplay}
                      onClick={onToggleAutoplay}
                      className="hit-target cursor-pointer rounded-[9px] border border-border px-2.5 py-1.5 text-[12px] text-text-muted transition-colors hover:border-accent hover:text-text"
                    >
                      Auto-play
                    </button>
                    {autoplay && onTogglePause !== undefined ? (
                      <button
                        type="button"
                        data-testid="tour-autoplay-pause"
                        aria-pressed={paused ?? false}
                        onClick={onTogglePause}
                        className="hit-target cursor-pointer rounded-[9px] px-2.5 py-1.5 text-[12px] text-text-muted transition-colors hover:bg-white/5 hover:text-text"
                      >
                        {paused ? 'Resume' : 'Pause'}
                      </button>
                    ) : null}
                  </>
                ) : null}
                <div className="ml-auto">
                  <button
                    type="button"
                    ref={primaryRef}
                    disabled={forwarding}
                    onClick={onNext}
                    data-testid="tour-next"
                    aria-busy={forwarding || undefined}
                    className={`hit-target btn-primary rounded-[9px] px-3.5 py-1.5 text-[12px] font-semibold ${
                      forwarding ? 'cursor-default opacity-60' : 'cursor-pointer'
                    }`}
                  >
                    {forwarding ? 'Forwarding...' : isLast ? 'Finish' : 'Next'}
                  </button>
                </div>
              </div>

              <div
                className="mt-3 flex items-center gap-1.5 text-[10.5px] text-text-subtle/80"
                data-testid="tour-keys"
              >
                <Keycap>←</Keycap>
                  <Keycap>→</Keycap>
                  <span className="ml-0.5">move</span>
                  <Keycap>Esc</Keycap>
                  <span>leave</span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** The director's virtual cursor: a clear arrow that glides (transform only) and presses. */
function TourCursor({
  x,
  y,
  pressing,
  reduced
}: {
  x: number
  y: number
  pressing: boolean
  reduced: boolean
}): React.JSX.Element {
  return (
    <div
      aria-hidden="true"
      data-testid="tour-cursor"
      className="pointer-events-none absolute left-0 top-0 z-[130]"
      style={{
        transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`,
        transition: reduced ? undefined : 'transform 750ms cubic-bezier(0.22,1,0.36,1)'
      }}
    >
      <svg
        width="26"
        height="26"
        viewBox="0 0 24 24"
        style={{
          transform: `scale(${pressing ? 0.82 : 1})`,
          transition: reduced ? undefined : 'transform 150ms ease-out'
        }}
      >
        <path
          d="M4 2 L20 12 L11 13.5 L15 21 L12.5 22.2 L8.8 14.5 L4 19 Z"
          fill="white"
          stroke="black"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
      {pressing ? (
        <span className="absolute -left-2 -top-2 size-9 rounded-full border-2 border-accent" />
      ) : null}
    </div>
  )
}

interface SpotlightProps {
  holes: readonly Hole[]
  celebrate: boolean
  reduced: boolean
}

/**
 * The dim and the cut-out — one shape for both, and no blur at all.
 *
 * A single scrim carries the dim, and one clip path cuts every hole out of it, so the target (and
 * the element the card asks for) renders exactly as it does with no tour: full brightness, sharp
 * text, sharp edges. `clip-path` does not reliably clip `backdrop-filter` in Chromium, which is
 * why a light scrim blur still softened the target inside its own hole — so there is no blur.
 * The path always has the same command list, so CSS interpolates it between steps.
 */
function Spotlight({ holes, celebrate, reduced }: SpotlightProps): React.JSX.Element {
  const ease = reduced ? undefined : `cubic-bezier(0.22,1,0.36,1)`
  return (
    <>
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundColor: 'rgba(8, 11, 22, 0.68)',
          clipPath: `path("${scrimClip(holes)}")`,
          transition: ease === undefined ? undefined : `clip-path ${MORPH_MS}ms ${ease}`
        }}
        data-testid="tour-scrim"
        aria-hidden="true"
      />
      {holes.map((hole, i) => {
        const primary = i === 0
        // The ring is drawn inside the cut-out edge. On the rail — which touches three window edges —
        // a ring on the edge is only visible on one side and reads as a stray border; inset, all four
        // sides sit on the target itself.
        const inset = RING_INSET
        return (
          <div
            key={`${primary ? 'target' : 'next'}-${i}`}
            className={`pointer-events-none absolute rounded-[inherit] ${
              primary ? 'border-2 border-accent' : 'border border-accent/45'
            }`}
            style={{
              top: hole.top + inset,
              left: hole.left + inset,
              width: Math.max(0, hole.width - inset * 2),
              height: Math.max(0, hole.height - inset * 2),
              borderRadius: Math.max(2, hole.radius - inset),
              boxShadow: !primary
                ? 'none'
                : celebrate
                  ? '0 0 0 3px rgba(46,168,255,0.35), 0 0 40px rgba(46,168,255,0.55)'
                  : '0 0 22px rgba(46,168,255,0.28)',
              transition: reduced ? undefined : `all ${MORPH_MS}ms ${ease}`
            }}
            data-testid={primary ? 'tour-spotlight' : 'tour-spotlight-next'}
            data-celebrate={primary && celebrate ? 'true' : 'false'}
            aria-hidden="true"
          />
        )
      })}
    </>
  )
}

function Keycap({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <span className="rounded-[4px] border border-border/70 bg-surface px-1 py-px text-[9.5px] leading-none text-text-subtle">
      {children}
    </span>
  )
}

/** The arrow sits on the card edge that faces the target, inset from the rounded corners. */
function arrowStyle(placement: CardPlacement): CSSProperties {
  const along = placement.arrow
  if (placement.side === 'bottom') {
    return { top: -7, left: along, borderLeftWidth: 1, borderTopWidth: 1 }
  }
  if (placement.side === 'top') {
    return { bottom: -7, left: along, borderRightWidth: 1, borderBottomWidth: 1 }
  }
  if (placement.side === 'right') {
    return { left: -7, top: along, borderLeftWidth: 1, borderBottomWidth: 1 }
  }
  return { right: -7, top: along, borderRightWidth: 1, borderTopWidth: 1 }
}
