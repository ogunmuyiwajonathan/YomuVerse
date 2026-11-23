/**
 * FR-RDR-53: the reader top bar's title budget and its collapse order.
 *
 * The bar has three lanes and two of them give way, each for its own collision: the page group is
 * pinned to the bar's centre (D-56), so the left cluster can crowd it from the left and the right
 * tools can crowd it from the right. They are independent container queries — there is no global
 * sequence between them, and claiming one would be false.
 *
 * - **Left lane** (the left cluster's own width): the title shortens first, then the Full screen
 *   button takes its key-hint form, then the Incognito chip becomes a dot, and only then does the
 *   chapter line go.
 * - **Right lane** (the bar's width): fit and zoom leave the bar for the reader settings panel as
 *   soon as the air between them and the centred page group would fall under `CENTRE_AIR_PX`.
 *   Download, bookmark and the gear stay; they are the actions a reader reaches for mid-page.
 *
 * The title's `ch` budget is an upper bound, not a character count: a Korean glyph is about twice
 * a Latin `0`, so 40 glyphs would be ~80ch of ink. The element is capped at `TITLE_MAX_CH` and the
 * flex line decides the rest, which is why the same numbers hold for every script.
 *
 * Every threshold below is a literal Tailwind container-query class in this file so the scanner
 * emits it; the component only ever picks one of these strings. Container width is the left
 * cluster's own width — the space that is actually available — not the window's.
 */

/** The title never draws wider than this (an upper bound in `ch`). */
export const TITLE_MAX_CH = 40

/** Squeezed, the title stops here; past this point the next control gives way instead. */
export const TITLE_MIN_CH = 12

/**
 * Gap kept between the left cluster's right edge and the bar's centre, in px. The centred page
 * group is ~120 px wide, so half of it plus a breathing gap: the cluster may never reach it.
 */
export const CENTRE_GAP_PX = 88

/** Inline `max-width` for the left cluster, relative to the bar's own width. */
export const LEFT_CLUSTER_MAX_WIDTH = `calc(50% - ${CENTRE_GAP_PX}px)`

/**
 * Cluster width at which the Full screen button drops to the key hint. It differs with the chip
 * because the chip spends ~90 px: with the pill on, the title bottoms out ~90 px sooner.
 */
export const FULLSCREEN_FULL_MIN_PX = { withChip: 368, withoutChip: 276 } as const

/** Below this the chip keeps only its dot — it is a privacy signal, so it never disappears. */
export const CHIP_DOT_MAX_PX = 306

/** Last resort: the chapter line (its text is in the title's tooltip) hides. */
export const SUBTITLE_HIDDEN_MAX_PX = 236

/*
 * The Tailwind classes for those steps are NOT exported from here. Tailwind's automatic source
 * detection does not scan `src/shared`, so a literal in this file never reaches the stylesheet;
 * the literals live in `src/renderer/src/features/reader/toolbarClasses.ts` and this file keeps the
 * numbers. `toolbarClasses.test.ts` asserts each literal against the constants above.
 */

/**
 * The title box: capped at the maximum, floored at the minimum so the flex line stops shrinking
 * the words and starts costing the next control instead.
 */
export function titleBudgetStyle(): { readonly maxWidth: string; readonly minWidth: string } {
  return { maxWidth: `${TITLE_MAX_CH}ch`, minWidth: `${TITLE_MIN_CH}ch` }
}

/**
 * Air kept between the centred page group and its neighbours, in px, on both sides. Anything less
 * reads as one control running into the other, which is the bug this lane exists to prevent.
 */
export const CENTRE_AIR_PX = 20

/**
 * The bar's content box, which is what a container query on the header measures: the header pads
 * `pl-4` (16 px) on the left and reserves the OS caption strip with `pr-40` (160 px) on the right.
 * The reserve is constant, so it belongs in the arithmetic, not in the query.
 */
export const BAR_CONTENT_PAD_PX = 176

/**
 * The first bar width at which fit + zoom stay in the bar. Below it they leave for the settings
 * panel.
 *
 * Derived, not guessed — and from the *widest* state the tools have, not a convenient one. With
 * the page group pinned to the centre and the right tools right-aligned, the air between them is
 * `barWidth / 2 - (160 caption reserve + right tools + 64 half a page group)`. The right tools
 * change width with the fit label; measured on the running app they are 325.22 px for `1:1`,
 * 345.28 px for `Width` and 349.21 px for `Height`. The derivation uses the widest, rounded up to
 * `RIGHT_TOOLS_WORST_PX`: `2 * (160 + 350 + 64 + 20)` = 1188 px of bar, where the ideal air is
 * exactly `CENTRE_AIR_PX` and the measured air in the `Height` state is 21.02 px.
 *
 * The first version derived this from 325 — the `1:1` measurement — and that was the bug: at
 * 1140 with `Height` the groups overlapped by 2.98 px. No title truncation can move this number,
 * which is why the left lane cannot fix it.
 *
 * The class literal is the nominal content box (`bar - 176`), but the real header content box is
 * ~175.3 px narrower than the bar because the caption reserve is fractional, so the query flips
 * one pixel lower: hidden at 1187 and below, in the bar from 1188. Measured at integers, the air
 * in the worst label state is 21.02 px at 1188.
 */
export const CAPTION_RESERVE_PX = 160
export const RIGHT_TOOLS_WORST_PX = 350
export const PAGE_GROUP_HALF_PX = 64
export const FIT_ZOOM_LANE_MIN_BAR_PX =
  2 * (CAPTION_RESERVE_PX + RIGHT_TOOLS_WORST_PX + PAGE_GROUP_HALF_PX + CENTRE_AIR_PX)

/** The same lane boundary expressed against the header's nominal content box. */
export const FIT_ZOOM_LANE_HIDDEN_MAX_PX = FIT_ZOOM_LANE_MIN_BAR_PX - BAR_CONTENT_PAD_PX

/**
 * The right lane's collapse, as a literal class so the Tailwind scanner emits it. The header is
 * the `@container`; the lane hides itself, so no JS measures the window and nothing re-renders on
 * resize or zoom. `topBar.test.ts` checks the literal against the constant above.
 */
export const FIT_ZOOM_LANE_CLASS = '@max-[1012px]:hidden'

/** One label for the settings panel's section that takes over when the lane leaves the bar. */
export const FIT_ZOOM_SECTION_TITLE = 'Zoom and fit'
/** The shortcut line under the panel's stepper; the same keys work wherever the controls live. */
export const FIT_ZOOM_SHORTCUTS =
  'Ctrl and + or − zoom, Ctrl+0 resets, and Ctrl plus the wheel or a touchpad pinch does the same.'

