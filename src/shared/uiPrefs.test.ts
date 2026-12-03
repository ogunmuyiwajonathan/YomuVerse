/**
 * The `ui.viewPrefs` registry (FR-UI-04).
 *
 * The point of these tests is the boundary, not the screen: a hand-edited or older
 * `settings.json` must never put a value a screen cannot render into a preference, and one bad
 * key must not forget the others.
 */
import { describe, expect, it } from 'vitest'

import { DEFAULT_SETTINGS, validateSettings } from './settings.js'
import {
  DEFAULT_VIEW_PREFS,
  isValidViewPref,
  validateViewPrefs,
  VIEW_PREF_CHOICES,
  VIEW_PREF_FREE_TEXT,
  VIEW_PREF_ID_LISTS
} from './uiPrefs.js'

describe('validateViewPrefs', () => {
  it('keeps every valid choice and the free-text source id', () => {
    const input = {
      extensionsTab: 'repos',
      extensionsView: 'grid',
      extensionsSort: 'store',
      browseKind: 'LATEST',
      browseSource: '42'
    }
    expect(validateViewPrefs(input)).toEqual(input)
  })

  it('drops unknown keys instead of carrying them into the next save', () => {
    expect(validateViewPrefs({ extensionsView: 'grid', madeUpKey: 'x' })).toEqual({
      extensionsView: 'grid'
    })
  })

  it('keeps the Downloads chapter order, and drops a value it does not know', () => {
    // The Downloads list reads this through `useViewPref`, so a hand-edited or older value has to
    // fall back to reading order instead of reaching the toggle as a third state.
    expect(validateViewPrefs({ downloadsChapterOrder: 'newest' })).toEqual({
      downloadsChapterOrder: 'newest'
    })
    expect(validateViewPrefs({ downloadsChapterOrder: 'random' })).toEqual({})
    expect(DEFAULT_VIEW_PREFS.downloadsChapterOrder).toBe('oldest')
  })

  it('drops an out-of-range value but keeps its valid neighbours', () => {
    expect(
      validateViewPrefs({ extensionsView: 'masonry', extensionsSort: 'za', browseKind: 'LATEST' })
    ).toEqual({ extensionsSort: 'za', browseKind: 'LATEST' })
  })

  it('rejects non-strings, including numbers that look right', () => {
    expect(validateViewPrefs({ extensionsTab: 1, browseSource: null })).toEqual({})
  })

  it('bounds free text so a hand-edited file cannot grow without limit', () => {
    expect(isValidViewPref('browseSource', 'x'.repeat(200))).toBe(true)
    expect(isValidViewPref('browseSource', 'x'.repeat(201))).toBe(false)
  })

  it('treats a missing or non-object map as empty rather than throwing', () => {
    expect(validateViewPrefs(undefined)).toEqual({})
    expect(validateViewPrefs(['extensionsView'])).toEqual({})
  })
})

describe('the registry and the schema agree', () => {
  it('has a default for every registered key', () => {
    for (const key of Object.keys(VIEW_PREF_CHOICES)) {
      expect(DEFAULT_VIEW_PREFS).toHaveProperty(key)
    }
    for (const key of VIEW_PREF_FREE_TEXT) {
      expect(DEFAULT_VIEW_PREFS).toHaveProperty(key)
    }
    for (const key of VIEW_PREF_ID_LISTS) {
      expect(DEFAULT_VIEW_PREFS).toHaveProperty(key)
    }
  })

  it('defaults are themselves valid', () => {
    for (const [key, value] of Object.entries(DEFAULT_VIEW_PREFS)) {
      expect(isValidViewPref(key, value)).toBe(true)
    }
  })

  it('starts a fresh profile in grid, not list', () => {
    expect(DEFAULT_VIEW_PREFS.extensionsView).toBe('grid')
  })

  it('round-trips through validateSettings', () => {
    const out = validateSettings({ ui: { viewPrefs: { extensionsView: 'grid', nonsense: 'x' } } })
    expect(out.ui.viewPrefs).toEqual({ extensionsView: 'grid' })
  })

  it('a file with no ui section still resolves to an empty map, not undefined', () => {
    expect(validateSettings({}).ui.viewPrefs).toEqual({})
    expect(DEFAULT_SETTINGS.ui.viewPrefs).toEqual({})
  })
})

describe('the Browse tab preference (Stage 4.5, D-68)', () => {
  it('remembers Discover when it was chosen', () => {
    expect(validateViewPrefs({ browseTab: 'discover' })).toEqual({ browseTab: 'discover' })
  })

  it('falls back to Sources for an unknown or stale value', () => {
    expect(validateViewPrefs({ browseTab: 'library' })).toEqual({})
    expect(validateViewPrefs({ browseTab: 2 })).toEqual({})
    expect(DEFAULT_VIEW_PREFS.browseTab).toBe('sources')
  })

  it('keeps a stale tab from forgetting the rest of the view preferences', () => {
    expect(validateViewPrefs({ browseTab: 'gone', browseKind: 'LATEST' })).toEqual({
      browseKind: 'LATEST'
    })
  })
})

describe('the hand arrangement (FR-LIB-15)', () => {
  it('stores the shelf order as comma-separated ids, including the empty arrangement', () => {
    expect(validateViewPrefs({ libraryCardOrder: '18,11,22' })).toEqual({
      libraryCardOrder: '18,11,22'
    })
    expect(validateViewPrefs({ libraryCardOrder: '' })).toEqual({ libraryCardOrder: '' })
    expect(DEFAULT_VIEW_PREFS.libraryCardOrder).toBe('')
  })

  it('drops anything that is not ids joined by commas', () => {
    for (const bad of ['a,1', '1,,2', '1, 2', '-3', '1.5', '1;2', ' 1']) {
      expect(isValidViewPref('libraryCardOrder', bad)).toBe(false)
    }
  })

  it('bounds the list so a hand-edited file cannot grow without limit', () => {
    expect(isValidViewPref('libraryCardOrder', '1'.repeat(8001))).toBe(false)
    expect(isValidViewPref('libraryCardOrder', '1'.repeat(8000))).toBe(true)
    expect(
      isValidViewPref('libraryCardOrder', Array.from({ length: 400 }, (_, i) => i + 1).join(','))
    ).toBe(true)
  })

  it('accepts My order as a stored sort', () => {
    expect(validateViewPrefs({ librarySort: 'manual' })).toEqual({ librarySort: 'manual' })
    expect(DEFAULT_VIEW_PREFS.librarySort).toBe('added')
  })

  it('never mistakes a list for a choice', () => {
    expect(VIEW_PREF_CHOICES).not.toHaveProperty('libraryCardOrder')
    expect(isValidViewPref('libraryCardOrder', 12)).toBe(false)
  })
})
