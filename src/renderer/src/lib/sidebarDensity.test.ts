import { describe, expect, it } from 'vitest'

import {
  NAV_PADDING_PX,
  SIDEBAR_DENSITIES,
  chooseSidebarDensity,
  sidebarContentHeight,
  sidebarScrolls,
} from './sidebarDensity'

/** The rail without Novels: 11 rows in 3 groups, measured at 1280 x 720 on 2026-11-18. */
const WITHOUT_NOVELS = { rows: 11, groups: 3 }
/** Novels adds a fourth group with one row, which is what overflowed. */
const WITH_NOVELS = { rows: 12, groups: 4 }
/** The nav's client height at 1280 x 720 (720 minus the 64 px header and the footer block). */
const NAV_720 = 595

const roomy = SIDEBAR_DENSITIES[0]
const tightest = SIDEBAR_DENSITIES[2]

describe('sidebarContentHeight', () => {
  it('reproduces the rail as measured: 574 px without Novels', () => {
    expect(sidebarContentHeight(WITHOUT_NOVELS.rows, WITHOUT_NOVELS.groups, roomy)).toBe(574)
  })

  it('reproduces the overflow Novels caused: 643 px in a 595 px nav', () => {
    expect(sidebarContentHeight(WITH_NOVELS.rows, WITH_NOVELS.groups, roomy)).toBe(643)
  })

  it('charges each divider its margin and its 1 px rule', () => {
    // Four rows in two groups: 4*44 + 3*4 gaps + (2*8+1) divider + 4 gap + 8 padding.
    expect(sidebarContentHeight(4, 2, roomy)).toBe(4 * 44 + 3 * 4 + 17 + 4 + NAV_PADDING_PX)
  })

  it('has no divider charge for a single group', () => {
    expect(sidebarContentHeight(3, 1, roomy)).toBe(3 * 44 + 2 * 4 + NAV_PADDING_PX)
  })

  it('is just the padding when there is nothing to draw', () => {
    expect(sidebarContentHeight(0, 0, roomy)).toBe(NAV_PADDING_PX)
  })
})

describe('chooseSidebarDensity', () => {
  it('keeps the shipped 44 px rows when they fit', () => {
    expect(chooseSidebarDensity(WITHOUT_NOVELS.rows, WITHOUT_NOVELS.groups, NAV_720)).toBe(roomy)
    expect(chooseSidebarDensity(WITH_NOVELS.rows, WITH_NOVELS.groups, 800)).toBe(roomy)
  })

  it('steps down once for Novels at 720, and the step fits', () => {
    const chosen = chooseSidebarDensity(WITH_NOVELS.rows, WITH_NOVELS.groups, NAV_720)
    expect(chosen.step).toBe('tight')
    expect(sidebarContentHeight(WITH_NOVELS.rows, WITH_NOVELS.groups, chosen)).toBeLessThanOrEqual(
      NAV_720
    )
  })

  it('prefers compressing the gaps before shrinking a row', () => {
    // The tight step is the first that fits, so the row height only moves when it has to.
    const chosen = chooseSidebarDensity(WITH_NOVELS.rows, WITH_NOVELS.groups, NAV_720)
    expect(chosen.rowPx).toBe(42)
    expect(chosen.gapPx).toBeLessThan(roomy.gapPx)
  })

  it('keeps every step strictly shorter than the one before it', () => {
    const heights = SIDEBAR_DENSITIES.map((d) =>
      sidebarContentHeight(WITH_NOVELS.rows, WITH_NOVELS.groups, d)
    )
    expect(heights).toEqual([...heights].sort((a, b) => b - a))
    expect(new Set(heights).size).toBe(SIDEBAR_DENSITIES.length)
  })

  it('answers the shipped look before the height has been measured', () => {
    expect(chooseSidebarDensity(WITH_NOVELS.rows, WITH_NOVELS.groups, 0)).toBe(roomy)
  })

  it('falls back to the tightest step in a window too short for any of them', () => {
    expect(chooseSidebarDensity(WITH_NOVELS.rows, WITH_NOVELS.groups, 300)).toBe(tightest)
  })

  it('gets tighter as the same rail loses height', () => {
    const steps = [900, 700, 620, 560].map(
      (h) => chooseSidebarDensity(WITH_NOVELS.rows, WITH_NOVELS.groups, h).step
    )
    expect(steps).toEqual(['roomy', 'roomy', 'tight', 'tightest'])
  })
})

describe('sidebarScrolls', () => {
  it('says no when the tightest step still fits', () => {
    expect(sidebarScrolls(WITH_NOVELS.rows, WITH_NOVELS.groups, NAV_720)).toBe(false)
  })

  it('says yes when nothing fits, so the rail is allowed to scroll', () => {
    expect(sidebarScrolls(WITH_NOVELS.rows, WITH_NOVELS.groups, 300)).toBe(true)
  })

  it('says no before the height has been measured', () => {
    expect(sidebarScrolls(WITH_NOVELS.rows, WITH_NOVELS.groups, 0)).toBe(false)
  })
})
