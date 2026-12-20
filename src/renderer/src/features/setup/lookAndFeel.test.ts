import { describe, expect, it } from 'vitest'

import { DEFAULT_SETTINGS } from '@shared/settings'
import { viewForOption } from '@shared/reader/modes'
import {
  isLowSpace,
  lookAndFeelPatch,
  LOW_SPACE_BYTES,
  SETUP_DEFAULT_DIRECTION,
  SETUP_DEFAULT_THEME,
  SETUP_DIRECTIONS,
  SETUP_THEMES
} from './lookAndFeel'

describe('setup look & feel defaults (owner request 2026-12-20)', () => {
  it('defaults to System theme and right-to-left manga', () => {
    expect(SETUP_DEFAULT_THEME).toBe('system')
    expect(SETUP_DEFAULT_DIRECTION).toBe('paged-rtl')
    expect(viewForOption(SETUP_DEFAULT_DIRECTION)).toEqual({
      mode: 'paged',
      direction: 'rtl',
      stripGaps: false
    })
  })

  it('offers System, Dark and Light in that order', () => {
    expect(SETUP_THEMES.map((theme) => theme.value)).toEqual(['system', 'dark', 'light'])
  })

  it('offers right-to-left manga, left-to-right comic and webtoon', () => {
    expect(SETUP_DIRECTIONS.map((option) => option.value)).toEqual(['paged-rtl', 'paged-ltr', 'strip'])
    for (const option of SETUP_DIRECTIONS) expect(option.glyph.length).toBeGreaterThan(0)
  })

  it('builds the persisted patch without dropping other reader preferences', () => {
    const reader = { ...DEFAULT_SETTINGS.reader, zoom: 1.25 }
    const patch = lookAndFeelPatch('light', 'paged-rtl', reader)
    expect(patch.theme).toBe('light')
    expect(patch.reader).toMatchObject({ zoom: 1.25, mode: 'paged', direction: 'rtl' })
    expect(patch.reader.fit).toBe(reader.fit)
    const webtoon = lookAndFeelPatch('dark', 'strip', reader)
    expect(webtoon.reader).toMatchObject({ mode: 'webtoon', direction: 'ltr', stripGaps: false })
  })

  it('flags only usable folders under 5 GB, never blocking the step', () => {
    const base = { path: 'C:\\data', writable: true, totalBytes: 100 * LOW_SPACE_BYTES, message: null }
    expect(isLowSpace(null)).toBe(false)
    expect(isLowSpace({ ...base, ok: true, freeBytes: LOW_SPACE_BYTES })).toBe(false)
    expect(isLowSpace({ ...base, ok: true, freeBytes: LOW_SPACE_BYTES - 1 })).toBe(true)
    expect(isLowSpace({ ...base, ok: false, freeBytes: 0, message: 'Denied' })).toBe(false)
  })
})
