import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { debounce } from './debounce'

describe('debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('calls only the last value once the delay settles', () => {
    const spy = vi.fn()
    const run = debounce(spy, 400)

    run('a')
    run('ab')
    run('abc')
    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(399)
    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith('abc')
  })

  it('restarts the delay on every keystroke', () => {
    const spy = vi.fn()
    const run = debounce(spy, 400)

    run('a')
    vi.advanceTimersByTime(300)
    run('ab')
    vi.advanceTimersByTime(300)
    expect(spy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(100)
    expect(spy).toHaveBeenCalledWith('ab')
  })

  it('cancel drops a pending call', () => {
    const spy = vi.fn()
    const run = debounce(spy, 400)

    run('abc')
    run.cancel()
    vi.advanceTimersByTime(1000)
    expect(spy).not.toHaveBeenCalled()
  })
})
