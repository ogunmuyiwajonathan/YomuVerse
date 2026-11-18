import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ROUTE_MEMORY_KEY,
  isReturnableRoute,
  lastScreen,
  rememberRoute,
  routeOf
} from './routeMemory'

/** The smallest thing that behaves like sessionStorage for the two calls the module makes. */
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

describe('isReturnableRoute', () => {
  it('accepts screens a Back control may return to, query included', () => {
    expect(isReturnableRoute('/library')).toBe(true)
    expect(isReturnableRoute('/browse?tab=sources')).toBe(true)
    expect(isReturnableRoute('/discover/105778')).toBe(true)
    expect(isReturnableRoute('/recent')).toBe(true)
    expect(isReturnableRoute('/reader-notes')).toBe(true)
  })

  it('rejects the reader, title pages and anything that is not an in-app path', () => {
    expect(isReturnableRoute('/read/12?chapter=3457')).toBe(false)
    expect(isReturnableRoute('/read/12')).toBe(false)
    expect(isReturnableRoute('/manga/12')).toBe(false)
    expect(isReturnableRoute('/novels/read/5')).toBe(false)
    expect(isReturnableRoute('/novels/novel/9')).toBe(false)
    expect(isReturnableRoute('browse')).toBe(false)
    expect(isReturnableRoute('//example.com/x')).toBe(false)
    expect(isReturnableRoute('')).toBe(false)
  })
})

describe('routeOf', () => {
  it('reads the hash under HashRouter so the tab survives', () => {
    expect(routeOf({ pathname: '/', search: '', hash: '#/browse?tab=sources' })).toBe(
      '/browse?tab=sources'
    )
  })

  it('falls back to the pathname when there is no hash route', () => {
    expect(routeOf({ pathname: '/library', search: '?x=1', hash: '' })).toBe('/library?x=1')
  })
})

describe('the remembered screen', () => {
  it('round-trips a returnable screen', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    rememberRoute('/library')
    expect(lastScreen()).toBe('/library')
    expect(globalThis.sessionStorage.getItem(ROUTE_MEMORY_KEY)).toBe('/library')
  })

  it('never lets a title page or the reader overwrite the record', () => {
    vi.stubGlobal('sessionStorage', fakeStorage())
    rememberRoute('/recent')
    rememberRoute('/manga/1416')
    rememberRoute('/read/1416?chapter=11876')
    expect(lastScreen()).toBe('/recent')
  })

  it('answers null for a missing, empty or foreign value', () => {
    const storage = fakeStorage()
    vi.stubGlobal('sessionStorage', storage)
    expect(lastScreen()).toBeNull()
    storage.setItem(ROUTE_MEMORY_KEY, '/manga/12')
    expect(lastScreen()).toBeNull()
  })

  it('answers null when storage is blocked instead of throwing', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      }
    })
    expect(lastScreen()).toBeNull()
    expect(() => rememberRoute('/library')).not.toThrow()
  })
})
