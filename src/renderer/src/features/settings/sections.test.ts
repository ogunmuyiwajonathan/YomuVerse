import { describe, expect, it } from 'vitest'

import {
  DEFAULT_SETTINGS_SECTION,
  SETTINGS_SECTIONS,
  sectionFromPath,
  settingsSectionPath
} from './sections'

describe('settings boards (SRS §10)', () => {
  it('lists the seven boards in SRS order with unique ids', () => {
    expect(SETTINGS_SECTIONS.map((section) => section.id)).toEqual([
      'appearance',
      'reader',
      'shortcuts',
      'downloads',
      'tray',
      'content',
      'advanced'
    ])
    expect(new Set(SETTINGS_SECTIONS.map((section) => section.id)).size).toBe(7)
  })

  it('gives every board a label a person asked for', () => {
    for (const section of SETTINGS_SECTIONS) {
      expect(section.label.trim().length).toBeGreaterThan(0)
    }
  })

  it.each(SETTINGS_SECTIONS)('round-trips $id through its path', (section) => {
    expect(sectionFromPath(settingsSectionPath(section.id))).toBe(section.id)
  })

  it('opens the reader board at a bare /settings', () => {
    expect(sectionFromPath('/settings')).toBe(DEFAULT_SETTINGS_SECTION)
    expect(sectionFromPath('/settings/')).toBe(DEFAULT_SETTINGS_SECTION)
  })

  it('tolerates a trailing slash and mixed case', () => {
    expect(sectionFromPath('/settings/content/')).toBe('content')
    expect(sectionFromPath('/settings/Reader')).toBe('reader')
  })

  it('falls back to the default for a board that does not exist', () => {
    expect(sectionFromPath('/settings/nope')).toBe(DEFAULT_SETTINGS_SECTION)
    expect(sectionFromPath('/settings/reader/extra')).toBe('reader')
  })
})
