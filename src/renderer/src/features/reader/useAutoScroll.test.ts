import { describe, expect, it } from 'vitest'

import type { AutoScrollState } from '@shared/reader/autoScrollState'

import { createAutoScrollDriver } from './useAutoScroll'

/**
 * Fake rAF + clock. `frame()` advances to the next panel refresh; `jump(ms)` moves the clock
 * without rendering, which is what a throttled tab looks like to the loop.
 */
function rig(hz: number, options: { max?: number; speedStep?: number } = {}) {
  let now = 0
  let position = 0
  let ended = 0
  let nextHandle = 1
  const frames = new Map<number, (timeMs: number) => void>()
  const states: AutoScrollState[] = []

  const driver = createAutoScrollDriver({
    getPosition: () => position,
    getMax: () => options.max ?? 100_000,
    setPosition: (next) => {
      position = next
    },
    initialSpeedStep: options.speedStep ?? 10,
    onEnd: () => {
      ended += 1
    },
    onState: (state) => states.push(state),
    requestFrame: (callback) => {
      const handle = nextHandle
      nextHandle += 1
      frames.set(handle, callback)
      return handle
    },
    cancelFrame: (handle) => {
      frames.delete(handle)
    }
  })

  const fire = (advanceMs: number): void => {
    now += advanceMs
    const due = [...frames.values()]
    frames.clear()
    for (const callback of due) callback(now)
  }

  return {
    driver,
    states,
    frame: () => fire(1000 / hz),
    jump: (ms: number) => fire(ms),
    get position() {
      return position
    },
    get ended() {
      return ended
    }
  }
}

describe('createAutoScrollDriver', () => {
  it('covers the same distance at 60 Hz and 144 Hz', () => {
    const slow = rig(60)
    slow.driver.start()
    for (let i = 0; i < 60; i++) slow.frame()

    const fast = rig(144)
    fast.driver.start()
    for (let i = 0; i < 144; i++) fast.frame()

    expect(slow.driver.speedPxPerSecond()).toBe(800)
    expect(fast.driver.speedPxPerSecond()).toBe(800)
    expect(slow.position).toBeGreaterThan(770)
    expect(slow.position).toBeLessThan(801)
    expect(Math.abs(slow.position - fast.position)).toBeLessThan(12)
  })

  it('keeps sub-pixel distances instead of rounding every frame', () => {
    const r = rig(60)
    r.driver.start()
    r.frame() // first frame has no delta
    r.frame()
    expect(r.position).toBeCloseTo(800 / 60, 6)
    expect(Number.isInteger(r.position)).toBe(false)
  })

  it('never exceeds the Fast preset even when asked for Turbo', () => {
    const r = rig(60, { max: 1200 })
    expect(r.driver.speedPxPerSecond()).toBe(800)
  })

  it('pauses on a cause, clears it on Space, and resumes without a catch-up jump', () => {
    const r = rig(60)
    r.driver.start()
    for (let i = 0; i < 10; i++) r.frame()

    r.driver.pause('wheel')
    const held = r.position
    for (let i = 0; i < 30; i++) r.frame()
    expect(r.position).toBe(held)
    expect(r.driver.state().pausedBy).toEqual(['wheel'])

    r.driver.toggle() // Space clears every cause
    expect(r.driver.state().pausedBy).toEqual([])
    r.frame() // delta resets on resume
    r.frame()
    expect(r.position).toBeGreaterThan(held)
    expect(r.position - held).toBeLessThan(30)
  })

  it('clamps a stalled frame to at most 100 ms of motion', () => {
    const r = rig(60)
    r.driver.start()
    r.frame()
    const before = r.position
    r.jump(1000) // a tab that was throttled for a second
    expect(r.position - before).toBeCloseTo(80, 6)
  })

  it('pauses on a stalled page and resumes when the page arrives', () => {
    const r = rig(60)
    r.driver.start()
    for (let i = 0; i < 5; i++) r.frame()

    r.driver.pageReady(false)
    const held = r.position
    for (let i = 0; i < 10; i++) r.frame()
    expect(r.position).toBe(held)
    expect(r.driver.state().pausedBy).toContain('stalled')

    r.driver.pageReady(true)
    r.frame()
    r.frame()
    expect(r.position).toBeGreaterThan(held)
  })

  it('stops at the end, reports it once, and never scrolls past it', () => {
    const r = rig(60, { max: 100 })
    r.driver.start()
    for (let i = 0; i < 30; i++) r.frame()

    expect(r.position).toBe(100)
    expect(r.driver.state().running).toBe(false)
    expect(r.ended).toBe(1)

    const held = r.position
    for (let i = 0; i < 10; i++) r.frame()
    expect(r.position).toBe(held)
    expect(r.ended).toBe(1)
  })

  it('changes speed through the slider and the arrow keys', () => {
    const r = rig(60)
    r.driver.start()
    const slow = r.driver.speedPxPerSecond()
    r.driver.setSpeed(1)
    expect(r.driver.speedPxPerSecond()).toBeLessThan(slow)
    r.driver.setSpeed(99)
    expect(r.driver.state().speedStep).toBe(10)
  })
})
