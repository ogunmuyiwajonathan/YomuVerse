import { describe, expect, it } from 'vitest'

import { createKeepAwake, type PowerSaveBlockerLike } from './keepAwake'

function fakeBlocker(): PowerSaveBlockerLike & {
  starts: number
  stops: number[]
  started: Set<number>
  nextId: number
} {
  const fake = {
    starts: 0,
    stops: [] as number[],
    started: new Set<number>(),
    nextId: 1,
    start(_type: 'prevent-display-sleep'): number {
      fake.starts += 1
      const id = fake.nextId
      fake.nextId += 1
      fake.started.add(id)
      return id
    },
    stop(id: number): void {
      fake.stops.push(id)
      fake.started.delete(id)
    },
    isStarted(id: number): boolean {
      return fake.started.has(id)
    }
  }
  return fake
}

describe('keep awake (FR-RDR-39)', () => {
  it('starts exactly one blocker and reports active', () => {
    const blocker = fakeBlocker()
    const keepAwake = createKeepAwake(blocker)

    expect(keepAwake.set(true)).toBe(true)
    expect(blocker.starts).toBe(1)
    expect(keepAwake.active()).toBe(true)

    expect(keepAwake.set(true)).toBe(true)
    expect(blocker.starts).toBe(1)
  })

  it('stops the blocker on off, and off twice is harmless', () => {
    const blocker = fakeBlocker()
    const keepAwake = createKeepAwake(blocker)

    keepAwake.set(true)
    expect(keepAwake.set(false)).toBe(false)
    expect(blocker.stops).toHaveLength(1)
    expect(keepAwake.active()).toBe(false)

    expect(keepAwake.set(false)).toBe(false)
    expect(blocker.stops).toHaveLength(1)
  })

  it('release stops an active blocker and is safe to call twice', () => {
    const blocker = fakeBlocker()
    const keepAwake = createKeepAwake(blocker)

    keepAwake.set(true)
    keepAwake.release()
    keepAwake.release()
    expect(blocker.stops).toHaveLength(1)
    expect(keepAwake.active()).toBe(false)
  })

  it('replaces a blocker that stopped underneath it', () => {
    const blocker = fakeBlocker()
    const keepAwake = createKeepAwake(blocker)

    keepAwake.set(true)
    const first = blocker.nextId - 1
    blocker.started.delete(first)

    expect(keepAwake.active()).toBe(false)
    expect(keepAwake.set(true)).toBe(true)
    expect(blocker.starts).toBe(2)
    expect(keepAwake.active()).toBe(true)
  })
})
