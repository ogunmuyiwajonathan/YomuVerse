/**
 * `settings.json` v1 validation (SRS 5.5). Regression guard for the reader mode enum:
 * the SRS defines `'webtoon' | 'horizontal' | 'paged'` (FR-RDR-07, FR-RDR-30), so a
 * persisted `horizontal` must survive a load/save round trip instead of being coerced
 * back to `webtoon`.
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, validateSettings } from './settings.js'

describe('validateSettings — reader mode', () => {
  it('keeps every mode the SRS defines, including horizontal', () => {
    for (const mode of ['webtoon', 'horizontal', 'paged'] as const) {
      expect(validateSettings({ reader: { mode } }).reader.mode).toBe(mode)
    }
  })

  it('falls back to the default for a mode the SRS does not define', () => {
    expect(validateSettings({ reader: { mode: 'diagonal' } }).reader.mode).toBe('webtoon')
  })

  it('returns full defaults for a non-object', () => {
    expect(validateSettings(null)).toEqual(DEFAULT_SETTINGS)
  })

  it('opens the reader at 1:1 on a fresh profile', () => {
    expect(validateSettings(null).reader.fit).toBe('original')
    expect(DEFAULT_SETTINGS.reader.fit).toBe('original')
  })

  it('falls back to 1:1 for a fit value the reader does not define', () => {
    expect(validateSettings({ reader: { fit: 'stretch' } }).reader.fit).toBe('original')
  })

  it('defaults brightness to 100 and holds it inside 30..100', () => {
    expect(validateSettings(null).reader.brightness).toBe(100)
    expect(validateSettings({ reader: { brightness: 12 } }).reader.brightness).toBe(30)
    expect(validateSettings({ reader: { brightness: 400 } }).reader.brightness).toBe(100)
    expect(validateSettings({ reader: { brightness: 'dim' } }).reader.brightness).toBe(100)
  })

  it('keeps the screen awake by default and accepts an explicit off', () => {
    expect(validateSettings(null).reader.keepAwake).toBe(true)
    expect(validateSettings({ reader: { keepAwake: false } }).reader.keepAwake).toBe(false)
    expect(validateSettings({ reader: { keepAwake: 'yes' } }).reader.keepAwake).toBe(true)
  })

  it('defaults pages ahead to 3 and holds it inside 1..6', () => {
    expect(validateSettings(null).reader.preloadPages).toBe(3)
    expect(validateSettings({ reader: { preloadPages: 0 } }).reader.preloadPages).toBe(1)
    expect(validateSettings({ reader: { preloadPages: 99 } }).reader.preloadPages).toBe(6)
    expect(validateSettings({ reader: { preloadPages: 4.6 } }).reader.preloadPages).toBe(5)
  })

  it('drops unknown keys and repairs individual bad values', () => {
    const out = validateSettings({ sidebarCollapsed: 'yes', nonsense: 1, reader: { preloadPages: '5' } })
    expect(out).not.toHaveProperty('nonsense')
    expect(out.sidebarCollapsed).toBe(DEFAULT_SETTINGS.sidebarCollapsed)
    expect(out.reader.preloadPages).toBe(DEFAULT_SETTINGS.reader.preloadPages)
  })
})
