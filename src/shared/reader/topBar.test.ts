import { describe, expect, it } from 'vitest'

import {
  BAR_CONTENT_PAD_PX,
  CAPTION_RESERVE_PX,
  CENTRE_AIR_PX,
  CHIP_DOT_MAX_PX,
  FIT_ZOOM_LANE_HIDDEN_MAX_PX,
  FIT_ZOOM_LANE_MIN_BAR_PX,
  FIT_ZOOM_SECTION_TITLE,
  FIT_ZOOM_SHORTCUTS,
  FULLSCREEN_FULL_MIN_PX,
  LEFT_CLUSTER_MAX_WIDTH,
  PAGE_GROUP_HALF_PX,
  RIGHT_TOOLS_WORST_PX,
  SUBTITLE_HIDDEN_MAX_PX,
  TITLE_MAX_CH,
  TITLE_MIN_CH,
  titleBudgetStyle
} from './topBar'

describe('reader top bar budget (FR-RDR-53)', () => {
  it('caps the title above its floor, both in ch', () => {
    expect(TITLE_MAX_CH).toBe(40)
    expect(TITLE_MIN_CH).toBe(12)
    expect(TITLE_MIN_CH).toBeLessThan(TITLE_MAX_CH)
    expect(titleBudgetStyle()).toEqual({ maxWidth: '40ch', minWidth: '12ch' })
  })

  it('keeps the left cluster short of the bar centre', () => {
    expect(LEFT_CLUSTER_MAX_WIDTH).toBe('calc(50% - 88px)')
  })

  it('collapses in order: title, fullscreen label, chip word, chapter line', () => {
    // The title has no width threshold; the controls after it do. With the chip on, the chain is
    // fullscreen label (368) -> chip word (306) -> chapter line (236). With the chip off those
    // two chip thresholds cannot apply, so the chain is fullscreen label (276) -> chapter line.
    expect(FULLSCREEN_FULL_MIN_PX.withChip).toBeGreaterThan(FULLSCREEN_FULL_MIN_PX.withoutChip)
    expect(FULLSCREEN_FULL_MIN_PX.withChip).toBeGreaterThan(CHIP_DOT_MAX_PX)
    expect(CHIP_DOT_MAX_PX).toBeGreaterThan(SUBTITLE_HIDDEN_MAX_PX)
    expect(FULLSCREEN_FULL_MIN_PX.withoutChip).toBeGreaterThan(SUBTITLE_HIDDEN_MAX_PX)
  })

  it('hides the chip word and the chapter line at their own widths', () => {
    // The class literals for these two live in the renderer's `toolbarClasses.ts`, because Tailwind
    // does not scan `src/shared`; here only the numbers are asserted.
    expect(CHIP_DOT_MAX_PX).toBe(306)
    expect(SUBTITLE_HIDDEN_MAX_PX).toBe(236)
  })
})

describe('reader top bar right lane (FR-RDR-53)', () => {
  it('derives the lane boundary from the widest tools state, not a convenient one', () => {
    // Measured on the running app, per fit label: the right tools are 325.22 px with `1:1`,
    // 345.28 with `Width` and 349.21 with `Height`. The boundary has to hold for the widest; the
    // first version derived it from 325 and overlapped by 2.98 px at 1140 with `Height` selected.
    const fixed = CAPTION_RESERVE_PX + RIGHT_TOOLS_WORST_PX + PAGE_GROUP_HALF_PX
    expect(CENTRE_AIR_PX).toBe(20)
    expect(BAR_CONTENT_PAD_PX).toBe(176)
    expect(RIGHT_TOOLS_WORST_PX).toBeGreaterThanOrEqual(349.21)
    expect(FIT_ZOOM_LANE_MIN_BAR_PX).toBe(1188)
    expect(FIT_ZOOM_LANE_MIN_BAR_PX / 2 - fixed).toBe(CENTRE_AIR_PX)
    // One pixel lower and the widest label breaks the air rule; nothing narrower may show it.
    expect((FIT_ZOOM_LANE_MIN_BAR_PX - 1) / 2 - fixed).toBeLessThan(CENTRE_AIR_PX)
  })

  it('expresses that boundary against the header content box', () => {
    expect(FIT_ZOOM_LANE_HIDDEN_MAX_PX).toBe(FIT_ZOOM_LANE_MIN_BAR_PX - BAR_CONTENT_PAD_PX)
    expect(FIT_ZOOM_LANE_HIDDEN_MAX_PX).toBe(1012)
    // The real content box is ~175.3 px narrower than the bar, not 176, so the query flips one
    // pixel lower than this nominal arithmetic: hidden at 1187, in the bar from 1188.
  })

  it('gives the settings panel one section title and the shortcut line to share', () => {
    expect(FIT_ZOOM_SECTION_TITLE).toBe('Zoom and fit')
    expect(FIT_ZOOM_SHORTCUTS).toContain('Ctrl+0')
    expect(FIT_ZOOM_SHORTCUTS).toContain('pinch')
  })
})
