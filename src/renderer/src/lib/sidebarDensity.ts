/**
 * How tight the sidebar's rows have to be (FR-NOV-01, owner ask 2026-11-18).
 *
 * Turning Novels on adds a fourth group to the rail: one more row and one more divider. At
 * 1280 x 720 that is 69 px the rail does not have — the nav is 595 px tall and its content went
 * from 574 px to 643 px — so the rail grew a scrollbar and the About row sat below the fold.
 *
 * The fix is not "make everything smaller": the expanded row is 44 px by design (D-40/D-41) and
 * shrinking it for every user to make room for one row would be paying twice. So the rail tries the
 * shipped spacing first and only compresses when the arithmetic says it must — and it compresses
 * the decoration (gaps, divider margins) before it touches the row height.
 *
 * This is arithmetic on purpose. Measuring the rendered DOM and reacting to it ("is there a
 * scrollbar? shrink") is a feedback loop that can oscillate; the rail instead knows how many rows
 * it is about to draw and how much room it has, so one subtraction decides the density for that
 * window size.
 */

/** One step of the ladder, from the shipped look down to the tightest the rail will go. */
export interface SidebarDensity {
  readonly step: 'roomy' | 'tight' | 'tightest'
  /** Row height in CSS px. `roomy` is the shipped 44 px. */
  readonly rowPx: number
  /** Gap between rows, and between a divider and the rows either side of it. */
  readonly gapPx: number
  /** Margin above and below a divider. The 1 px border is added on top. */
  readonly dividerPx: number
}

/**
 * The ladder. Each step is strictly shorter than the one before it, so the search is a scan rather
 * than a preference order.
 */
export const SIDEBAR_DENSITIES: readonly SidebarDensity[] = [
  { step: 'roomy', rowPx: 44, gapPx: 4, dividerPx: 8 },
  { step: 'tight', rowPx: 42, gapPx: 3, dividerPx: 4 },
  { step: 'tightest', rowPx: 40, gapPx: 2, dividerPx: 2 },
]

/** `nav`'s own `pb-2`: the rail's breathing room at the bottom is part of its height. */
export const NAV_PADDING_PX = 8

/** A divider is its margin plus the 1 px rule itself. */
const DIVIDER_RULE_PX = 1

/**
 * What the nav needs at a given density.
 *
 * Every group but the first carries a divider, so the rail draws `groups - 1` dividers and each
 * group's children are its rows plus its divider — which makes the inner gaps `rows - 1` however
 * the rows are spread across groups.
 */
export function sidebarContentHeight(
  rows: number,
  groups: number,
  density: SidebarDensity
): number {
  if (rows <= 0 || groups <= 0) return NAV_PADDING_PX
  const dividers = Math.max(0, groups - 1)
  return (
    rows * density.rowPx +
    (rows - 1) * density.gapPx +
    dividers * (density.dividerPx * 2 + DIVIDER_RULE_PX) +
    dividers * density.gapPx +
    NAV_PADDING_PX
  )
}

/**
 * The tightest step that fits, or the tightest step there is when nothing fits.
 *
 * `availablePx` is the nav's own client height, so the rail never models the window bar or the
 * footer — it asks the box it is about to fill. A height that has not been measured yet (`0`, the
 * first render) answers the shipped look, so the rail does not flash compacted before it settles.
 */
export function chooseSidebarDensity(
  rows: number,
  groups: number,
  availablePx: number
): SidebarDensity {
  const roomy = SIDEBAR_DENSITIES[0]
  if (!(availablePx > 0)) return roomy
  for (const density of SIDEBAR_DENSITIES) {
    if (sidebarContentHeight(rows, groups, density) <= availablePx) return density
  }
  return SIDEBAR_DENSITIES[SIDEBAR_DENSITIES.length - 1]
}

/** True when even the tightest step is taller than the room, so the rail keeps its scrollbar. */
export function sidebarScrolls(rows: number, groups: number, availablePx: number): boolean {
  if (!(availablePx > 0)) return false
  const tightest = SIDEBAR_DENSITIES[SIDEBAR_DENSITIES.length - 1]
  return sidebarContentHeight(rows, groups, tightest) > availablePx
}
