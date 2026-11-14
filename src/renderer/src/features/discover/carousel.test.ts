import { describe, expect, it } from 'vitest'

import {
  HERO_MAX_TITLES,
  HERO_RADIUS,
  heroScale,
  heroTitles,
  isHeroVisible,
  wrapOffset
} from './carousel'

describe('hero carousel maths', () => {
  it('wraps the last titles to the near side instead of a far-side jump', () => {
    // Twelve titles, first centred: positions 11 and 1 are the two neighbours.
    expect(wrapOffset(0, 0, 12)).toBe(0)
    expect(wrapOffset(1, 0, 12)).toBe(1)
    expect(wrapOffset(11, 0, 12)).toBe(-1)
    // The exactly-opposite card is invisible, so the tie may fall either way.
    expect(Math.abs(wrapOffset(6, 0, 12))).toBe(6)
  })

  it('moves every visible offset by at most one card per step', () => {
    const count = 12
    for (let index = 0; index < count; index += 1) {
      const next = (index + 1) % count
      for (let position = 0; position < count; position += 1) {
        const before = wrapOffset(position, index, count)
        const after = wrapOffset(position, next, count)
        if (Math.abs(before) > HERO_RADIUS + 1 || Math.abs(after) > HERO_RADIUS + 1) continue
        expect(Math.abs(after - before)).toBeLessThanOrEqual(1)
      }
    }
  })

  it('keeps offsets inside half the list', () => {
    for (let position = 0; position < 12; position += 1) {
      const offset = wrapOffset(position, 3, 12)
      expect(offset).toBeGreaterThanOrEqual(-6)
      expect(offset).toBeLessThanOrEqual(6)
    }
  })

  it('scales the centre to 115 % and shows about seven cards', () => {
    expect(heroScale(0)).toBeCloseTo(1.15)
    expect(heroScale(1)).toBeCloseTo(1)
    expect(isHeroVisible(HERO_RADIUS)).toBe(true)
    expect(isHeroVisible(HERO_RADIUS + 1)).toBe(false)
    expect(2 * HERO_RADIUS + 1).toBe(7)
  })

  it('caps the hero at twelve titles', () => {
    const titles = Array.from({ length: 20 }, (_, index) => index)
    expect(heroTitles(titles)).toHaveLength(HERO_MAX_TITLES)
    expect(heroTitles(titles)[0]).toBe(0)
  })
})
