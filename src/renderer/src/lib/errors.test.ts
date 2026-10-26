import { describe, expect, it } from 'vitest'

import { describeFailure } from './errors'

/**
 * The translator is the only thing standing between the owner and
 * `Error: Error invoking remote method 'extensions:list': â€¦` (NFR-05), so each class of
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
    expect(failure.title).toBe('No Internet Connection')
  })

  it('falls back to a generic retryable sentence for anything it cannot classify', () => {
    const failure = describeFailure('weird failure')

    expect(failure.kind).toBe('unknown')
    expect(failure.retry).toBe(true)
    expect(failure.title).toBe('Something went wrong')
  })

  it('never repeats an engine GraphQL rejection to the owner', () => {    // The exact strings Browse rendered before this rule existed. They are a YomuVerse bug,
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

  /**
   * Captured live, verbatim, on 2026-10-26. The lecture this replaced: the engine puts the same
   * `engine GraphQL error:` wrapper on its own validation failures and on a source fetch that
   * never left the machine, so the prefix cannot decide the sentence.
   */
  it('calls an upstream transport failure offline, not a YomuVerse bug', () => {
    const cases = [
      'engine GraphQL error: java.io.IOException: Connection refused: getsockopt',
      "Error invoking remote method 'discovery:browse': Error: engine GraphQL error: java.net.SocketException: Connection refused: getsockopt",
      'engine GraphQL error: java.net.UnknownHostException: asuracomic.net',
      'engine GraphQL error: javax.net.ssl.SSLHandshakeException: Remote host terminated the handshake'
    ]

    for (const raw of cases) {
      const failure = describeFailure(new Error(raw))

      expect(failure.kind).toBe('offline')
      expect(failure.title).toBe('No Internet Connection')
      expect(failure.retry).toBe(true)
      expect(`${failure.title} ${failure.message}`).not.toMatch(/getsockopt|java\.net|graphql/i)
    }
  })

  it('calls our own invalid query a bug, even though it arrives in the same wrapper', () => {
    // The exact message the Search tab produced against engine v2.4.2366.
    const failure = describeFailure(
      new Error(
        "engine GraphQL error: The variables input contains a field name 'searchQuery' that is not defined for input object type 'FetchSourceMangaInput'"
      )
    )

    expect(failure.kind).toBe('bug')
    expect(failure.title).toBe('The engine didn’t understand that request')
  })

  it('keeps a source site error separate from a lost connection', () => {
    const failure = describeFailure(
      'engine GraphQL error: java.lang.IllegalStateException: Response code 503'
    )

    expect(failure.kind).toBe('source')
    expect(failure.title).toBe('That source site is having trouble')
    expect(failure.message).not.toContain('internet connection')
    expect(failure.retry).toBe(true)
  })
})
