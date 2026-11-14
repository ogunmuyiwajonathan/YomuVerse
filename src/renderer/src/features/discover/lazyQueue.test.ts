import { describe, expect, it } from 'vitest'

import { createLimiter } from './lazyQueue'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

describe('lazy row limiter', () => {
  it('runs at most two tasks at once and starts the rest in order', async () => {
    const limiter = createLimiter(2)
    const a = deferred<string>()
    const b = deferred<string>()
    const c = deferred<string>()
    const seen: string[] = []

    void limiter.run(() => a.promise).then(() => seen.push('a'))
    void limiter.run(() => b.promise).then(() => seen.push('b'))
    void limiter.run(() => c.promise).then(() => seen.push('c'))

    expect(limiter.active).toBe(2)
    expect(limiter.pending).toBe(1)

    a.resolve('a')
    await a.promise
    await Promise.resolve()
    expect(limiter.active).toBe(2)
    expect(limiter.pending).toBe(0)

    b.resolve('b')
    await b.promise
    await Promise.resolve()
    expect(limiter.active).toBe(1)

    c.resolve('c')
    await c.promise
    await Promise.resolve()
    await Promise.resolve()
    expect(seen).toEqual(['a', 'b', 'c'])
    expect(limiter.active).toBe(0)
  })

  it('frees the slot when a task fails', async () => {
    const limiter = createLimiter(1)
    const failed = limiter.run(() => Promise.reject(new Error('nope')))
    await expect(failed).rejects.toThrow('nope')
    expect(limiter.active).toBe(0)
    await expect(limiter.run(() => Promise.resolve('ok'))).resolves.toBe('ok')
  })
})
