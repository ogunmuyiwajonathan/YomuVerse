import { describe, expect, it } from 'vitest'

import { describeFailure } from './errors'

/**
 * The translator is the only thing standing between the owner and
 * `Error: Error invoking remote method 'extensions:list': …` (NFR-05), so each class of
 * failure it claims to recognise gets one assertion here.
 */
describe('describeFailure', () => {
  it('names a lost repo list and says the list is still saved', () => {
    const failure = describeFailure(
      new Error('repos_unreachable: the saved extension repos could not be loaded from the engine')
    )

    expect(failure.kind).toBe('offline')
    expect(failure.title).toBe('Your extension repos couldn’t be loaded')
    expect(failure.message).toContain('still saved')
    expect(failure.retry).toBe(true)
  })

  it('maps a dead engine to a retryable engine message, not the IPC wrapper', () => {
    const failure = describeFailure(
      new Error("Error invoking remote method 'extensions:list': Error: connect ECONNREFUSED 127.0.0.1:61074")
    )

    expect(failure.kind).toBe('engine')
    expect(failure.retry).toBe(true)
    expect(failure.message).not.toContain('ECONNREFUSED')
  })

  it('maps a dead DNS lookup to the offline message', () => {
    const failure = describeFailure(new Error('getaddrinfo ENOTFOUND raw.githubusercontent.com'))

    expect(failure.kind).toBe('offline')
    expect(failure.title).toBe('No internet connection')
  })

  it('falls back to a generic retryable sentence for anything it cannot classify', () => {
    const failure = describeFailure('weird failure')

    expect(failure.kind).toBe('unknown')
    expect(failure.retry).toBe(true)
    expect(failure.title).toBe('Something went wrong')
  })
})
