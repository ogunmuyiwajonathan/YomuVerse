/**
 * Hero carousel maths — pure so the wrap, the scale ladder and the mounted window can be tested
 * without a DOM.
 *
 * The carousel is a loop over the same titles in both directions, so there is no first or last
 * card: `wrapOffset` chooses the nearest copy of the list, and only a fixed window of that loop is
 * mounted at all (owner, 2026-11-15). Nothing here auto-advances.
 */
import { HERO_SIZE } from '@shared/discover/catalogue'

export { HERO_SIZE }

/**
 * The scale ladder, going outward from the centre: the active card at 115 %, then 100, 90, 80 and
 * 70 %. The last step is the card that is fading out, so seven cards read as fully present.
 */
export const HERO_SCALES = [1.15, 1, 0.9, 0.8, 0.7] as const

/** Fully visible cards: the centre and three each side — seven at the 960 px content width. */
export const HERO_VISIBLE_RADIUS = 3

/** Mounted cards: the centre and four each side, nine elements, whatever the width. */
export const HERO_MOUNT_RADIUS = 4

/** Card size and the distance between centres; the overlap is what makes the row read as a deck. */
export const HERO_CARD_PX = 176
export const HERO_STEP_PX = 128

/** The wrap: `active` may run past the ends forever, and the index never leaves 0…count-1. */
export function heroIndex(active: number, count: number): number {
  if (count <= 0) return 0
  return ((active % count) + count) % count
}

/**
 * The offset of `position` from `index`, choosing the nearest copy of the list. That is what
 * makes the loop seamless: the last title sits at -1 when the first one is centred, so every
 * offset moves by at most one when the carousel advances.
 */
export function wrapOffset(position: number, index: number, count: number): number {
  if (count <= 0) return 0
  const raw = position - index
  return raw - count * Math.round(raw / count)
}

export function heroScale(distance: number): number {
  const step = Math.min(Math.abs(distance), HERO_SCALES.length - 1)
  return HERO_SCALES[step]
}

/** Continuous version of the ladder: a fractional offset lands between two steps, not on one. */
export function heroScaleAt(distance: number): number {
  const d = Math.abs(distance)
  const low = Math.min(Math.floor(d), HERO_SCALES.length - 1)
  const high = Math.min(low + 1, HERO_SCALES.length - 1)
  const t = low === high ? 0 : d - low
  return HERO_SCALES[low]! + (HERO_SCALES[high]! - HERO_SCALES[low]!) * t
}

/** Opacity fades continuously from the third card to the fifth. */
export function heroOpacityAt(distance: number): number {
  const d = Math.abs(distance)
  if (d <= 2) return 1
  if (d < 3) return 1 - (d - 2) * 0.1
  if (d < 4) return 0.9 * (4 - d)
  return 0
}

/** The coverflow turn: left cards face right, right cards face left. */
export function heroRotateY(distance: number): number {
  return -Math.max(-4, Math.min(4, distance)) * 14
}

/** Side cards sit slightly back, which is what gives the wheel its depth. */
export function heroTranslateZ(distance: number): number {
  return -Math.min(Math.abs(distance), 4) * 36
}

/**
 * The wheel is thrown by the pointer, so the flick physics is pixels-per-millisecond turned into
 * carousel steps per millisecond. The cap keeps one violent swipe from crossing half the shelf.
 */
export const HERO_MAX_STEPS_PER_MS = 0.012

/** How fast a flick loses speed: one time constant, in milliseconds. */
export const HERO_FLING_TAU_MS = 200

/** Below this the fling is over and the wheel locks onto a card. */
export const HERO_FLING_MIN_STEPS_PER_MS = 0.0004

/** A frame longer than this is a stall (a hidden window, a GC pause), not a frame. */
export const HERO_FLING_MAX_FRAME_MS = 32

/** Pointer movement over time, as carousel steps per millisecond, capped both ways. */
export function heroDragVelocity(dxPx: number, dtMs: number): number {
  if (dtMs <= 0) return 0
  const velocity = -dxPx / dtMs / HERO_STEP_PX
  return Math.max(-HERO_MAX_STEPS_PER_MS, Math.min(HERO_MAX_STEPS_PER_MS, velocity))
}

/** One frame of the fling: advance the position, then decay the velocity. */
export function heroFlingFrame(
  position: number,
  velocity: number,
  dtMs: number
): { position: number; velocity: number } {
  const dt = Math.min(Math.max(0, dtMs), HERO_FLING_MAX_FRAME_MS)
  const next = velocity * Math.exp(-dt / HERO_FLING_TAU_MS)
  return { position: position + next * dt, velocity: next }
}

export function heroFlingDone(velocity: number): boolean {
  return Math.abs(velocity) < HERO_FLING_MIN_STEPS_PER_MS
}

/** Every fling ends on a card: the wheel never comes to rest between two titles. */
export function heroSnapTarget(position: number): number {
  return Math.round(position)
}

/**
 * CSS `z-index` takes integers only: `20 - 1.5` is invalid, so the browser drops it and paints by
 * DOM order instead — a back card can then cover the active one. Ranking the mounted cards by
 * distance gives a strict, integer depth order that survives fractional drag positions.
 */
export function heroDepthRank(offsets: readonly number[]): readonly number[] {
  const ranked = offsets
    .map((offset, index) => ({ index, distance: Math.abs(offset) }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
  const ranks = new Array<number>(offsets.length)
  ranked.forEach((entry, rank) => {
    ranks[entry.index] = offsets.length - rank
  })
  return ranks
}

/**
 * A browser can deliver the click that belongs to a drag slightly after pointerup. A zero-delay
 * timer is too eager: the wheel would treat that click as a tap on the card under the pointer and
 * jump to it. This short window swallows only the click born of the same gesture.
 */
export const HERO_DRAG_CLICK_WINDOW_MS = 350

export function heroClickSuppressed(now: number, until: number): boolean {
  return until > 0 && now < until
}

/**
 * Front-to-back order for the mounted deck, as indices into the given cards. CSS z-index accepts
 * integers only, so a fractional distance cannot be used directly (`20 - 1.5` is invalid and the
 * browser falls back to DOM order, letting a back card paint over the current one). Ranking the
 * cards by distance first keeps the stack physical at every point of a drag, with no ties.
 */
export function heroDepthOrder(
  cards: readonly { readonly offset: number }[]
): readonly number[] {
  return cards
    .map((card, index) => ({ index, offset: card.offset }))
    .sort(
      (a, b) =>
        Math.abs(a.offset) - Math.abs(b.offset) || a.offset - b.offset || a.index - b.index
    )
    .map((card) => card.index)
}

/** The outermost card of the ladder melts into the page; everything inside it is solid. */
export function heroOpacity(distance: number): number {
  const d = Math.abs(distance)
  if (d <= 2) return 1
  if (d === 3) return 0.9
  return 0
}

/**
 * Seven cards at the reference content width, more on a wider window and fewer on a narrow one
 * (owner, 2026-11-15). Measured, not guessed: the section is 912 px inside the 960 px content
 * width, where three steps fit either side of a 115 % centre card.
 */
export function visibleRadius(width: number): number {
  if (width >= 1080) return HERO_MOUNT_RADIUS
  if (width >= 820) return 3
  if (width >= 560) return 2
  return 1
}

export function isHeroVisible(distance: number, radius: number = HERO_VISIBLE_RADIUS): boolean {
  return Math.abs(distance) <= radius
}

/** Mounted means rendered: covers only exist for these, so nothing decodes off-screen. */
export function isHeroMounted(distance: number): boolean {
  return Math.abs(distance) <= HERO_MOUNT_RADIUS
}

/**
 * The positions to render, in view order: the active card and {@link HERO_MOUNT_RADIUS} each side,
 * wrapped. Nine elements, or fewer when the list is shorter than the window — never a duplicate.
 */
export function heroWindow(active: number, count: number): number[] {
  if (count <= 0) return []
  const size = Math.min(count, HERO_MOUNT_RADIUS * 2 + 1)
  const start = heroIndex(active, count) - HERO_MOUNT_RADIUS
  const positions: number[] = []
  for (let i = 0; i < size; i += 1) {
    const position = (((start + i) % count) + count) % count
    if (!positions.includes(position)) positions.push(position)
  }
  return positions
}

export function heroTitles<T>(titles: readonly T[]): readonly T[] {
  return titles.slice(0, HERO_SIZE)
}
