import { describe, expect, it } from 'vitest'

import { createLatest } from './latest'

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (cause: unknown) => void } {
  let resolve!: (value: T) => void
  let reject!: (cause: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

describe('createLatest', () => {
  it('a stale response never overwrites a newer one', async () => {
    const latest = createLatest<string>()
    const slow = deferred<string>()
    const fast = deferred<string>()

    const slowRun = latest.run(slow.promise)
    const fastRun = latest.run(fast.promise)

    // The newer request answers first, the older one finishes last.
    fast.resolve('manga results')
    slow.resolve('ma results')

    await expect(fastRun).resolves.toBe('manga results')
    await expect(slowRun).resolves.toBeNull()
    expect(latest.generation).toBe(2)
  })

  it('a stale failure is swallowed, a current one is not', async () => {
    const latest = createLatest<string>()
    const slow = deferred<string>()
    const fast = deferred<string>()

    const slowRun = latest.run(slow.promise)
    const fastRun = latest.run(fast.promise)

    slow.promise.catch(() => undefined)
    fast.promise.catch(() => undefined)
    fast.resolve('ok')
    slow.reject(new Error('old failure'))

    await expect(fastRun).resolves.toBe('ok')
    await expect(slowRun).resolves.toBeNull()

    const failing = latest.run(Promise.reject(new Error('current failure')))
    await expect(failing).rejects.toThrow('current failure')
  })
})
