import { describe, expect, it } from 'vitest'
import {
  GLOBAL_SHORTCUTS,
  bindingLabel,
  findConflict,
  matchesShortcut,
  parseBinding,
  resolveShortcuts,
  serializeBinding
} from '@renderer/lib/shortcuts'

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

describe('serializeBinding / parseBinding (FR-SET-03)', () => {
  const roundTrip = ['Ctrl+,', 'Ctrl+1', 'Ctrl+Shift+K', 'Ctrl+K', 'Alt+F5']

  it('round-trips canonical strings through parse and back', () => {
    for (const str of roundTrip) {
      const parsed = parseBinding(str)
      expect(parsed, str).not.toBeNull()
      expect(serializeBinding(parsed!), str).toBe(str)
      expect(parsed!.label, str).toBe(str)
    }
  })

  it('normalizes modifier order to Ctrl, Alt, Shift and key case', () => {
    expect(serializeBinding({ ctrl: true, shift: true, alt: true, key: 'k' })).toBe(
      'Ctrl+Alt+Shift+K'
    )
    expect(parseBinding('shift+ctrl+k')).toEqual({
      ctrl: true,
      shift: true,
      alt: false,
      key: 'k',
      label: 'Ctrl+Shift+K'
    })
    expect(parseBinding('Ctrl+K')?.key).toBe('k')
  })

  it('keeps every default label identical to its serialized chord', () => {
    for (const s of GLOBAL_SHORTCUTS) {
      expect(bindingLabel(s.ctrl, s.shift, s.alt, s.key), s.id).toBe(s.label)
      expect(parseBinding(s.label), s.id).not.toBeNull()
    }
  })

  it('returns null on garbage', () => {
    for (const bad of ['', 'K', 'Ctrl', 'Ctrl+', '+K', 'Foo+K', 'Ctrl+K+J', '++', ' ']) {
      expect(parseBinding(bad), bad).toBeNull()
    }
  })
})

describe('resolveShortcuts (FR-SET-03)', () => {
  it('applies a valid override and keeps every other default', () => {
    const resolved = resolveShortcuts({ 'nav.quickSearch': 'Ctrl+Shift+P' })
    expect(resolved).toHaveLength(GLOBAL_SHORTCUTS.length)
    expect(resolved.find((s) => s.id === 'nav.quickSearch')).toEqual({
      id: 'nav.quickSearch',
      label: 'Ctrl+Shift+P',
      ctrl: true,
      shift: true,
      alt: false,
      key: 'p'
    })
    expect(resolved.find((s) => s.id === 'nav.library')?.label).toBe('Ctrl+1')
    expect(resolved.find((s) => s.id === 'nav.toggleSidebar')?.label).toBe('Ctrl+B')
  })

  it('keeps defaults for unknown ids and unparseable values', () => {
    const resolved = resolveShortcuts({
      'nav.unknown': 'Ctrl+Shift+X',
      'nav.browse': 'garbage',
      'nav.library': 'K'
    })
    expect(resolved).toEqual([...GLOBAL_SHORTCUTS])
  })

  it('an empty override map is identical to the defaults', () => {
    expect(resolveShortcuts({})).toEqual([...GLOBAL_SHORTCUTS])
  })
})

describe('findConflict (FR-SET-03)', () => {
  const list = resolveShortcuts({})

  it('finds an exact chord match', () => {
    const hit = findConflict(list, { ctrl: true, shift: false, alt: false, key: 'b' }, 'nav.library')
    expect(hit?.id).toBe('nav.toggleSidebar')
  })

  it('returns null when nothing holds that chord', () => {
    expect(
      findConflict(list, { ctrl: true, shift: true, alt: false, key: 'z' }, 'nav.library')
    ).toBeNull()
  })

  it('respects exceptId: re-saving a shortcut\'s own chord is not a conflict', () => {
    expect(
      findConflict(list, { ctrl: true, shift: false, alt: false, key: 'b' }, 'nav.toggleSidebar')
    ).toBeNull()
    // …and the key compare is case-insensitive, so "B" still means Ctrl+B.
    expect(
      findConflict(list, { ctrl: true, shift: false, alt: false, key: 'B' }, 'nav.toggleSidebar')
    ).toBeNull()
    expect(
      findConflict(list, { ctrl: true, shift: false, alt: false, key: 'B' }, 'nav.library')?.id
    ).toBe('nav.toggleSidebar')
  })

  it('requires every modifier to match', () => {
    expect(
      findConflict(list, { ctrl: true, shift: true, alt: false, key: 'b' }, 'nav.library')
    ).toBeNull()
    expect(
      findConflict(list, { ctrl: false, shift: false, alt: false, key: 'b' }, 'nav.library')
    ).toBeNull()
  })
})
