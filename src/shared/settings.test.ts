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

  it('drops unknown keys and repairs individual bad values', () => {
    const out = validateSettings({ sidebarCollapsed: 'yes', nonsense: 1, reader: { preloadPages: '5' } })
    expect(out).not.toHaveProperty('nonsense')
    expect(out.sidebarCollapsed).toBe(DEFAULT_SETTINGS.sidebarCollapsed)
    expect(out.reader.preloadPages).toBe(DEFAULT_SETTINGS.reader.preloadPages)
  })
})
