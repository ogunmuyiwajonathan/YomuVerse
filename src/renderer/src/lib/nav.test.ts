import { afterEach, describe, expect, it, vi } from 'vitest'

import { DEFAULT_BACK_TARGET, backDestination, backTarget } from './nav'
import { rememberRoute } from './routeMemory'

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

function fakeStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value)
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

/**
 * The owner's report (2026-11-17): "I was in library, opened a manga, and when I came back it moved
 * to the source page". No opener record is needed — the screen the reader last stood on answers.
 */
describe('backDestination', () => {
  it('returns to the screen the reader last stood on when nothing was recorded', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    rememberRoute('/library')
    expect(backDestination(undefined, '/manga/1416')).toBe('/library')
  })

  it('keeps the opener record when it is usable', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    rememberRoute('/library')
    expect(backDestination('/recent', '/manga/1416')).toBe('/recent')
  })

  it('answers Discover when the session remembers nothing', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    expect(backDestination(undefined, '/manga/1416')).toBe(DEFAULT_BACK_TARGET)
  })

  it('never falls back to the screen it is already on', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    rememberRoute('/browse?tab=sources')
    expect(backDestination(undefined, '/browse')).toBe(DEFAULT_BACK_TARGET)
  })

  it('honours the remembered tab over the plain path', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    rememberRoute('/browse?tab=sources')
    expect(backDestination(undefined, '/manga/1416')).toBe('/browse?tab=sources')
  })
})
