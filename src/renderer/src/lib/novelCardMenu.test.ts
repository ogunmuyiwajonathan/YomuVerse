import { describe, expect, it } from 'vitest'

import { menuAnchor, menuFocusIndex, NOVEL_MENU_HEIGHT, NOVEL_MENU_WIDTH } from './novelCardMenu'

describe('menuFocusIndex', () => {
  it('wraps at both ends so the menu is never a dead end', () => {
    expect(menuFocusIndex('ArrowDown', 0, 2)).toBe(1)
    expect(menuFocusIndex('ArrowDown', 1, 2)).toBe(0)
    expect(menuFocusIndex('ArrowUp', 0, 2)).toBe(1)
    expect(menuFocusIndex('ArrowUp', 1, 2)).toBe(0)
  })

  it('jumps to the ends for Home and End', () => {
    expect(menuFocusIndex('Home', 1, 2)).toBe(0)
    expect(menuFocusIndex('End', 0, 2)).toBe(1)
  })

  it('ignores keys it does not own and an empty menu', () => {
    expect(menuFocusIndex('a', 0, 2)).toBeNull()
    expect(menuFocusIndex('ArrowDown', 0, 0)).toBeNull()
  })
})

describe('menuAnchor', () => {
  const size = { width: NOVEL_MENU_WIDTH, height: NOVEL_MENU_HEIGHT }
  const viewport = { width: 1280, height: 720 }

  it('uses the click point while the menu fits', () => {
    expect(menuAnchor({ x: 300, y: 200 }, size, viewport)).toEqual({ left: 300, top: 200 })
  })

  it('pulls the menu back inside the right and bottom edges', () => {
    expect(menuAnchor({ x: 1279, y: 719 }, size, viewport)).toEqual({
      left: 1280 - NOVEL_MENU_WIDTH - 8,
      top: 720 - NOVEL_MENU_HEIGHT - 8
    })
  })

  it('never lets a corner click push the menu off the top-left', () => {
    expect(menuAnchor({ x: 0, y: 0 }, size, viewport)).toEqual({ left: 8, top: 8 })
  })
})
