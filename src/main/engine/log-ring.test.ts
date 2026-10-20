import { describe, expect, it } from 'vitest'

import { createLogRing } from './log-ring.js'

describe('createLogRing', () => {
  it('keeps the most recent lines in order', () => {
    const ring = createLogRing({ limit: 3 })
    for (const line of ['one', 'two', 'three', 'four']) ring.push(line)

    expect(ring.lines()).toEqual(['two', 'three', 'four'])
  })

  it('defaults to the 50 lines D-27 names', () => {
    const ring = createLogRing()
    for (let i = 0; i < 80; i++) ring.push(`line ${i}`)

    const lines = ring.lines()
    expect(lines).toHaveLength(50)
    expect(lines[0]).toBe('line 30')
    expect(lines[49]).toBe('line 79')
  })

  it('scrubs the launch password wherever it appears', () => {
    const ring = createLogRing({ secrets: ['s3cret-launch-password'] })
    ring.push('starting with authPassword=s3cret-launch-password')
    ring.push('s3cret-launch-password s3cret-launch-password')

    expect(ring.lines()).toEqual([
      'starting with authPassword=[redacted]',
      '[redacted] [redacted]'
    ])
  })

  it('ignores short secrets so it cannot shred ordinary text', () => {
    const ring = createLogRing({ secrets: ['a', 'the'] })
    ring.push('the engine is ready')

    expect(ring.lines()).toEqual(['the engine is ready'])
  })

  it('caps a pathological line instead of storing it whole', () => {
    const ring = createLogRing()
    ring.push('x'.repeat(10_000))

    const [line] = ring.lines()
    expect(line).toHaveLength(2_001)
    expect(line.endsWith('…')).toBe(true)
  })

  it('returns a copy, so callers cannot mutate the buffer', () => {
    const ring = createLogRing({ limit: 2 })
    ring.push('one')
    ring.lines().push('tampered')

    expect(ring.lines()).toEqual(['one'])
  })

  it('treats a non-positive limit as one line rather than losing everything', () => {
    const ring = createLogRing({ limit: 0 })
    ring.push('one')
    ring.push('two')

    expect(ring.lines()).toEqual(['two'])
  })
})
