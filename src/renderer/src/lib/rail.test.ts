import { describe, expect, it } from 'vitest'

import {
  DRAG_THRESHOLD_PX,
  RAIL_FADE_PX,
  RAIL_FEEL,
  RAIL_FEEL_DEFAULTS,
  RAIL_WINDOW_OVERSCAN,
  RAIL_WINDOW_THRESHOLD,
  clampScroll,
  glideDuration,
  glideOffset,
  edgeState,
  flingDistance,
  isDragStart,
  isPlainVerticalWheel,
  keyTarget,
  railFeelVersion,
  railKeyAction,
  railMask,
  railWindow,
  resetRailFeel,
  setRailFeel,
  settleLeft,
  snapIndex,
  snapLeft,
  snapTarget,
  stepTarget,
  subscribeRailFeel,
  velocityFromSamples
} from './rail'

describe('rail maths', () => {
  it('treats a press as a click until the pointer passes the drag threshold', () => {
    expect(isDragStart(100, 100 + DRAG_THRESHOLD_PX)).toBe(false)
    expect(isDragStart(100, 100 + DRAG_THRESHOLD_PX + 1)).toBe(true)
    expect(isDragStart(100, 94)).toBe(true)
  })

  it('claims Left/Right and Home/End, and nothing else', () => {
    expect(railKeyAction('ArrowLeft')).toBe('prev')
    expect(railKeyAction('ArrowRight')).toBe('next')
    expect(railKeyAction('Home')).toBe('start')
    expect(railKeyAction('End')).toBe('end')
    // Typing and every other key keep their normal meaning inside a strip.
    expect(railKeyAction('Enter')).toBeNull()
    expect(railKeyAction('ArrowUp')).toBeNull()
    expect(railKeyAction('a')).toBeNull()
    expect(railKeyAction(' ')).toBeNull()
  })

  it('steps one card per key on a poster row', () => {
    // 13 cards of 140 px + 12 px gap in an 800 px viewport: 2 678 px of travel.
    const stride = 152
    const width = 800
    const scrollWidth = 3478
    expect(keyTarget('next', 0, width, scrollWidth, stride)).toBe(stride)
    expect(keyTarget('next', stride, width, scrollWidth, stride)).toBe(stride * 2)
    expect(keyTarget('prev', stride * 2, width, scrollWidth, stride)).toBe(stride)
    // A press from a half-way position lands on the next card edge, not a half card off.
    expect(keyTarget('next', stride * 2 + 60, width, scrollWidth, stride)).toBe(stride * 3)
    // Both ends are hard stops, never a bounce or an overshoot.
    expect(keyTarget('prev', 0, width, scrollWidth, stride)).toBe(0)
    expect(keyTarget('next', 2678, width, scrollWidth, stride)).toBe(2678)
    expect(keyTarget('start', stride * 5, width, scrollWidth, stride)).toBe(0)
    expect(keyTarget('end', 0, width, scrollWidth, stride)).toBe(2678)
  })

  it('steps a viewport on a strip whose children vary, and Home/End still land on its ends', () => {
    // Chips have no card stride, so `step` is 0 and the step is a viewport less a card of overlap.
    expect(keyTarget('next', 0, 800, 1600, 0)).toBe(680)
    expect(keyTarget('prev', 800, 800, 1600, 0)).toBe(120)
    expect(keyTarget('prev', 0, 800, 1600, 0)).toBe(0)
    expect(keyTarget('next', 680, 800, 1600, 0)).toBe(800)
    expect(keyTarget('end', 0, 800, 1600, 0)).toBe(800)
    expect(keyTarget('start', 800, 800, 1600, 0)).toBe(0)
    // A strip that does not overflow cannot move at all.
    expect(keyTarget('next', 0, 800, 700, 0)).toBe(0)
    expect(keyTarget('end', 0, 800, 700, 152)).toBe(0)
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

describe('rail release feel', () => {
  it('pins the defaults the owner asked for', () => {
    expect(RAIL_FEEL).toEqual({
      dragThresholdPx: 5,
      velocityWindowMs: 100,
      friction: 0.94,
      minVelocity: 0.02,
      maxFlingCards: 5,
      snapMs: 200,
      hoverScale: 1.05,
      hoverMs: 200
    })
    expect(DRAG_THRESHOLD_PX).toBe(RAIL_FEEL.dragThresholdPx)
  })

  it('separates a wobble from a drag at exactly 5 px', () => {
    // 4 px is still a click, 6 px is a drag (the brief's numbers).
    expect(isDragStart(200, 196)).toBe(false)
    expect(isDragStart(200, 195)).toBe(false)
    expect(isDragStart(200, 194)).toBe(true)
    expect(isDragStart(200, 206)).toBe(true)
    expect(isDragStart(200, 193)).toBe(true)
  })

  it('reads release velocity from the last 100 ms of samples', () => {
    const samples = [
      { t: 0, x: 0 },
      { t: 180, x: 40 }, // outside the window, must not count
      { t: 260, x: 60 },
      { t: 280, x: 80 },
      { t: 300, x: 100 }
    ]
    // The 100 ms window keeps 260, 280, 300: 40 px over 40 ms = 1 px/ms.
    expect(velocityFromSamples(samples, 300)).toBeCloseTo(1, 5)
    // A single sample cannot imply a velocity.
    expect(velocityFromSamples([{ t: 300, x: 10 }], 300)).toBe(0)
    // A stale burst is not a fling.
    expect(velocityFromSamples(samples, 900)).toBe(0)
  })

  it('lands in the same place at 60 Hz and 144 Hz', () => {
    // The glide is one closed-form curve sampled per frame, so the total does not drift with the
    // refresh rate (a per-frame Euler sum did: the two rates differed by 9 px).
    const glide = (frameMs: number): { distance: number; duration: number } => {
      const velocity = 2 // px/ms
      const duration = glideDuration(velocity)
      let elapsed = 0
      while (elapsed < duration) elapsed += frameMs
      return {
        distance: Math.abs(glideOffset(velocity, Math.min(elapsed, duration))),
        duration: Math.min(elapsed, duration)
      }
    }
    const at60 = glide(1000 / 60)
    const at144 = glide(1000 / 144)
    expect(Math.abs(at60.distance - at144.distance)).toBeLessThan(1)
    expect(Math.abs(at60.duration - at144.duration)).toBeLessThan(2)
    // The curve decelerates: the first 50 ms travel further than the last 50 ms.
    expect(glideOffset(2, 50)).toBeGreaterThan(glideOffset(2, 150) - glideOffset(2, 100))
  })

  it('caps a fling at five cards and keeps its direction', () => {
    const stride = 152
    expect(flingDistance(0.5, stride)).toBeCloseTo(0.5 * (1000 / 60) / 0.06, 1)
    expect(flingDistance(20, stride)).toBe(stride * RAIL_FEEL.maxFlingCards)
    expect(flingDistance(-20, stride)).toBe(-stride * RAIL_FEEL.maxFlingCards)
    expect(flingDistance(2, 0)).toBe(0)
  })

  it('settles on a card edge, hard-stop at both ends', () => {
    // Nearest edge wins; the ends clamp to 0 and max instead of overshooting.
    expect(snapTarget(70, 152, 800, 1600)).toBe(0)
    expect(snapTarget(150, 152, 800, 1600)).toBe(152)
    expect(snapTarget(-40, 152, 800, 1600)).toBe(0)
    expect(snapTarget(9999, 152, 800, 1600)).toBe(800)
    // No card width to snap to: stay where the drag left it.
    expect(snapTarget(410, 0, 800, 1600)).toBe(410)
  })

  it('snaps instantly under reduced motion and eases otherwise', () => {
    // duration 0 is the reduced-motion path: one step, no easing.
    expect(settleLeft(100, 152, 0, 0)).toBe(152)
    expect(settleLeft(100, 152, 999, 0)).toBe(152)
    // 200 ms ease-out: halfway in time is already most of the way in space.
    const half = settleLeft(0, 100, RAIL_FEEL.snapMs / 2, RAIL_FEEL.snapMs)
    expect(half).toBeGreaterThan(50)
    expect(half).toBeLessThan(100)
    expect(settleLeft(0, 100, RAIL_FEEL.snapMs, RAIL_FEEL.snapMs)).toBe(100)
  })

  it('lets a plain vertical wheel belong to the page', () => {
    expect(isPlainVerticalWheel(0, 120, false)).toBe(true)
    expect(isPlainVerticalWheel(4, 120, false)).toBe(true)
    // A touchpad's horizontal gesture, and Shift+wheel, are the rail's own.
    expect(isPlainVerticalWheel(90, 8, false)).toBe(false)
    expect(isPlainVerticalWheel(0, 120, true)).toBe(false)
  })
})

describe('rail windowing', () => {
  it('mounts every child up to the threshold', () => {
    expect(RAIL_WINDOW_THRESHOLD).toBe(60)
    expect(railWindow(0, 152, 958, 60)).toEqual({ start: 0, end: 60, windowed: false })
    expect(railWindow(4000, 152, 958, 12)).toEqual({ start: 0, end: 12, windowed: false })
    // Nothing to measure (chips of varying width) and nothing to show.
    expect(railWindow(900, 0, 958, 120)).toEqual({ start: 0, end: 120, windowed: false })
    expect(railWindow(0, 152, 0, 120)).toEqual({ start: 0, end: 120, windowed: false })
    expect(railWindow(0, 152, 958, 0)).toEqual({ start: 0, end: 0, windowed: false })
  })

  it('renders the visible run plus the overscan on both sides', () => {
    expect(RAIL_WINDOW_OVERSCAN).toBe(8)
    // 958 px of rail over a 152 px stride shows 7 cards; 8 either side makes 16 from the first.
    expect(railWindow(0, 152, 958, 300)).toEqual({ start: 0, end: 16, windowed: true })
    // 100 cards in: 92 … 116.
    expect(railWindow(15_200, 152, 958, 300)).toEqual({ start: 92, end: 116, windowed: true })
    // The end clamps instead of running past the last card.
    const atEnd = railWindow(45_448, 152, 958, 300)
    expect(atEnd.end).toBe(300)
    expect(atEnd.start).toBe(291)
    expect(atEnd.windowed).toBe(true)
    // A narrower strip shows fewer cards, so the window shrinks with it.
    expect(railWindow(0, 152, 300, 300).end).toBe(11)
  })

  it('keeps the window inside the list for any scroll position', () => {
    for (const left of [0, 1, 151, 152, 9999, 45_000, 1e9, -500]) {
      const { start, end } = railWindow(left, 152, 958, 300)
      expect(start).toBeGreaterThanOrEqual(0)
      expect(end).toBeLessThanOrEqual(300)
      expect(end).toBeGreaterThan(start)
    }
  })

  it('takes a custom overscan', () => {
    expect(railWindow(15_200, 152, 958, 300, 0)).toEqual({ start: 100, end: 108, windowed: true })
    expect(railWindow(0, 152, 958, 61, 0)).toEqual({ start: 0, end: 8, windowed: true })
  })
})

describe('rail feel tuning', () => {
  it('starts at the brief’s numbers and can be returned to them', () => {
    expect(RAIL_FEEL_DEFAULTS.dragThresholdPx).toBe(5)
    expect(RAIL_FEEL_DEFAULTS.velocityWindowMs).toBe(100)
    expect(RAIL_FEEL_DEFAULTS.friction).toBeCloseTo(0.94)
    expect(RAIL_FEEL_DEFAULTS.maxFlingCards).toBe(5)
    expect(RAIL_FEEL_DEFAULTS.snapMs).toBe(200)
    expect(RAIL_FEEL_DEFAULTS.hoverScale).toBeCloseTo(1.05)
    expect(RAIL_FEEL_DEFAULTS.hoverMs).toBe(200)
    // The defaults are a snapshot: patching the live object must not move them.
    setRailFeel({ dragThresholdPx: 12, hoverScale: 1.1 })
    expect(RAIL_FEEL.dragThresholdPx).toBe(12)
    expect(RAIL_FEEL_DEFAULTS.dragThresholdPx).toBe(5)
    resetRailFeel()
    expect(RAIL_FEEL).toEqual(RAIL_FEEL_DEFAULTS)
  })

  it('reads the live threshold, so the dev panel changes the next drag', () => {
    expect(isDragStart(100, 94)).toBe(true)
    setRailFeel({ dragThresholdPx: 10 })
    expect(isDragStart(100, 94)).toBe(false)
    expect(isDragStart(100, 89)).toBe(true)
    resetRailFeel()
  })

  it('tells every rail when a value changes, and only then', () => {
    let calls = 0
    const stop = subscribeRailFeel(() => {
      calls += 1
    })
    const before = railFeelVersion()
    setRailFeel({ snapMs: 240 })
    expect(calls).toBe(1)
    expect(railFeelVersion()).toBe(before + 1)
    resetRailFeel()
    expect(calls).toBe(2)
    stop()
    setRailFeel({ snapMs: 200 })
    expect(calls).toBe(2)
  })
})