import { describe, expect, it } from 'vitest'

import { zoomIntentFor } from './shellZoom'

describe('zoomIntentFor', () => {
  it('maps the plus chord, including the unshifted equals key', () => {
    expect(zoomIntentFor('+', 'Equal')).toBe('in')
    expect(zoomIntentFor('=', 'Equal')).toBe('in')
    expect(zoomIntentFor('+', 'NumpadAdd')).toBe('in')
  })

  it('maps the minus chord', () => {
    expect(zoomIntentFor('-', 'Minus')).toBe('out')
    expect(zoomIntentFor('_', 'Minus')).toBe('out')
    expect(zoomIntentFor('-', 'NumpadSubtract')).toBe('out')
  })

  it('maps zero to reset rather than a relative step', () => {
    expect(zoomIntentFor('0', 'Digit0')).toBe('reset')
    expect(zoomIntentFor('0', 'Numpad0')).toBe('reset')
  })

  it('leaves every other key alone so typing and reader shortcuts are untouched', () => {
    expect(zoomIntentFor('a', 'KeyA')).toBeNull()
    expect(zoomIntentFor('ArrowDown', 'ArrowDown')).toBeNull()
    expect(zoomIntentFor('1', 'Digit1')).toBeNull()
  })
})
