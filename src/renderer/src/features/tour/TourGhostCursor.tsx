/**
 * The tour's "show, don't tell" beat (FR-UI-09): a ghost cursor glides to the highlighted
 * control, presses it and fades out. Purely decorative — it never captures the pointer, it
 * stops on its own, and it is not rendered at all under reduced motion.
 *
 * Placement comes from the same `[data-tour]` rect the spotlight uses, so the demo and the
 * cut-out can never disagree. Every phase is a CSS keyframe on `transform`/`opacity`: a hidden
 * or occluded window throttles timers and requestAnimationFrame, and a JS-driven beat would
 * freeze or jump there. The animation ends on its own, and `onAnimationEnd` unmounts the cursor.
 */

import { useState, type CSSProperties } from 'react'

const START_OFFSET = { x: 110, y: 88 }
/** Glide, then the press with its ripple, then the fade out. Mirrors the keyframes in index.css. */
const BEAT_MS = 1150

export interface TourGhostCursorProps {
  /** The step's anchor; the cursor lands on its centre. */
  anchor: string
  /** Play on this step. The overlay decides once-per-step. */
  play: boolean
  reducedMotion: boolean
}

interface Point {
  x: number
  y: number
}

function anchorCentre(anchor: string): Point | null {
  if (typeof document === 'undefined') return null
  const el = document.querySelector(`[data-tour="${anchor}"]`)
  if (el === null) return null
  const rect = el.getBoundingClientRect()
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

export function TourGhostCursor({
  anchor,
  play,
  reducedMotion
}: TourGhostCursorProps): React.JSX.Element | null {
  const [done, setDone] = useState(false)
  const target = play && !reducedMotion && !done ? anchorCentre(anchor) : null
  if (target === null) return null

  const origin = { x: target.x - START_OFFSET.x, y: target.y - START_OFFSET.y }
  const style = {
    left: origin.x,
    top: origin.y,
    // Read by the glide keyframe, so the distance stays a layout detail rather than a constant.
    '--ghost-dx': `${START_OFFSET.x}px`,
    '--ghost-dy': `${START_OFFSET.y}px`,
    animation: `tour-ghost-path ${BEAT_MS}ms cubic-bezier(0.22,1,0.36,1) both`
  } as CSSProperties

  return (
    <div
      className="pointer-events-none absolute z-[130]"
      data-testid="tour-ghost-cursor"
      aria-hidden="true"
      style={style}
      onAnimationEnd={() => setDone(true)}
    >
      <div
        className="relative"
        style={{ animation: 'tour-ghost-press 260ms ease-out 620ms 1 both' }}
      >
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
          <path
            d="M4 2.5 L4 17 L8.2 13.2 L10.8 19.2 L13.6 17.9 L11 12 L16.4 11.6 Z"
            fill="white"
            stroke="black"
            strokeOpacity="0.55"
            strokeWidth="1.1"
          />
        </svg>
        <span
          className="absolute -left-4 -top-4 size-10 rounded-full border-2 border-accent"
          style={{ animation: 'tour-ghost-ripple 340ms ease-out 620ms 1 both' }}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}
