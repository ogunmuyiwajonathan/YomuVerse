/**
 * Hero carousel maths — pure so the wrap, scale and visible window can be tested without a DOM.
 */

/** At most twelve featured titles; more than that is a row, not a hero. */
export const HERO_MAX_TITLES = 12

/** The centre card is 115 % of a normal card; each step away loses 15 %. */
export const HERO_CENTRE_SCALE = 1.15
export const HERO_SCALE_STEP = 0.15

/** Three cards either side of the centre: about seven visible at once. */
export const HERO_RADIUS = 3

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
  return Math.max(0.55, HERO_CENTRE_SCALE - Math.abs(distance) * HERO_SCALE_STEP)
}

export function isHeroVisible(distance: number): boolean {
  return Math.abs(distance) <= HERO_RADIUS
}

export function heroTitles<T>(titles: readonly T[]): readonly T[] {
  return titles.slice(0, HERO_MAX_TITLES)
}
