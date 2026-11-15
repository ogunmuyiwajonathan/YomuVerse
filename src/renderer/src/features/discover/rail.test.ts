import { describe, expect, it } from 'vitest'

import {
  DRAG_THRESHOLD_PX,
  RAIL_FADE_PX,
  clampScroll,
  edgeState,
  isDragStart,
  railMask,
  snapIndex,
  snapLeft,
  stepFor,
  stepTarget
} from './rail'

describe('rail maths', () => {
  it('treats a press as a click until the pointer passes the drag threshold', () => {
    expect(isDragStart(100, 100 + DRAG_THRESHOLD_PX)).toBe(false)
    expect(isDragStart(100, 100 + DRAG_THRESHOLD_PX + 1)).toBe(true)
    expect(isDragStart(100, 94)).toBe(true)
  })

  it('maps only Left/Right keys to a step', () => {
    expect(stepFor('ArrowLeft')).toBe(-1)
    expect(stepFor('ArrowRight')).toBe(1)
    expect(stepFor('Enter')).toBe(0)
    expect(stepFor('ArrowUp')).toBe(0)
  })

  it('snaps to the nearest card and stays inside the strip', () => {
    expect(snapIndex(0, 152, 10)).toBe(0)
    expect(snapIndex(70, 152, 10)).toBe(0)
    expect(snapIndex(150, 152, 10)).toBe(1)
    expect(snapIndex(99999, 152, 10)).toBe(9)
    expect(snapIndex(10, 0, 5)).toBe(0)
  })

  it('never scrolls past either end', () => {
    expect(snapLeft(999, 152, 800, 1600)).toBe(800)
    expect(clampScroll(-40, 800, 1600)).toBe(0)
    expect(clampScroll(5000, 800, 1600)).toBe(800)
    expect(clampScroll(300, 800, 700)).toBe(0)
  })

  it('steps by a viewport and reports which edges still have content', () => {
    expect(stepTarget(0, 800, 1600, 1)).toBe(680)
    expect(stepTarget(800, 800, 1600, 1)).toBe(800)
    expect(stepTarget(0, 800, 1600, -1)).toBe(0)
    expect(edgeState(0, 800, 1600)).toEqual({ start: true, end: false })
    expect(edgeState(800, 800, 1600)).toEqual({ start: false, end: true })
    expect(edgeState(0, 800, 700)).toEqual({ start: true, end: true })
  })

  it('masks only the edges that still have cards past them, over the page gutter', () => {
    expect(RAIL_FADE_PX).toBe(24)
    // Both ends reached: no mask at all.
    expect(railMask(true, true)).toBeUndefined()
    // Mid-row: fade over the gutter at both ends.
    expect(railMask(false, false)).toBe(
      'linear-gradient(to right, transparent 0px, black 24px, black calc(100% - 24px), transparent 100%)'
    )
    // At the start: only the trailing edge fades, and the mask covers the rest fully.
    expect(railMask(true, false)).toBe(
      'linear-gradient(to right, black 0px, black calc(100% - 24px), transparent 100%)'
    )
    // At the end: only the leading edge fades.
    expect(railMask(false, true)).toBe('linear-gradient(to right, transparent 0px, black 24px, black 100%)')
  })
})
