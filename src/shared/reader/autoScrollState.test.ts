import { describe, expect, it } from 'vitest'

import {
  createAutoScrollState,
  clearPause,
  isAutoScrolling,
  isPausedBy,
  pauseAutoScroll,
  resumeAutoScroll,
  setAutoScrollSpeed,
  stopAutoScroll,
  toggleAutoScroll,
  type AutoScrollState
} from '@shared/reader/autoScrollState'

const start = (): AutoScrollState => toggleAutoScroll(createAutoScrollState(4))

describe('auto-scroll lifecycle (FR-RDR-14)', () => {
  it('does not scroll until Space starts it', () => {
    const idle = createAutoScrollState()
    expect(idle.running).toBe(false)
    expect(isAutoScrolling(idle)).toBe(false)
    expect(isAutoScrolling(toggleAutoScroll(idle))).toBe(true)
  })

  it('pauses on a wheel turn and resumes on Space', () => {
    const paused = pauseAutoScroll(start(), 'wheel')
    expect(isAutoScrolling(paused)).toBe(false)
    expect(isAutoScrolling(resumeAutoScroll(paused))).toBe(true)
  })

  it('resumes only when the cause stops, not merely because something else changed', () => {
    const paused = pauseAutoScroll(start(), 'wheel')
    // A wheel event that does not move the scroll does not resume anything.
    expect(isAutoScrolling(pauseAutoScroll(paused, 'wheel'))).toBe(false)
    expect(isAutoScrolling(clearPause(paused, 'wheel'))).toBe(true)
  })

  it('keeps the scroll paused while any one cause remains', () => {
    // Wheel over a blurred window: two independent causes.
    const paused = pauseAutoScroll(pauseAutoScroll(start(), 'wheel'), 'blur')
    expect(paused.pausedBy).toEqual(['wheel', 'blur'])
    const focused = clearPause(paused, 'blur')
    expect(isAutoScrolling(focused)).toBe(false)
    expect(isAutoScrolling(clearPause(focused, 'wheel'))).toBe(true)
  })

  it('treats pausing as idempotent and ignores it while stopped', () => {
    const paused = pauseAutoScroll(start(), 'drag')
    expect(pauseAutoScroll(paused, 'drag')).toBe(paused)
    const idle = createAutoScrollState()
    expect(pauseAutoScroll(idle, 'wheel')).toBe(idle)
  })

  it('stops at the end of a chapter without leaving a pause behind', () => {
    const stopped = stopAutoScroll(pauseAutoScroll(start(), 'end'))
    expect(stopped.running).toBe(false)
    expect(stopped.pausedBy).toEqual([])
    // Space after the end starts again (the hook decides whether that means "next chapter").
    expect(isAutoScrolling(toggleAutoScroll(stopped))).toBe(true)
  })

  it('clears every cause when Space resumes explicitly', () => {
    const paused = pauseAutoScroll(pauseAutoScroll(start(), 'key'), 'blur')
    expect(isAutoScrolling(resumeAutoScroll(paused))).toBe(true)
  })
})

describe('stall-aware pause (FR-RDR-34)', () => {
  it('pauses while the next page is missing and resumes by itself when it arrives', () => {
    const stalled = pauseAutoScroll(start(), 'stalled')
    expect(isAutoScrolling(stalled)).toBe(false)
    expect(isPausedBy(stalled, 'stalled')).toBe(true)
    // The image onLoad handler clears the reason; no key press needed.
    expect(isAutoScrolling(clearPause(stalled, 'stalled'))).toBe(true)
  })

  it('does not resume from a stall while the user has also paused it', () => {
    const both = pauseAutoScroll(pauseAutoScroll(start(), 'wheel'), 'stalled')
    expect(isAutoScrolling(clearPause(both, 'stalled'))).toBe(false)
    expect(isAutoScrolling(clearPause(both, 'wheel'))).toBe(false)
  })
})

describe('speed while scrolling (FR-RDR-13)', () => {
  it('clamps the slider position to 1..10 and keeps state identity otherwise', () => {
    const state = start()
    expect(setAutoScrollSpeed(state, 7).speedStep).toBe(7)
    expect(setAutoScrollSpeed(state, 0).speedStep).toBe(1)
    expect(setAutoScrollSpeed(state, 99).speedStep).toBe(10)
    expect(setAutoScrollSpeed(state, 4)).toBe(state)
  })

  it('does not stop or unpause the scroll when the speed changes', () => {
    const paused = pauseAutoScroll(start(), 'wheel')
    const faster = setAutoScrollSpeed(paused, 8)
    expect(faster.running).toBe(true)
    expect(faster.pausedBy).toEqual(['wheel'])
  })
})
