import { describe, expect, it } from 'vitest'

import { errorArtFor } from './errorArt'

const src = (kind: Parameters<typeof errorArtFor>[0]): string =>
  String(errorArtFor(kind)?.src ?? '')

describe('errorArtFor', () => {
  it('uses the title-gone artwork for a missing title', () => {
    expect(src('not_found')).toContain('title-not-found')
  })

  it('uses the generic artwork for every other recoverable failure', () => {
    for (const kind of ['timeout', 'source', 'bug', 'unknown'] as const) {
      expect(src(kind), kind).toContain('generic-error')
    }
  })

  it('leaves offline and the engine gate without a mapped picture', () => {
    // Offline keeps the Browse artwork ErrorState already owns; the engine gate keeps its look.
    expect(errorArtFor('offline')).toBeNull()
    expect(errorArtFor('engine')).toBeNull()
  })

  it('never maps the chapter-not-found artwork, which only the reader passes', () => {
    for (const kind of ['engine', 'offline', 'source', 'timeout', 'not_found', 'bug', 'unknown'] as const) {
      expect(src(kind)).not.toContain('chapter-not-found')
    }
  })

  it('sizes every picture for the shared wrapper', () => {
    expect(errorArtFor('not_found')).toMatchObject({ width: 900, height: 600 })
    expect(errorArtFor('unknown')).toMatchObject({ width: 900, height: 600 })
    // No per-screen class: the shared ARTWORK_CLASS applies.
    expect(errorArtFor('bug')?.className).toBeUndefined()
  })
})
