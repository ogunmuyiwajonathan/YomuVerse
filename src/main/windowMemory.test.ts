import { describe, expect, it } from 'vitest'

import {
  DEFAULT_WINDOW,
  fitsWorkArea,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  needsWorkAreaRefit,
  restoreWindowRect,
  type WorkArea
} from './windowMemory'

const area: WorkArea = { x: 0, y: 0, width: 1920, height: 1040 }

describe('fitsWorkArea', () => {
  it('accepts a rect wholly inside the work area', () => {
    expect(fitsWorkArea({ x: 100, y: 80, width: 1280, height: 800 }, area)).toBe(true)
  })

  it('rejects a rect that crosses any edge', () => {
    expect(fitsWorkArea({ x: -10, y: 0, width: 1280, height: 800 }, area)).toBe(false)
    expect(fitsWorkArea({ x: 0, y: 300, width: 1280, height: 800 }, area)).toBe(false)
    expect(fitsWorkArea({ x: 100, y: 0, width: 1900, height: 800 }, area)).toBe(false)
  })
})

describe('needsWorkAreaRefit (FR-NAV-04)', () => {
  it('never refits a maximized window, even when it spans the taskbar', () => {
    expect(needsWorkAreaRefit(true, false)).toBe(false)
    expect(needsWorkAreaRefit(true, true)).toBe(false)
  })

  it('clamps only an unmaximized window that overflows', () => {
    expect(needsWorkAreaRefit(false, false)).toBe(true)
    expect(needsWorkAreaRefit(false, true)).toBe(false)
  })
})

describe('restoreWindowRect', () => {
  it('uses the saved rect when it is valid', () => {
    const saved = { x: 120, y: 90, width: 1300, height: 820 }
    expect(restoreWindowRect(saved, area)).toEqual(saved)
  })

  it('falls back to the default when nothing was saved', () => {
    expect(restoreWindowRect(null, area)).toEqual(DEFAULT_WINDOW)
    expect(restoreWindowRect(undefined, area)).toEqual(DEFAULT_WINDOW)
  })

  it('falls back when the saved rect is off-screen after a monitor change', () => {
    expect(restoreWindowRect({ x: 2200, y: 100, width: 1280, height: 800 }, area)).toEqual(DEFAULT_WINDOW)
  })

  it('falls back when the saved rect is too small or non-finite', () => {
    expect(restoreWindowRect({ x: 0, y: 0, width: 900, height: 800 }, area)).toEqual(DEFAULT_WINDOW)
    expect(restoreWindowRect({ x: 0, y: 0, width: 1280, height: 400 }, area)).toEqual(DEFAULT_WINDOW)
    expect(restoreWindowRect({ x: Number.NaN, y: 0, width: 1280, height: 800 }, area)).toEqual(DEFAULT_WINDOW)
  })

  it('exports the app minimums', () => {
    expect(MIN_WINDOW_WIDTH).toBe(1100)
    expect(MIN_WINDOW_HEIGHT).toBe(700)
  })
})
