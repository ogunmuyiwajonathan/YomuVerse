import { describe, expect, it, vi } from 'vitest'

import { ACCENT_PRESETS, applyAccent, resolveAccent } from './accent'

describe('accent (FR-SET-01)', () => {
  it('resolves a known preset and falls back to blue for anything else', () => {
    expect(resolveAccent('violet').hex).toBe('#7c5cff')
    expect(resolveAccent('blue').id).toBe('blue')
    expect(resolveAccent('neon')).toEqual(ACCENT_PRESETS[0])
    expect(resolveAccent('')).toEqual(ACCENT_PRESETS[0])
  })

  it('writes only --color-accent on the root', () => {
    const setProperty = vi.fn()
    const root = { style: { setProperty } } as unknown as HTMLElement
    applyAccent('teal', root)
    expect(setProperty).toHaveBeenCalledTimes(1)
    expect(setProperty).toHaveBeenCalledWith('--color-accent', '#35d0a5')
  })
})
