import { describe, expect, it } from 'vitest'

import { EngineTimeoutError, type EngineClient } from '@main/engine/client'
import { createSourceCheckService, matchScore, normaliseTitle } from './sourceCheck'

/**
 * The check is the only thing between a user's click and a source search (FR-DSC-19), so the
 * matching rules are pinned here: an exact normalised title always wins, a partial match only
 * counts when the shorter side is most of the longer one, and a source that fails is reported as
 * an error, never as "not found".
 */
describe('normaliseTitle', () => {
  it('folds case, diacritics and punctuation', () => {
    expect(normaliseTitle('  BLUE-LOCK!! ')).toBe('blue lock')
    expect(normaliseTitle('Berserk (Manga)')).toBe('berserk manga')
    expect(normaliseTitle('Sōsō no Furīren')).toBe('soso no furiren')
  })
})

describe('matchScore', () => {
  it('scores an exact normalised match highest', () => {
    expect(matchScore('Blue Lock', 'blue lock!')).toBe(3)
  })

  it('accepts a trailing qualifier when the title is most of the longer name', () => {
    expect(matchScore('The Beginning After The End', 'The Beginning After The End (Novel)')).toBe(2)
  })

  it('rejects a short fragment that merely appears inside a longer title', () => {
    expect(matchScore('One', 'One Piece')).toBe(0)
  })

  it('rejects unrelated titles', () => {
    expect(matchScore('Vagabond', 'Vinland Saga')).toBe(0)
  })
})

function clientReturning(pages: Record<string, readonly { id: number; title: string }[]>): EngineClient {
  return {
    async fetchSourceManga({ query }: { query: string }) {
      return { mangas: pages[query] ?? [] }
    }
  } as unknown as EngineClient
}

function serviceFor(client: EngineClient) {
  return createSourceCheckService({ withClient: (work) => work(client) })
}

describe('createSourceCheckService', () => {
  const request = {
    sourceId: '0',
    sourceName: 'Local source',
    titles: ['Blue Lock']
  }

  it('reports the matching manga and its id', async () => {
    const found = await serviceFor(
      clientReturning({ 'Blue Lock': [{ id: 41, title: 'Blue Lock' }] })
    ).check(request)
    expect(found.ok).toBe(true)
    if (!found.ok) return
    expect(found.data.status).toBe('found')
    expect(found.data.candidates[0]?.mangaId).toBe(41)
    expect(found.data.candidates[0]?.sourceId).toBe('0')
  })

  it('falls back to the first row when nothing matches closely', async () => {
    const found = await serviceFor(
      clientReturning({ 'Blue Lock': [{ id: 7, title: 'Blue Lock: Episode Nagi' }] })
    ).check(request)
    expect(found.ok && found.data.status).toBe('found')
    if (!found.ok) return
    expect(found.data.candidates[0]?.mangaId).toBe(7)
  })

  it('tries alternate titles and stops at an exact hit', async () => {
    const calls: string[] = []
    const client = {
      async fetchSourceManga({ query }: { query: string }) {
        calls.push(query)
        return { mangas: query === 'Bluelock' ? [{ id: 3, title: 'Bluelock' }] : [] }
      }
    } as unknown as EngineClient

    const found = await serviceFor(client).check({
      ...request,
      titles: ['Blue Lock', 'Bluelock']
    })
    expect(calls).toEqual(['Blue Lock', 'Bluelock'])
    expect(found.ok && found.data.candidates[0]?.mangaId).toBe(3)
  })

  it('says not-found when the source returns nothing', async () => {
    const found = await serviceFor(clientReturning({})).check(request)
    expect(found.ok).toBe(true)
    if (!found.ok) return
    expect(found.data.status).toBe('not-found')
  })

  it('reports a timeout as an error, not as not-found', async () => {
    const client = {
      async fetchSourceManga() {
        throw new EngineTimeoutError('slow')
      }
    } as unknown as EngineClient

    const found = await serviceFor(client).check(request)
    expect(found.ok).toBe(true)
    if (!found.ok) return
    expect(found.data.status).toBe('error')
    expect(found.data.message).toContain('too long')
  })
})
