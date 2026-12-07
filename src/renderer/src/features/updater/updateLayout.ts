/**
 * Shared geometry, class strings and store-bound handlers for the update surfaces.
 *
 * Two reasons this lives outside the components. First, the icon and the panel must agree on one
 * square (see `ICON_SIZE`), or the panel's anchor walks away from the icon the user pressed.
 * Second, a component
 * file that also exports helpers breaks Vite's fast refresh
 * (`react-refresh/only-export-components`), so every non-component export lives here instead: the
 * `<X>.tsx` files export components only.
 *
 * Nothing in this module renders. It is constants, pure maths, and small handlers that read the one
 * updater store (FR-ABOUT-05j).
 */

import type { CSSProperties } from 'react'

import { TOP_BAR_PX } from '@shared/config'
import { formatBytes, formatReleaseDate, type IconInsets } from '@shared/updater/policy'
import { SIDEBAR_COLLAPSED_REM, SIDEBAR_EXPANDED_REM } from '@/lib/nav'
import { useUpdaterStore } from '@/store/updater'

/**
 * FR-ABOUT-05f: the icon's edge in CSS pixels, and the one place its size is written.
 *
 * The circle, the progress ring, the download glyph, the drag clamp and the panel anchor all read
 * this constant, and the button publishes it to CSS as `--update-icon-size`, so the class strings
 * carry `var(--update-icon-size)` instead of a size of their own. Owner, 2026-12-05: a 56 px
 * circle (3.5rem) so it reads next to the sidebar, with a ~26 px glyph and a 3 px ring.
 */
export const ICON_SIZE = 56
/** The download glyph inside the circle. */
export const ICON_GLYPH_SIZE = 26
export const ICON_CLASS = 'size-[var(--update-icon-size)]'
export const ICON_GLYPH_CLASS = 'size-[var(--update-icon-glyph)]'

/**
 * The custom properties `ICON_CLASS`/`ICON_GLYPH_CLASS` consume, set on the button from the
 * constants above. One number, one source: a size change here moves the ring, the clamp and the
 * panel anchor with it.
 */
export const ICON_STYLE_VARS: CSSProperties & Record<`--${string}`, string> = {
  '--update-icon-size': `${ICON_SIZE}px`,
  '--update-icon-glyph': `${ICON_GLYPH_SIZE}px`
}

/**
 * FR-ABOUT-05h: the progress ring. 3 px wide and inset far enough that the stroke sits inside the
 * circle instead of clipping on its edge; `ICON_RING_CIRCUMFERENCE` is what the dash maths uses.
 */
export const ICON_RING_STROKE = 3
export const ICON_RING_INSET = 4
export const ICON_RING_RADIUS = ICON_SIZE / 2 - ICON_RING_INSET
export const ICON_RING_CIRCUMFERENCE = 2 * Math.PI * ICON_RING_RADIUS

export interface Viewport {
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

/** A CSS `left`/`top` pair, kept separate from a pointer `Point` so the two cannot be confused. */
export interface Placement {
  left: number
  top: number
}

/** A dev build can render before the window is measured; the icon must still land in a real place. */
export const FALLBACK_VIEWPORT: Viewport = { width: 1280, height: 800 }

/**
 * The one viewport reader for both surfaces: no window (a pre-DOM render) and a zero-sized window
 * (minimised on some platforms) are both the fallback, because the maths would otherwise place an
 * absolutely-positioned surface at 0,0.
 */
export function readViewport(): Viewport {
  if (typeof window === 'undefined') return FALLBACK_VIEWPORT
  const width = window.innerWidth
  const height = window.innerHeight
  if (!(width > 0) || !(height > 0)) return FALLBACK_VIEWPORT
  return { width, height }
}

/** 1rem is 16 CSS px here; the sidebar widths are declared in rem. */
const REM_PX = 16

/**
 * FR-ABOUT-05f: the strips the icon must stay out of. The caption strip is across the top (the
 * window controls live there) and the sidebar is the clickable rail on the left; reserving it
 * keeps a dropped icon from sitting under a nav row. Both surfaces compute their icon point
 * through this one function, so the panel can never anchor to a different place than the button.
 */
export function iconInsets(sidebarCollapsed: boolean): IconInsets {
  const sidebar = sidebarCollapsed ? SIDEBAR_COLLAPSED_REM : SIDEBAR_EXPANDED_REM
  return { top: TOP_BAR_PX, left: parseFloat(sidebar) * REM_PX }
}

/** Gap between the icon and the panel (FR-ABOUT-05h). */
export const PANEL_GAP = 12

/** The margin the panel keeps from every viewport edge, wherever the icon sits. */
export const EDGE_MARGIN = 12

/** FR-ABOUT-05h: a narrow window still gets a usable panel instead of a clipped one. */
export const PANEL_WIDTH = 360

/** Used for the first paint, before the ref has reported the panel's real height. */
export const ESTIMATED_PANEL_HEIGHT = 320

/** Primary action shell, shared by the panel and the card. */
export const PRIMARY_BUTTON =
  'hit-target btn-primary cursor-pointer rounded-pill px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90'

/** Secondary action shell at the panel's denser type size. */
export const SECONDARY_BUTTON =
  'hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text'

/** Secondary action shell at the card's roomier type size; the two surfaces are not the same density. */
export const CARD_SECONDARY_BUTTON =
  'hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-sm text-text-muted transition-colors hover:border-accent hover:text-text'

/**
 * Where the panel sits: anchored to the icon, on the side with more room, and flipped when that
 * side cannot fit it. There is no edge to consult any more (FR-ABOUT-05f), so the decision is
 * pure geometry against the icon's current point; the result is clamped so the panel always
 * stays inside the viewport with one margin (`EDGE_MARGIN`).
 */
export function panelPosition(
  icon: Point,
  viewport: Viewport,
  panel: { width: number; height: number }
): Placement {
  const spaceRight = viewport.width - (icon.x + ICON_SIZE)
  const spaceLeft = icon.x
  const spaceBelow = viewport.height - (icon.y + ICON_SIZE)
  const spaceAbove = icon.y

  // Prefer the roomier side; if neither fits, the roomier one still wins and the clamp below
  // slides the panel back inside.
  const right = spaceRight >= spaceLeft
  const below = spaceBelow >= spaceAbove
  const left = right ? icon.x + ICON_SIZE + PANEL_GAP : icon.x - PANEL_GAP - panel.width
  const top = below
    ? icon.y + ICON_SIZE + PANEL_GAP
    : icon.y - PANEL_GAP - panel.height

  const maxLeft = Math.max(EDGE_MARGIN, viewport.width - panel.width - EDGE_MARGIN)
  const maxTop = Math.max(EDGE_MARGIN, viewport.height - panel.height - EDGE_MARGIN)
  return {
    left: Math.min(Math.max(left, EDGE_MARGIN), maxLeft),
    top: Math.min(Math.max(top, EDGE_MARGIN), maxTop)
  }
}

/**
 * Whether a press must dismiss the panel. A press inside the panel is the panel's own; a press on
 * the icon is left to `togglePanel()` in the button, which flips the panel correctly in both
 * directions. The icon is not this component's element, so it is recognised by its known rect
 * rather than by an attribute the panel is not allowed to add (FR-ABOUT-05f).
 */
export function pressOutsidePanel(point: Point, insidePanel: boolean, icon: Point): boolean {
  if (insidePanel) return false
  const insideIcon =
    point.x >= icon.x &&
    point.x <= icon.x + ICON_SIZE &&
    point.y >= icon.y &&
    point.y <= icon.y + ICON_SIZE
  return !insideIcon
}

/** Escape is the panel's and the card's own dismissal key; exported so the node suite can drive it. */
export function onEscapeKeyDown(event: { key: string }, close: () => void): boolean {
  if (event.key !== 'Escape') return false
  close()
  return true
}

/** The exact warning copy, so the count and the promise never drift from the screen. */
export function restartWarningText(downloadsInProgress: number): string {
  const n = downloadsInProgress
  return `${n} download${n === 1 ? '' : 's'} in progress — ${n === 1 ? 'it will' : "they'll"} resume after the restart.`
}

/**
 * FR-ABOUT-05i: "Last checked" is shown in the user's own locale and time zone. The timestamp is
 * stored as ISO (UTC) everywhere else; this is the only place it becomes words.
 */
const CHECKED_AT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function lastCheckedText(iso: string | null): string {
  if (iso === null) return 'Never'
  const time = Date.parse(iso)
  return Number.isNaN(time) ? 'Never' : CHECKED_AT.format(time)
}

/**
 * The warning box only makes sense while there is something to warn about. `restartWarned` is
 * sticky, so a download that finishes while the confirmation is up must fall back to the plain
 * Restart button instead of saying "0 downloads in progress" (FR-ABOUT-05h).
 */
export function restartWarningVisible(
  restartWarned: boolean,
  downloadsInProgress: number
): boolean {
  return restartWarned && downloadsInProgress > 0
}

/**
 * One release's header lines, shared by the panel and the launch card so the arrow, date and size
 * cannot drift between the two surfaces (FR-ABOUT-05h). A blank running version shows only the new
 * one; a missing date or size drops out of the `·`-joined line.
 */
export interface ReleaseHeader {
  versionLine: string
  meta: string
}

export interface ReleaseHeaderInput {
  version: string
  currentVersion: string
  publishedAt: string | null
  sizeBytes: number | null
}

export function releaseHeader(release: ReleaseHeaderInput): ReleaseHeader {
  const currentVersion = release.currentVersion.trim()
  const versionLine =
    currentVersion === '' ? `v${release.version}` : `v${currentVersion} → v${release.version}`
  const meta = [formatReleaseDate(release.publishedAt), formatBytes(release.sizeBytes)]
    .filter((part) => part !== '')
    .join(' · ')
  return { versionLine, meta }
}

/**
 * The next focusable index in a wrapping tab loop. `count === 0` has nowhere to go and returns 0;
 * otherwise Tab (`1`) and Shift+Tab (`-1`) wrap from the last to the first and back.
 */
export function nextFocusIndex(direction: 1 | -1, index: number, count: number): number {
  if (count <= 0) return 0
  return (index + direction + count) % count
}

export type RestartPress = 'warned' | 'restarted' | 'blocked'

/**
 * FR-ABOUT-05h: Restart must not interrupt chapters that are still downloading. The first press
 * explains what will happen and does not restart; the confirmed press forces the store's own guard,
 * so "Restart anyway" actually restarts instead of being swallowed (the final stage owns the real
 * relaunch).
 */
export function pressRestart(input: { warned: boolean; warn: () => void }): RestartPress {
  const store = useUpdaterStore.getState()
  if (store.downloadsInProgress > 0 && !input.warned) {
    input.warn()
    return 'warned'
  }
  return store.restart(input.warned) ? 'restarted' : 'blocked'
}

export interface CardActions {
  download(): void
  later(): void
  skip(): void
}

/**
 * The launch card's handlers (FR-ABOUT-05n/05o). The component binds this one object and the suite
 * drives the same object, so the test proves the wiring rather than a copy of it.
 */
export function cardActions(): CardActions {
  const store = useUpdaterStore.getState()
  return {
    // Starting the download is the answer to the card, so it gets out of the way; the appearance
    // itself was already counted (see `recordCardShow`).
    download: () => {
      store.download()
      store.closeCard()
    },
    // The card's Later is NOT the icon's Later: it closes the card and counts the dismissal, while
    // the icon keeps offering the update (FR-ABOUT-05o).
    later: () => store.dismissCard(),
    skip: () => store.skipThisVersion()
  }
}

export interface PanelActions {
  download(): void
  cancel(): void
  retry(): void
  later(): void
  skip(): void
}

/** The panel's instant handlers; Restart is not here because it needs the half-confirmed press. */
export function panelActions(): PanelActions {
  const store = useUpdaterStore.getState()
  return {
    download: () => store.download(),
    cancel: () => store.cancelDownload(),
    retry: () => store.retry(),
    later: () => store.later(),
    skip: () => store.skipThisVersion()
  }
}

/**
 * FR-ABOUT-05o: count the show when the card actually appears. `openCard` records it up front; this
 * covers a card that appeared without one, and the version check makes a re-render of the same
 * appearance a no-op so one appearance never spends both shows.
 */
export function recordCardShow(): void {
  const store = useUpdaterStore.getState()
  const version = store.release?.version
  if (version === undefined) return
  if (store.lastCardShownVersion !== version) store.markCardShown()
}
