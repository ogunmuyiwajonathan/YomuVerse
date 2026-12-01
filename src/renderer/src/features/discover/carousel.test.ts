import { describe, expect, it } from 'vitest'

import {
  HERO_MOUNT_RADIUS,
  HERO_SCALES,
  HERO_SIZE,
  HERO_DRAG_CLICK_WINDOW_MS,
  HERO_VISIBLE_RADIUS,
  HERO_MAX_STEPS_PER_MS,
  heroClickSuppressed,
  heroDragVelocity,
  heroDepthRank,
  heroFlingDone,
  heroFlingFrame,
  heroIndex,
  heroOpacity,
  heroOpacityAt,
  heroRotateY,
  heroScale,
  heroScaleAt,
  heroSnapTarget,
  heroTranslateZ,
  heroTitles,
  heroWindow,
  isHeroMounted,
  isHeroVisible,
  visibleRadius,
  wrapOffset
} from './carousel'
import { scoreOutOfTen, scoreOutOfTenLabel } from '@/lib/score'

describe('hero carousel maths', () => {
  it('wraps the active index in both directions', () => {
    expect(heroIndex(0, 20)).toBe(0)
    expect(heroIndex(19, 20)).toBe(19)
    expect(heroIndex(20, 20)).toBe(0)
    expect(heroIndex(-1, 20)).toBe(19)
    expect(heroIndex(-21, 20)).toBe(19)
    expect(heroIndex(41, 20)).toBe(1)
    expect(heroIndex(5, 0)).toBe(0)
  })

  it('puts the wrapped neighbour on the short side of the loop', () => {
    // The first title is centred: the last one is one step to its left, not nineteen to its right.
    expect(wrapOffset(19, 0, 20)).toBe(-1)
    expect(wrapOffset(0, 19, 20)).toBe(1)
    expect(wrapOffset(0, 0, 20)).toBe(0)
    expect(wrapOffset(5, 0, 20)).toBe(5)
    expect(wrapOffset(15, 0, 20)).toBe(-5)
    expect(wrapOffset(0, 0, 0)).toBe(0)
  })

  it('uses the 115 % centre and the ladder outward', () => {
    expect(HERO_SCALES[0]).toBeCloseTo(1.15)
    expect(heroScale(0)).toBeCloseTo(1.15)
    expect(heroScale(1)).toBeCloseTo(1)
    expect(heroScale(2)).toBeCloseTo(0.9)
    expect(heroScale(3)).toBeCloseTo(0.8)
    expect(heroScale(4)).toBeCloseTo(0.7)
    expect(heroScale(-4)).toBeCloseTo(0.7)
    // The ladder stops at its last rung rather than shrinking forever.
    expect(heroScale(9)).toBeCloseTo(0.7)
    expect(heroOpacity(0)).toBe(1)
    expect(heroOpacity(3)).toBeLessThan(1)
    expect(heroOpacity(HERO_MOUNT_RADIUS)).toBe(0)
  })

  it('shows seven cards at the content width, more when wider and fewer when narrow', () => {
    // 960 px content width minus the page padding is the reference the owner measured.
    expect(HERO_VISIBLE_RADIUS).toBe(3)
    expect(visibleRadius(912)).toBe(3)
    expect(visibleRadius(1080)).toBe(4)
    expect(visibleRadius(1440)).toBe(4)
    expect(visibleRadius(700)).toBe(2)
    expect(visibleRadius(420)).toBe(1)
    expect(isHeroVisible(3, 3)).toBe(true)
    expect(isHeroVisible(4, 3)).toBe(false)
  })

  it('mounts nine elements whatever the loop length', () => {
    const window = heroWindow(0, 20)
    expect(window).toHaveLength(HERO_MOUNT_RADIUS * 2 + 1)
    expect(new Set(window).size).toBe(9)
    expect(window).toContain(0)
    expect(isHeroMounted(4)).toBe(true)
    expect(isHeroMounted(5)).toBe(false)
  })

  it('never repeats a position when the list is shorter than the window', () => {
    expect(heroWindow(0, 5)).toEqual([1, 2, 3, 4, 0])
    expect(new Set(heroWindow(3, 5)).size).toBe(5)
    expect(heroWindow(0, 0)).toEqual([])
  })

  it('walks the whole loop without gaps or repeats', () => {
    for (let active = 0; active < 20; active += 1) {
      const window = heroWindow(active, 20)
      const offsets = window.map((position) => wrapOffset(position, heroIndex(active, 20), 20))
      expect(new Set(offsets).size).toBe(window.length)
      // The window is always the four positions either side of the centre.
      expect(Math.max(...offsets.map(Math.abs))).toBeLessThanOrEqual(HERO_MOUNT_RADIUS)
    }
  })

  it('keeps at most twenty titles', () => {
    const titles = Array.from({ length: 40 }, (_, index) => index)
    expect(HERO_SIZE).toBe(20)
    expect(heroTitles(titles)).toHaveLength(HERO_SIZE)
    expect(heroTitles(titles)[0]).toBe(0)
    expect(heroTitles(titles).at(-1)).toBe(19)
    expect(heroTitles(titles.slice(0, 3))).toHaveLength(3)
  })
})

describe('continuous coverflow interpolation', () => {
  it('interpolates scale between ladder steps instead of jumping', () => {
    expect(heroScaleAt(0)).toBeCloseTo(1.15)
    expect(heroScaleAt(0.5)).toBeCloseTo(1.075)
    expect(heroScaleAt(1)).toBeCloseTo(1)
    expect(heroScaleAt(9)).toBeCloseTo(HERO_SCALES[HERO_SCALES.length - 1]!)
  })

  it('fades and turns cards smoothly across the wheel', () => {
    expect(heroOpacityAt(2.5)).toBeCloseTo(0.95)
    expect(heroOpacityAt(3.5)).toBeCloseTo(0.45)
    expect(heroOpacityAt(4)).toBe(0)
    expect(heroRotateY(-2)).toBe(28)
    expect(heroRotateY(2)).toBe(-28)
    expect(heroTranslateZ(2)).toBe(-72)
  })

  it('wraps a fractional position the same way it wraps an index', () => {
    expect(wrapOffset(0, -0.25, 5)).toBeCloseTo(0.25)
    expect(wrapOffset(4, 0.25, 5)).toBeCloseTo(-1.25)
  })
})

describe('coverflow depth order', () => {
  it('always ranks the nearest card highest, with integer, unique levels', () => {
    expect(heroDepthRank([0, 1, -1, 2, -2])).toEqual([5, 4, 3, 2, 1])
    const fractional = heroDepthRank([0.5, -0.5, 1.25, -1.25])
    expect(fractional.every(Number.isInteger)).toBe(true)
    expect(new Set(fractional).size).toBe(fractional.length)
    expect(Math.max(...fractional)).toBe(fractional[0])
  })

  it('never leaves the centre below a card behind it during a drag', () => {
    const offsets = [-3, -2, -1, 0.25, 1.25, 2.25, 3.25]
    const ranks = heroDepthRank(offsets)
    const centre = ranks[3]!
    expect(centre).toBe(Math.max(...ranks))
    expect(ranks[2]!).toBeGreaterThan(ranks[1]!)
    expect(ranks[4]!).toBeGreaterThan(ranks[5]!)
  })
})

describe('coverflow flick maths', () => {
  it('turns pointer speed into steps and caps a violent swipe', () => {
    expect(heroDragVelocity(-20, 32)).toBeCloseTo(20 / 32 / 128)
    expect(heroDragVelocity(20, 32)).toBeCloseTo(-20 / 32 / 128)
    expect(heroDragVelocity(-10000, 16)).toBe(HERO_MAX_STEPS_PER_MS)
    expect(heroDragVelocity(10000, 16)).toBe(-HERO_MAX_STEPS_PER_MS)
    expect(heroDragVelocity(-40, 0)).toBe(0)
  })

  it('coasts forward and loses speed on every frame', () => {
    const first = heroFlingFrame(2, 0.01, 16)
    expect(first.position).toBeGreaterThan(2)
    expect(first.velocity).toBeLessThan(0.01)
    const second = heroFlingFrame(first.position, first.velocity, 16)
    expect(second.position).toBeGreaterThan(first.position)
    expect(second.velocity).toBeLessThan(first.velocity)
  })

  it('does not teleport after a stalled frame, and finishes below the threshold', () => {
    const stalled = heroFlingFrame(1, 0.01, 5000)
    // One capped frame, not the whole five seconds: a stall must not teleport the wheel.
    expect(stalled.position - 1).toBeLessThan(1)
    expect(heroFlingDone(0)).toBe(true)
    expect(heroFlingDone(0.01)).toBe(false)
  })

  it('always locks onto a whole card', () => {
    expect(heroSnapTarget(1.5625)).toBe(2)
    expect(heroSnapTarget(1.49)).toBe(1)
    expect(heroSnapTarget(-0.6)).toBe(-1)
  })

  it('swallows only the click born of the drag, then lets taps through again', () => {
    const until = 1000 + HERO_DRAG_CLICK_WINDOW_MS
    expect(heroClickSuppressed(1010, until)).toBe(true)
    expect(heroClickSuppressed(until, until)).toBe(false)
    expect(heroClickSuppressed(until + 1, until)).toBe(false)
    expect(heroClickSuppressed(500, 0)).toBe(false)
  })
})

describe('score out of ten', () => {
  it('shows AniList’s 0–100 score as x.y and nothing when there is no score', () => {
    expect(scoreOutOfTen(79)).toBe('7.9')
    expect(scoreOutOfTen(100)).toBe('10.0')
    expect(scoreOutOfTen(61)).toBe('6.1')
    expect(scoreOutOfTen(null)).toBeNull()
    expect(scoreOutOfTen(0)).toBeNull()
    expect(scoreOutOfTen(Number.NaN)).toBeNull()
    expect(scoreOutOfTenLabel(79)).toBe('7.9 / 10')
    expect(scoreOutOfTenLabel(null)).toBeNull()
  })
})
