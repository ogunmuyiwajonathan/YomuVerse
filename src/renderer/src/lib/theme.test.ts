import { describe, expect, it } from 'vitest'

import { applyTheme, resolveTheme } from './theme'

describe('theme (FR-SET-10)', () => {
  it('resolves AMOLED to its own palette and leaves the rest on dark', () => {
    expect(resolveTheme('amoled')).toBe('amoled')
    expect(resolveTheme('dark')).toBe('dark')
    expect(resolveTheme('light')).toBe('dark')
    expect(resolveTheme('system')).toBe('dark')
  })

  it('writes the resolved palette onto the root element', () => {
    const root = { dataset: {} } as unknown as HTMLElement
    applyTheme('amoled', root)
    expect(root.dataset['theme']).toBe('amoled')
    applyTheme('system', root)
    expect(root.dataset['theme']).toBe('dark')
  })
})
