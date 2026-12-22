import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createForwardController,
  createTourDirectorCore,
  FORWARD_CAP_MS,
  type TourCursorState,
  type TourStepRun
} from './useTourDirector'
import type { TourStep } from './steps'

function stepWith(script: NonNullable<TourStep['script']>): TourStep {
  return {
    id: 'test-step',
    tour: 'app',
    kind: 'info',
    anchor: 'a',
    placement: 'auto',
    title: 'Test',
    body: 'Test body',
    script
  }
}

describe('tour director core', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('cancels an in-flight run, hiding the cursor and clearing the highlight', async () => {
    const cursors: TourCursorState[] = []
    const highlights: (string | null)[] = []
    const core = createTourDirectorCore({
      getReducedMotion: () => false,
      navigate: vi.fn(),
      onHighlight: (anchor) => highlights.push(anchor),
      onCursor: (cursor) => cursors.push(cursor)
    })
    const result = core.runStep(stepWith([{ type: 'wait', ms: 5000 }]), true)
    expect(core.isRunning()).toBe(true)
    core.cancel()
    await expect(result).resolves.toBe(false)
    expect(core.isRunning()).toBe(false)
    expect(highlights.at(-1)).toBeNull()
    expect(cursors.at(-1)?.visible).toBe(false)
  })

  it('accelerate() wakes a long wait so the run finishes immediately', async () => {
    const core = createTourDirectorCore({
      getReducedMotion: () => false,
      navigate: vi.fn(),
      onHighlight: vi.fn(),
      onCursor: vi.fn()
    })
    const result = core.runStep(stepWith([{ type: 'wait', ms: 5000 }]), false)
    core.accelerate()
    await expect(result).resolves.toBe(true)
    expect(core.isRunning()).toBe(false)
  })

  it('returns false when another runStep supersedes it, and the second run completes', async () => {
    const core = createTourDirectorCore({
      getReducedMotion: () => false,
      navigate: vi.fn(),
      onHighlight: vi.fn(),
      onCursor: vi.fn()
    })
    const first = core.runStep(stepWith([{ type: 'wait', ms: 5000 }]), true)
    const second = core.runStep(stepWith([]), true)
    await expect(first).resolves.toBe(false)
    await expect(second).resolves.toBe(true)
    expect(core.isRunning()).toBe(false)
  })

  it('only fast-forwards a later wait after accelerate, keeping the script order', async () => {
    const order: string[] = []
    const core = createTourDirectorCore({
      getReducedMotion: () => false,
      navigate: (route) => order.push(`nav:${route}`),
      onHighlight: vi.fn(),
      onCursor: vi.fn()
    })
    const result = core.runStep(
      stepWith([
        { type: 'navigate', route: '/library' },
        { type: 'wait', ms: 5000 }
      ]),
      false
    )
    // The navigate settles in 450 ms; accelerate before that wakes its wait. The later 5000 ms
    // wait is then capped to a fast-forward, so only its short timer has to run out.
    core.accelerate()
    await vi.advanceTimersByTimeAsync(1000)
    await expect(result).resolves.toBe(true)
    expect(order).toEqual(['nav:/library'])
    core.accelerate() // no active run: safe no-op
  })
})

describe('forward controller', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function makeRun(stepIndex: number): {
    run: TourStepRun
    resolve: (ok: boolean) => void
  } {
    let settle: (ok: boolean) => void = () => undefined
    const promise = new Promise<boolean>((resolve) => {
      settle = resolve
    })
    return { run: { stepIndex, promise }, resolve: settle }
  }

  function makeController(overrides: Partial<Parameters<typeof createForwardController>[0]> = {}) {
    const accelerate = vi.fn()
    const cancel = vi.fn()
    const advance = vi.fn()
    const state = { stepIndex: 2, card: false }
    let run: TourStepRun | null = null
    const controller = createForwardController({
      accelerate,
      cancel,
      advance,
      getRun: () => run,
      getStepIndex: () => state.stepIndex,
      isCard: () => state.card,
      ...overrides
    })
    return {
      controller,
      accelerate,
      cancel,
      advance,
      state,
      setRun: (next: TourStepRun | null) => {
        run = next
      }
    }
  }

  it('advances immediately when the step is a card or nothing is running', () => {
    const { controller, accelerate, advance, state, setRun } = makeController()
    controller.next()
    expect(advance).toHaveBeenCalledTimes(1)
    expect(accelerate).not.toHaveBeenCalled()

    state.card = true
    state.stepIndex = 0
    setRun(makeRun(0).run)
    controller.next()
    expect(advance).toHaveBeenCalledTimes(2)
    expect(accelerate).not.toHaveBeenCalled()
    expect(controller.isForwarding()).toBe(false)
  })

  it('ignores a stale run from another step', () => {
    const { controller, accelerate, advance, setRun } = makeController()
    setRun(makeRun(1).run)
    controller.next()
    expect(advance).toHaveBeenCalledTimes(1)
    expect(accelerate).not.toHaveBeenCalled()
  })

  it('accelerates the in-flight run and advances only after it settles', async () => {
    const { accelerate, cancel, advance, setRun } = makeController()
    const { run, resolve } = makeRun(2)
    setRun(run)
    const changes: boolean[] = []
    const withChange = makeController({ onForwardingChange: (on) => changes.push(on) })
    withChange.setRun(run)
    withChange.controller.next()
    expect(withChange.accelerate).toHaveBeenCalledTimes(1)
    expect(withChange.advance).not.toHaveBeenCalled()
    expect(withChange.controller.isForwarding()).toBe(true)
    expect(changes).toEqual([true])

    // Repeated Next while forwarding is ignored.
    withChange.controller.next()
    expect(withChange.accelerate).toHaveBeenCalledTimes(1)

    resolve(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(withChange.advance).toHaveBeenCalledTimes(1)
    expect(withChange.controller.isForwarding()).toBe(false)
    expect(changes).toEqual([true, false])
    expect(cancel).not.toHaveBeenCalled()
    expect(advance).not.toHaveBeenCalled()
    expect(accelerate).not.toHaveBeenCalled()
  })

  it('cancels a stuck run at the hard cap and advances anyway', async () => {
    const { controller, accelerate, cancel, advance, setRun } = makeController()
    const { run, resolve } = makeRun(2)
    setRun(run)
    controller.next()
    expect(accelerate).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(FORWARD_CAP_MS - 1)
    expect(advance).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(advance).toHaveBeenCalledTimes(1)
    expect(controller.isForwarding()).toBe(false)
    // A late resolution of the cancelled run must not advance again.
    resolve(false)
    await Promise.resolve()
    await Promise.resolve()
    expect(advance).toHaveBeenCalledTimes(1)
  })

  it('clear() drops a pending advance and its cap timer', async () => {
    const { controller, cancel, advance, setRun } = makeController()
    const { run, resolve } = makeRun(2)
    setRun(run)
    controller.next()
    controller.clear()
    expect(controller.isForwarding()).toBe(false)
    resolve(true)
    await Promise.resolve()
    await Promise.resolve()
    vi.advanceTimersByTime(FORWARD_CAP_MS)
    expect(advance).not.toHaveBeenCalled()
    expect(cancel).not.toHaveBeenCalled()
  })

  it('does not advance if the step changed while the run was settling', async () => {
    const { controller, advance, setRun, state } = makeController()
    const { run, resolve } = makeRun(2)
    setRun(run)
    controller.next()
    state.stepIndex = 3
    resolve(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(advance).not.toHaveBeenCalled()
    expect(controller.isForwarding()).toBe(false)
  })
})
