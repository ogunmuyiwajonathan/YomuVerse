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
