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

  it('never repeats an engine GraphQL rejection to the owner', () => {
    // The exact strings Browse rendered before this rule existed. They are a YomuVerse bug,
    // not a user error, and must never be the sentence on screen.
    const cases = [
      "engine GraphQL error: Validation error (FieldsConflict) : 'sources/filters/default' : returns different types 'Boolean' and 'Int'",
      "engine GraphQL error: Validation error (FieldUndefined@[sources/nodes/extensionName]) : Field 'extensionName' in type 'SourceType' is undefined"
    ]

    for (const raw of cases) {
      const failure = describeFailure(new Error(raw))

      expect(failure.kind).toBe('bug')
      expect(failure.retry).toBe(true)
      expect(failure.title).toBe('The engine didn’t understand that request')
      expect(failure.message).toContain('bug in YomuVerse')
      expect(`${failure.title} ${failure.message}`).not.toMatch(
        /graphql|validation error|FieldsConflict|FieldUndefined/i
      )
    }
  })
})
