import { describe, expect, it } from 'vitest'

import {
  BAR_CONTENT_PAD_PX,
  CENTRE_AIR_PX,
  CHIP_DOT_MAX_PX,
  FIT_ZOOM_HIDDEN_MAX_BAR_PX,
  FIT_ZOOM_LANE_HIDDEN_MAX_PX,
  FIT_ZOOM_SECTION_TITLE,
  FIT_ZOOM_SHORTCUTS,
  FULLSCREEN_FULL_MIN_PX,
  LEFT_CLUSTER_MAX_WIDTH,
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
  it('derives the threshold from the caption reserve, the tools and the centre air', () => {
    // Measured on the running app: the right tools are 325 px wide and half a page group is 64 px.
    const fixed = 160 + 325 + 64
    expect(CENTRE_AIR_PX).toBe(20)
    expect(BAR_CONTENT_PAD_PX).toBe(176)
    expect(FIT_ZOOM_HIDDEN_MAX_BAR_PX).toBe(1140)
    expect(FIT_ZOOM_HIDDEN_MAX_BAR_PX / 2 - fixed).toBeGreaterThanOrEqual(CENTRE_AIR_PX)
    // Ten pixels narrower and the air is gone: the threshold is where it has to be, not higher.
    expect((FIT_ZOOM_HIDDEN_MAX_BAR_PX - 10) / 2 - fixed).toBeLessThan(CENTRE_AIR_PX)
  })

  it('expresses that threshold against the header content box', () => {
    expect(FIT_ZOOM_LANE_HIDDEN_MAX_PX).toBe(FIT_ZOOM_HIDDEN_MAX_BAR_PX - BAR_CONTENT_PAD_PX)
    expect(FIT_ZOOM_LANE_HIDDEN_MAX_PX).toBe(964)
  })

  it('gives the settings panel one section title and the shortcut line to share', () => {
    expect(FIT_ZOOM_SECTION_TITLE).toBe('Zoom and fit')
    expect(FIT_ZOOM_SHORTCUTS).toContain('Ctrl+0')
    expect(FIT_ZOOM_SHORTCUTS).toContain('pinch')
  })
})
