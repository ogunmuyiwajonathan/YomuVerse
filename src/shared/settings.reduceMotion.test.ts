import { describe, expect, it } from 'vitest'

import { DEFAULT_SETTINGS, validateSettings } from './settings'

describe('reduceMotion setting (FR-SET-09)', () => {
  it('defaults to following the system', () => {
    expect(DEFAULT_SETTINGS.reduceMotion).toBe('system')
    expect(validateSettings({}).reduceMotion).toBe('system')
  })

  it('accepts explicit on/off and falls back on nonsense', () => {
    expect(validateSettings({ reduceMotion: 'on' }).reduceMotion).toBe('on')
    expect(validateSettings({ reduceMotion: 'off' }).reduceMotion).toBe('off')
    expect(validateSettings({ reduceMotion: 'sometimes' }).reduceMotion).toBe('system')
  })
})
