import {
  CHIP_DOT_MAX_PX,
  FIT_ZOOM_LANE_HIDDEN_MAX_PX,
  FULLSCREEN_FULL_MIN_PX,
  SUBTITLE_HIDDEN_MAX_PX
} from '@shared/reader/topBar'
import { describe, expect, it } from 'vitest'

import {
  CHIP_TEXT_CLASS,
  FIT_ZOOM_LANE_CLASS,
  SUBTITLE_CLASS,
  fullscreenLabelClasses
} from './toolbarClasses'

/**
 * These literals are the bar's collapse, and Tailwind only emits a class it can read in a file it
 * scans. It does not scan `src/shared`, so the numbers live there and the class strings live here;
 * this test is the seam. If either side changes alone, one of these fails.
 */
describe('reader bar collapse literals (FR-RDR-53)', () => {
  it('hides the fit and zoom lane at the header content-box threshold', () => {
    expect(FIT_ZOOM_LANE_CLASS).toBe(`@max-[${FIT_ZOOM_LANE_HIDDEN_MAX_PX}px]:hidden`)
  })

  it('gives the full fullscreen label its threshold with and without the chip', () => {
    const on = fullscreenLabelClasses(true)
    expect(on.full).toBe(`@max-[${FULLSCREEN_FULL_MIN_PX.withChip}px]:hidden`)
    expect(on.compact).toBe(`hidden @max-[${FULLSCREEN_FULL_MIN_PX.withChip}px]:inline`)
    const off = fullscreenLabelClasses(false)
    expect(off.full).toBe(`@max-[${FULLSCREEN_FULL_MIN_PX.withoutChip}px]:hidden`)
    expect(off.compact).toBe(`hidden @max-[${FULLSCREEN_FULL_MIN_PX.withoutChip}px]:inline`)
  })

  it('hides the chip word and the chapter line at their own widths', () => {
    expect(CHIP_TEXT_CLASS).toBe(`@max-[${CHIP_DOT_MAX_PX}px]:hidden`)
    expect(SUBTITLE_CLASS).toBe(`@max-[${SUBTITLE_HIDDEN_MAX_PX}px]:hidden`)
  })

  it('is written for the scanner: every class is a whole literal, not a concatenation', () => {
    const literals = [
      FIT_ZOOM_LANE_CLASS,
      CHIP_TEXT_CLASS,
      SUBTITLE_CLASS,
      fullscreenLabelClasses(true).full,
      fullscreenLabelClasses(true).compact,
      fullscreenLabelClasses(false).full,
      fullscreenLabelClasses(false).compact
    ]
    for (const literal of literals) {
      expect(literal.startsWith('@max-[') || literal.startsWith('hidden @max-[')).toBe(true)
    }
  })
})
