import { describe, expect, it } from 'vitest'

import { clampMenuPoint, itemMenuSize } from './itemContextMenuGeometry'

/** The menu is portalled to the body, so its geometry is tested as pure maths, not markup. */
describe('item context menu geometry', () => {
  it('sizes the panel from its rows', () => {
    expect(itemMenuSize(3)).toEqual({ width: 232, height: 116 })
    expect(itemMenuSize(6).height).toBeGreaterThan(itemMenuSize(3).height)
  })

  it('opens at the pointer when there is room', () => {
    expect(clampMenuPoint({ x: 400, y: 300 }, itemMenuSize(3), { width: 1280, height: 720 })).toEqual({
      left: 400,
      top: 300
    })
  })

  it('pulls the panel back inside both edges before painting it', () => {
    const size = itemMenuSize(3)
    const right = clampMenuPoint({ x: 1275, y: 715 }, size, { width: 1280, height: 720 })
    expect(right.left).toBe(1280 - size.width - 8)
    expect(right.top).toBe(720 - size.height - 8)
    const left = clampMenuPoint({ x: 0, y: -20 }, size, { width: 1280, height: 720 })
    expect(left).toEqual({ left: 8, top: 8 })
  })
})
