import { afterEach, describe, expect, it, vi } from 'vitest'

import { describeFailure, type FailureKind } from './errors'

/**
 * The translator is the only thing standing between the owner and
 * `Error: Error invoking remote method 'extensions:list': …` (NFR-05), so each class of failure
 * it claims to recognise gets one assertion here.
 *
 * The copy is asserted verbatim: these sentences are the product, and a future refactor that
 * quietly turns them back into engineering notes should fail this file.
 */
describe('describeFailure', () => {
  it('names a lost source list and says the list is still saved', () => {
    const failure = describeFailure(
      new Error('repos_unreachable: the saved extension repos could not be loaded from the engine')
    )

    expect(failure.kind).toBe('offline')
    expect(failure.title).toBe('Your saved sources couldn’t be loaded')
    expect(failure.message).toContain('still saved')
    expect(failure.retry).toBe(true)
  })

  it('maps a dead engine to a retryable engine message, not the IPC wrapper', () => {
    const failure = describeFailure(
      new Error("Error invoking remote method 'extensions:list': Error: connect ECONNREFUSED 127.0.0.1:61074")
    )

    expect(failure.kind).toBe('engine')
    expect(failure.title).toBe('YomuVerse is still starting up')
    expect(failure.message).not.toContain('ECONNREFUSED')
    expect(failure.retry).toBe(true)
  })

  it('maps a dead DNS lookup to the offline message', () => {
    const failure = describeFailure(new Error('getaddrinfo ENOTFOUND raw.githubusercontent.com'))

    expect(failure.kind).toBe('offline')
    expect(failure.title).toBe('No Internet Connection')
  })

  it('falls back to "our side" for anything it cannot classify while online', () => {
    const failure = describeFailure('weird failure')

    expect(failure.kind).toBe('bug')
    expect(failure.retry).toBe(true)
    expect(failure.title).toBe('Something went wrong on our side')
    expect(failure.message).toBe('It’s not something you did. Try again.')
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
      expect(failure.title).toBe('Something went wrong on our side')
      expect(failure.message).toBe('It’s not something you did. Try again.')
      expect(`${failure.title} ${failure.message}`).not.toMatch(
        /graphql|validation error|FieldsConflict|FieldUndefined/i
      )
    }
  })

  /**
   * Captured live, verbatim, on 2026-10-26. The engine puts the same `engine GraphQL error:`
   * wrapper on its own validation failures and on a source fetch that never left the machine,
   * so the prefix cannot decide the sentence.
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
    expect(failure.title).toBe('Something went wrong on our side')
  })

  it('keeps a source site error separate from a lost connection', () => {
    const failure = describeFailure(
      'engine GraphQL error: java.lang.IllegalStateException: Response code 503'
    )

    expect(failure.kind).toBe('source')
    expect(failure.title).toBe('The site is having trouble')
    expect(failure.message).not.toContain('internet connection')
    expect(failure.retry).toBe(true)
  })

  /**
   * One row per failure the owner can actually meet. `offline` is the benchmark the owner asked
   * every other sentence to match, so it is pinned here too.
   */
  const COPY: ReadonlyArray<{
    readonly cause: string
    readonly kind: FailureKind
    readonly title: string
    readonly message: string
  }> = [
    {
      cause: 'engine_unavailable',
      kind: 'engine',
      title: 'YomuVerse is still starting up',
      message: 'This usually takes a few seconds. Try again.'
    },
    {
      cause: 'getaddrinfo ENOTFOUND asuracomic.net',
      kind: 'offline',
      title: 'No Internet Connection',
      message: 'It looks like you’re offline. Check your internet connection and try again.'
    },
    {
      cause: 'Response code 503',
      kind: 'source',
      title: 'The site is having trouble',
      message: 'It answered with an error. Try again in a minute.'
    },
    {
      cause: 'Request timed out',
      kind: 'timeout',
      title: 'This is taking longer than usual',
      message: 'The site didn’t answer in time. Check your connection and try again.'
    },
    {
      cause: '404',
      kind: 'not_found',
      title: 'This title isn’t available anymore',
      message: 'The site doesn’t list it now. Try another title or source.'
    },
    {
      cause: 'engine GraphQL error: Validation error',
      kind: 'bug',
      title: 'Something went wrong on our side',
      message: 'It’s not something you did. Try again.'
    },
    {
      cause: 'weird failure',
      kind: 'bug',
      title: 'Something went wrong on our side',
      message: 'It’s not something you did. Try again.'
    }
  ]

  it('writes every failure for a human', () => {
    for (const row of COPY) {
      const failure = describeFailure(row.cause)

      expect(failure.kind, row.cause).toBe(row.kind)
      expect(failure.title, row.cause).toBe(row.title)
      expect(failure.message, row.cause).toBe(row.message)
    }
  })

  it('never shows the machinery in any failure sentence', () => {
    for (const { cause } of COPY) {
      const failure = describeFailure(cause)
      const sentence = `${failure.title} ${failure.message}`

      expect(sentence).not.toMatch(/\bengine\b|graphql|repo\b|java\.|getsockopt|ECONN|ENOTFOUND/i)
      expect(sentence).not.toMatch(/extension (?:list|failed|error)/i)
    }
  })

  /**
   * Owner scope 2026-11-04: the same offline condition must produce the same screen everywhere.
   * Browse already said "No Internet Connection"; Details read the same engine failure as a bug
   * because it only matched the GraphQL wrapper.
   */
  describe('offline classification', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    const DETAILS_FAILURE =
      'engine GraphQL error: Exception while fetching data (/fetchMangaAndChapters) : java.lang.NullPointerException'

    it('takes navigator offline over an error it cannot otherwise recognise', () => {
      vi.stubGlobal('navigator', { onLine: false })

      const failure = describeFailure('weird failure')

      expect(failure.kind).toBe('offline')
      expect(failure.title).toBe('No Internet Connection')
      expect(failure.message).toContain('offline')
    })

    it('gives the Details fetch shape the offline screen when the machine is offline', () => {
      vi.stubGlobal('navigator', { onLine: false })

      const failure = describeFailure(DETAILS_FAILURE)

      expect(failure.kind).toBe('offline')
      expect(failure.title).toBe('No Internet Connection')
    })

    it('does not call the same Details failure offline while the machine is online', () => {
      vi.stubGlobal('navigator', { onLine: true })

      const failure = describeFailure(DETAILS_FAILURE)

      expect(failure.kind).toBe('bug')
      expect(failure.title).toBe('Something went wrong on our side')
    })

    it('lets offline beat a timeout', () => {
      vi.stubGlobal('navigator', { onLine: false })

      const failure = describeFailure('Request timed out')

      expect(failure.kind).toBe('offline')
      expect(failure.title).toBe('No Internet Connection')
    })

    it('still reports a bare timeout as a timeout while online', () => {
      vi.stubGlobal('navigator', { onLine: true })

      const failure = describeFailure('Request timed out')

      expect(failure.kind).toBe('timeout')
    })

    it('reads the captured Details transport shape as offline on its own', () => {
      // Captured live on 2026-11-04 with Wi-Fi disconnected.
      vi.stubGlobal('navigator', { onLine: true })

      const failure = describeFailure('engine GraphQL error: Network is unreachable: getsockopt')

      expect(failure.kind).toBe('offline')
    })

    it('reads the captured unresolved host as offline on its own', () => {
      // Captured live on 2026-11-05 from the Details screen with Wi-Fi disconnected. The engine
      // strips the exception class and leaves only the host it could not resolve.
      vi.stubGlobal('navigator', { onLine: true })

      const failure = describeFailure('engine GraphQL error: asurascans.com')

      expect(failure.kind).toBe('offline')
      expect(failure.title).toBe('No Internet Connection')
    })

    it('names a retired extension jar instead of blaming the app', () => {
      // Captured live on 2026-11-24: the engine's /updateExtension mutation 404s when an old
      // version has been retired from the repo. The old GRAPHQL rule called this our bug.
      vi.stubGlobal('navigator', { onLine: true })

      const failure = describeFailure(
        "Error invoking remote method 'extensions:act': EngineGraphQLError: engine GraphQL error: Exception while fetching data (/updateExtension) : HTTP error 404"
      )

      expect(failure.kind).toBe('not_found')
      expect(failure.title).toBe('That extension isn’t available')
      expect(failure.message).toContain('no longer has that version')
      expect(failure.retry).toBe(false)
    })
  })
})
