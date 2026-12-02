import { describe, expect, it } from 'vitest'

import { GLOBAL_SHORTCUTS, resolveShortcuts } from './shortcuts'
import { appKeyRows } from './appKeys'

describe('appKeyRows (FR-UI-07)', () => {
  it('shows every registered shortcut with a human name', () => {
    const rows = appKeyRows()
    expect(rows).toHaveLength(GLOBAL_SHORTCUTS.length)
    expect(rows[0]).toEqual({ keys: 'Ctrl+1', action: 'Library' })
    expect(rows.find((row) => row.keys === 'Ctrl+K')?.action).toBe('Quick search')
    expect(rows.find((row) => row.keys === 'Ctrl+B')?.action).toBe(
      'Collapse or expand the sidebar'
    )
  })

  it('falls back to the id when a shortcut has no friendly name', () => {
    expect(
      appKeyRows([{ id: 'nav.unknown', label: 'X', ctrl: true, shift: false, alt: false, key: 'x' }])
    ).toEqual([{ keys: 'X', action: 'nav.unknown' }])
  })

  it('shows the rebound chord when given the resolved list (FR-SET-03)', () => {
    const rows = appKeyRows(resolveShortcuts({ 'nav.quickSearch': 'Ctrl+Shift+P' }))
    expect(rows.find((row) => row.action === 'Quick search')?.keys).toBe('Ctrl+Shift+P')
    // Untouched ids keep their defaults.
    expect(rows.find((row) => row.action === 'Library')?.keys).toBe('Ctrl+1')
  })
})
