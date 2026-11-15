import { describe, expect, it } from 'vitest'

import { DEFAULT_BACK_TARGET, backTarget } from './nav'

/**
 * The owner's rule (2026-11-15): Back returns to the page the screen was opened from — in practice
 * Discover, on whichever tab the reader left it — and never to an entry that would walk them in a
 * circle. These cases pin every way that record can be wrong.
 */
describe('backTarget', () => {
  it('uses the recorded origin, query string and all', () => {
    expect(backTarget('/browse?tab=sources', '/manga/12')).toBe('/browse?tab=sources')
    expect(backTarget('/browse?view=all&list=trending', '/manga/12')).toBe(
      '/browse?view=all&list=trending'
    )
    expect(backTarget('/discover/105778', '/manga/12')).toBe('/discover/105778')
    expect(backTarget('/library', '/manga/12')).toBe('/library')
  })

  it('falls back to Discover when there is nothing usable', () => {
    expect(backTarget(undefined, '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget(null, '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget('', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget(42, '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    // Not an in-app path: a bare host, a protocol, or a protocol-relative URL.
    expect(backTarget('browse', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget('https://example.com', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget('//example.com/x', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
  })

  it('never sends a screen back to itself', () => {
    expect(backTarget('/browse', '/browse')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget('/manga/12', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
  })

  it('never sends details back into the reader', () => {
    // The loop the owner reported: details → reader → details → …
    expect(backTarget('/read/12?chapter=3457', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    expect(backTarget('/read/12', '/manga/12')).toBe(DEFAULT_BACK_TARGET)
    // A path that merely starts with the same letters is a different screen.
    expect(backTarget('/reader-notes', '/manga/12')).toBe('/reader-notes')
  })

  it('keeps the caller-supplied fallback', () => {
    expect(backTarget(undefined, '/read/12', '/manga/12')).toBe('/manga/12')
  })
})
