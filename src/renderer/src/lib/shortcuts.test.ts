import { describe, expect, it } from 'vitest'
import { GLOBAL_SHORTCUTS, matchesShortcut } from '@renderer/lib/shortcuts'

function key(init: Partial<KeyboardEvent>): KeyboardEvent {
  return { ctrlKey: false, shiftKey: false, altKey: false, key: '', ...init } as KeyboardEvent
}

describe('global shortcut registry (SRS §9)', () => {
  const sidebar = GLOBAL_SHORTCUTS.find((s) => s.id === 'nav.toggleSidebar')
  const library = GLOBAL_SHORTCUTS.find((s) => s.id === 'nav.library')

  it('binds the sidebar toggle to Ctrl+B', () => {
    expect(sidebar?.label).toBe('Ctrl+B')
    expect(sidebar && matchesShortcut(key({ ctrlKey: true, key: 'b' }), sidebar)).toBe(true)
  })

  it('ignores the same key without Ctrl', () => {
    expect(sidebar && matchesShortcut(key({ key: 'b' }), sidebar)).toBe(false)
  })

  it('binds Ctrl+1..6 for the main destinations', () => {
    for (const n of ['1', '2', '3', '4', '5', '6']) {
      const s = GLOBAL_SHORTCUTS.find((x) => x.key === n)
      expect(s).toBeDefined()
      expect(s && matchesShortcut(key({ ctrlKey: true, key: n }), s)).toBe(true)
    }
    expect(library && matchesShortcut(key({ ctrlKey: true, key: '1' }), library)).toBe(true)
  })

  it('follows the sidebar order: Browse is Ctrl+2, Updates Ctrl+3, Recent Ctrl+4', () => {
    const byId = (id: string) => GLOBAL_SHORTCUTS.find((s) => s.id === id)?.key
    expect(byId('nav.library')).toBe('1')
    expect(byId('nav.browse')).toBe('2')
    expect(byId('nav.updates')).toBe('3')
    expect(byId('nav.recent')).toBe('4')
    expect(byId('nav.downloads')).toBe('5')
    expect(byId('nav.extensions')).toBe('6')
  })

  it('does not fire when a modifier is held that the binding does not declare', () => {
    expect(sidebar && matchesShortcut(key({ ctrlKey: true, shiftKey: true, key: 'b' }), sidebar)).toBe(
      false
    )
  })
})
