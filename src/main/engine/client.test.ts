/**
 * Stage 1b GraphQL client tests.
 *
 * A stubbed `fetch` stands in for the engine, so these prove the client's own behaviour —
 * transport, error taxonomy, retry policy and D-22 mapping — with no engine, no Java and no
 * network. They do **not** prove the operation documents match the engine's schema: that needs
 * a live round-trip, deferred until the `.jar` bundle exists.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIBRARY_PAGE_SIZE } from '@shared/library'
import {
  createEngineClient,
  resetEngineReadCache,
  EngineError,
  EngineGraphQLError,
  EngineHttpError,
  EngineNetworkError,
  EngineStaleSourceError,
  EngineTimeoutError,
  type EngineClientOptions
} from './client.js'

const PORT = 45123

// The read cache and the in-flight map are process-wide (one engine per app), so each test
// starts from a known empty state.
beforeEach(() => resetEngineReadCache())

interface Call {
  url: string
  init: RequestInit
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

/** A fetch stub. Each entry is either a response, an error to throw, or 'hang'. */
function stubFetch(entries: Array<Response | Error | 'hang'>): {
  fetchImpl: typeof fetch
  calls: Call[]
} {
  const calls: Call[] = []
  let index = 0
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} })
    const entry = entries[Math.min(index, entries.length - 1)]
    index += 1
    if (entry === 'hang') {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('The operation was aborted.')
          error.name = 'AbortError'
          reject(error)
        })
      })
    }
    if (entry instanceof Error) throw entry
    // A Response body can only be read once; clone so a retried attempt still works.
    return entry.clone()
  }) as unknown as typeof fetch
  return { fetchImpl, calls }
}

function client(overrides: Partial<EngineClientOptions> = {}, entries: Parameters<typeof stubFetch>[0] = [jsonResponse({ data: { aboutServer: { version: '2.4.2366' } } })]) {
  const { fetchImpl, calls } = stubFetch(entries)
  const api = createEngineClient({ port: PORT, fetchImpl, sleepMs: 0, ...overrides })
  return { api, calls }
}

describe('in-flight coalescing (FR-ENGINE-PERF)', () => {
  it('shares one request between identical concurrent reads', async () => {
    let calls = 0
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const fetchImpl = (async () => {
      calls += 1
      await gate
      return jsonResponse({ data: { sources: { nodes: [], totalCount: 0 } } })
    }) as unknown as typeof fetch
    const { api } = client({ fetchImpl })

    const first = api.sources()
    const second = api.sources()
    expect(calls).toBe(1)

    release()
    await expect(Promise.all([first, second])).resolves.toEqual([[], []])
    // The short read cache now serves the follow-up; a mutation is what clears it.
    await api.sources()
    expect(calls).toBe(1)
  })

  it('never coalesces a mutation', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { enqueueChapterDownload: { downloadStatus: { state: 'STARTED' } } } }),
      jsonResponse({ data: { enqueueChapterDownload: { downloadStatus: { state: 'STARTED' } } } })
    ])

    await Promise.all([api.enqueueDownload(1), api.enqueueDownload(1)])
    expect(calls).toHaveLength(2)
  })
})

describe('read cache (FR-ENGINE-PERF)', () => {
  it('serves a repeated read from memory and drops it on a mutation', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { sources: { nodes: [], totalCount: 0 } } }),
      jsonResponse({ data: { enqueueChapterDownload: { downloadStatus: { state: 'STARTED' } } } }),
      jsonResponse({ data: { sources: { nodes: [], totalCount: 0 } } })
    ])

    await api.sources()
    await api.sources()
    expect(calls).toHaveLength(1)

    await api.enqueueDownload(1)
    await api.sources()
    expect(calls).toHaveLength(3)
  })

  it('expires entries after the TTL', async () => {
    let now = 0
    const { api, calls } = client({ now: () => now }, [
      jsonResponse({ data: { sources: { nodes: [], totalCount: 0 } } }),
      jsonResponse({ data: { sources: { nodes: [], totalCount: 0 } } })
    ])

    await api.sources()
    now = 10_000
    await api.sources()
    expect(calls).toHaveLength(2)
  })

  it('never caches live reads', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { downloadStatus: { state: 'STOPPED', queue: [] } } }),
      jsonResponse({ data: { downloadStatus: { state: 'STOPPED', queue: [] } } })
    ])

    await api.downloadStatus()
    await api.downloadStatus()
    expect(calls).toHaveLength(2)
  })
})

describe('transport', () => {
  it('posts to /api/graphql on the injected loopback port', async () => {
    const { api, calls } = client()
    const version = await api.ping()

    expect(version).toBe('2.4.2366')
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`http://127.0.0.1:${PORT}/api/graphql`)
    expect(calls[0].init.method).toBe('POST')

    const body = JSON.parse(String(calls[0].init.body)) as Record<string, unknown>
    expect(body['operationName']).toBe('Ping')
    expect(String(body['query'])).toContain('aboutServer')
  })

  it('sends BASIC_AUTH only when credentials are supplied', async () => {
    const withAuth = client({ credentials: { username: 'yomu', password: 'secret' } })
    await withAuth.api.ping()
    const header = withAuth.calls[0].init.headers as Record<string, string>
    expect(header['authorization']).toBe(
      `Basic ${Buffer.from('yomu:secret', 'utf8').toString('base64')}`
    )

    const without = client()
    await without.api.ping()
    expect((without.calls[0].init.headers as Record<string, string>)['authorization']).toBeUndefined()
  })

  it('never lets the port appear anywhere except the request URL', async () => {
    const { api, calls } = client({ credentials: { username: 'yomu', password: 'secret' } })
    await api.ping()
    await api.sources()
    await api.pageUrl('series/abc/chapter/1/page/2.jpg')

    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(call.url).toContain(`127.0.0.1:${PORT}`)
      // Headers, method and body must not leak the port: SYS-02a is about the loopback
      // origin only, and a port in a body or header would be a second injection site.
      const withoutSignal = { ...call.init, signal: undefined }
      expect(JSON.stringify(withoutSignal)).not.toContain(String(PORT))
    }
  })

  it('resolves engine-relative page paths against the same loopback origin', () => {
    const { api } = client()
    // SYS-06a / D-28: never a third-party image host.
    expect(api.pageUrl('/series/abc/chapter/1/page/2.jpg')).toBe(
      `http://127.0.0.1:${PORT}/api/v1/series/abc/chapter/1/page/2.jpg`
    )
  })

  it('rejects an invalid port immediately instead of building a nonsense URL', () => {
    expect(() => createEngineClient({ port: 0 })).toThrow(/invalid engine port/)
    expect(() => createEngineClient({ port: 70_000 })).toThrow(/invalid engine port/)
  })
})

describe('operations', () => {
  it('lists sources and tolerates a null list', async () => {
    const ok = client({}, [
      jsonResponse({ data: { sources: { nodes: [{ id: '1', name: 'MangaDex', lang: 'en' }] } } })
    ])
    expect(await ok.api.sources()).toEqual([{ id: '1', name: 'MangaDex', lang: 'en' }])

    // The read cache is process-wide, and this test deliberately asks the same operation twice.
    resetEngineReadCache()
    const empty = client({}, [jsonResponse({ data: { sources: null } })])
    expect(await empty.api.sources()).toEqual([])

    const noNodes = client({}, [jsonResponse({ data: { sources: { nodes: null } } })])
    expect(await noNodes.api.sources()).toEqual([])
  })

  it('restores aliased filter defaults, including nested groups', async () => {
    // The engine rejects `default` selected under its own name across the filter union
    // (FieldsConflict: Boolean vs Int), so every fragment aliases it. Callers must still see
    // a plain `default`, at any nesting depth.
    const { api } = client({}, [
      jsonResponse({
        data: {
          sources: {
            nodes: [
              {
                id: '1',
                name: 'Asura',
                lang: 'en',
                filters: [
                  { __typename: 'CheckBoxFilter', name: 'Completed', checkBoxDefault: false },
                  { __typename: 'SelectFilter', name: 'Order', selectDefault: 2, values: ['a', 'b', 'c'] },
                  { __typename: 'TextFilter', name: 'Query', textDefault: '' },
                  {
                    __typename: 'SortFilter',
                    name: 'Sort',
                    sortDefault: { index: 0, ascending: true },
                    values: ['Popular']
                  },
                  { __typename: 'TriStateFilter', name: 'Read', triStateDefault: 'IGNORE' },
                  {
                    __typename: 'GroupFilter',
                    name: 'Group',
                    filters: [
                      { __typename: 'CheckBoxFilter', name: 'Nested', checkBoxDefault: true }
                    ]
                  }
                ]
              }
            ]
          }
        }
      })
    ])

    const [source] = await api.sources()
    expect(source?.filters).toEqual([
      { __typename: 'CheckBoxFilter', name: 'Completed', default: false },
      { __typename: 'SelectFilter', name: 'Order', default: 2, values: ['a', 'b', 'c'] },
      { __typename: 'TextFilter', name: 'Query', default: '' },
      { __typename: 'SortFilter', name: 'Sort', default: { index: 0, ascending: true }, values: ['Popular'] },
      { __typename: 'TriStateFilter', name: 'Read', default: 'IGNORE' },
      {
        __typename: 'GroupFilter',
        name: 'Group',
        filters: [{ __typename: 'CheckBoxFilter', name: 'Nested', default: true }]
      }
    ])
  })

  it('normalises engine-relative thumbnails so a cover can load in the renderer', async () => {
    const page = {
      hasNextPage: false,
      mangas: [
        { id: 1, title: 'A', thumbnailUrl: '/api/v1/manga/1/thumbnail' },
        { id: 2, title: 'B', thumbnailUrl: 'https://cdn.example/2.jpg' },
        { id: 3, title: 'C', thumbnailUrl: null }
      ]
    }
    const { api } = client({}, [jsonResponse({ data: { fetchSourceManga: page } })])

    const result = await api.fetchSourceManga({ source: '1', type: 'POPULAR', page: 1 })
    expect(result.mangas.map((m) => m.thumbnailUrl)).toEqual([
      `http://127.0.0.1:${PORT}/api/v1/manga/1/thumbnail`,
      'https://cdn.example/2.jpg',
      null
    ])
  })

  it('re-points a cover URL left over from a previous engine port', async () => {
    // The engine picks a new port every launch. A Browse list cached before a restart carries
    // the old one; the card must still resolve, or every cover turns into a letter after a crash.
    const page = {
      hasNextPage: false,
      mangas: [{ id: 1, title: 'A', thumbnailUrl: 'http://127.0.0.1:51868/api/v1/manga/1/thumbnail' }]
    }
    const { api } = client({}, [jsonResponse({ data: { fetchSourceManga: page } })])

    const result = await api.fetchSourceManga({ source: '1', type: 'POPULAR', page: 1 })
    expect(result.mangas[0].thumbnailUrl).toBe(
      `http://127.0.0.1:${PORT}/api/v1/manga/1/thumbnail`
    )
  })

  it('sends POPULAR without a query and SEARCH with one, using the engine field name', async () => {
    const popular = client({}, [
      jsonResponse({ data: { fetchSourceManga: { hasNextPage: false, mangas: [] } } })
    ])
    await popular.api.fetchSourceManga({ source: '2499283573021220255', type: 'POPULAR' })
    const popularInput = (
      JSON.parse(String(popular.calls[0].init.body)) as { variables: { input: Record<string, unknown> } }
    ).variables.input
    expect(popularInput['type']).toBe('POPULAR')
    expect(popularInput['page']).toBe(1)
    expect(popularInput).not.toHaveProperty('query')
    expect(popularInput).not.toHaveProperty('searchQuery')

    const search = client({}, [
      jsonResponse({ data: { fetchSourceManga: { hasNextPage: false, mangas: [] } } })
    ])
    await search.api.fetchSourceManga({
      source: '2499283573021220255',
      type: 'SEARCH',
      query: 'one piece'
    })
    const searchInput = (
      JSON.parse(String(search.calls[0].init.body)) as { variables: { input: Record<string, unknown> } }
    ).variables.input
    expect(searchInput['query']).toBe('one piece')
    expect(searchInput).not.toHaveProperty('searchQuery')
  })

  it('returns a plain mangas list, not a Relay connection (engine-api-notes §5.5)', async () => {
    const { api } = client({}, [
      jsonResponse({
        data: {
          fetchSourceManga: {
            hasNextPage: true,
            mangas: [{ id: 7, title: 'One Piece', url: '/manga/one-piece', sourceId: '1' }]
          }
        }
      })
    ])
    const page = await api.fetchSourceManga({ source: '1', type: 'POPULAR' })
    expect(page.hasNextPage).toBe(true)
    expect(page.mangas).toHaveLength(1)
    expect(page.mangas[0]).not.toHaveProperty('nodes')
  })

  it('resolves a manga_key through MangaFilterInput equalTo (V-11)', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { mangas: { nodes: [{ id: 42, title: 'Found', url: '/manga/found' }] } } })
    ])
    const manga = await api.mangaByKey({ mangaKey: '/manga/found', sourceId: '2499283573021220255' })

    expect(manga?.id).toBe(42)
    const filter = (
      JSON.parse(String(calls[0].init.body)) as { variables: { filter: Record<string, unknown> } }
    ).variables.filter
    expect(filter).toEqual({
      sourceId: { equalTo: '2499283573021220255' },
      url: { equalTo: '/manga/found' }
    })
  })

  it('returns null when a manga_key does not resolve', async () => {
    const { api } = client({}, [jsonResponse({ data: { mangas: { nodes: [] } } })])
    expect(await api.mangaByKey({ mangaKey: '/nope', sourceId: '1' })).toBeNull()
  })

  it('requests an existing engine manga id and tolerates a null payload', async () => {
    const ok = client({}, [
      jsonResponse({
        data: {
          fetchMangaAndChapters: {
            manga: { id: 42, title: 'Found' },
            chapters: [{ id: 9, chapterNumber: 1 }]
          }
        }
      })
    ])
    const result = await ok.api.mangaWithChapters({ mangaId: 42 })
    expect(result.manga?.title).toBe('Found')
    expect(result.chapters).toHaveLength(1)
    const input = (
      JSON.parse(String(ok.calls[0].init.body)) as { variables: { input: Record<string, unknown> } }
    ).variables.input
    expect(input).toEqual({ id: 42, fetchManga: true, fetchChapters: true })

    const nulled = client({}, [jsonResponse({ data: { fetchMangaAndChapters: null } })])
    expect(await nulled.api.mangaWithChapters({ mangaId: 42 })).toEqual({
      manga: null,
      chapters: []
    })
  })

  it('lists one title\x27s chapters from the local table, paging until the total is reached', async () => {
    const page = (ids: number[], total: number) =>
      jsonResponse({
        data: {
          chapters: {
            totalCount: total,
            nodes: ids.map((id) => ({ id, chapterNumber: id / 10, isRead: id % 2 === 0 }))
          }
        }
      })
    const { api, calls } = client({}, [page([1, 2], 3), page([3], 3)])

    expect(await api.mangaChapters(42)).toEqual([
      {
        id: 1,
        name: null,
        chapterNumber: 0.1,
        isRead: false,
        isDownloaded: false,
        isBookmarked: false,
        uploadDate: null,
        scanlator: null,
        pageCount: 0,
        lastPageRead: 0
      },
      {
        id: 2,
        name: null,
        chapterNumber: 0.2,
        isRead: true,
        isDownloaded: false,
        isBookmarked: false,
        uploadDate: null,
        scanlator: null,
        pageCount: 0,
        lastPageRead: 0
      },
      {
        id: 3,
        name: null,
        chapterNumber: 0.3,
        isRead: false,
        isDownloaded: false,
        isBookmarked: false,
        uploadDate: null,
        scanlator: null,
        pageCount: 0,
        lastPageRead: 0
      }
    ])
    expect(calls).toHaveLength(2)
    const second = (
      JSON.parse(String(calls[1].init.body)) as { variables: Record<string, unknown> }
    ).variables
    expect(second).toEqual({ mangaId: 42, first: 500, offset: 2 })
  })

  it('returns engine-relative chapter pages', async () => {
    const { api, calls } = client({}, [
      jsonResponse({
        // The real payload is `{ chapter: ChapterType!, pages: [String!]! }` — no chapterId
        // (src/main/engine/generated/schema.graphql). Asking for one is a validation error the
        // engine answers with 200 and an error body, which is how this was caught.
        data: { fetchChapterPages: { pages: ['series/x/chapter/9/1.jpg'] } }
      })
    ])
    const pages = await api.fetchChapterPages({ chapterId: 9 })
    expect(pages).toEqual({ chapterId: 9, pages: ['series/x/chapter/9/1.jpg'] })
    const body = JSON.parse(String(calls[0].init.body)) as {
      query: string
      variables: { input: Record<string, unknown> }
    }
    expect(body.query).not.toMatch(/chapterId\s*\n\s*pages/)
    expect(body.variables.input).toEqual({ chapterId: 9, format: 'image' })
  })

  it('resolves page paths once, whichever shape the engine sends', () => {
    const { api } = client({}, [])
    expect(api.pageUrl('/api/v1/manga/1/chapter/3/page/0')).toBe(
      `http://127.0.0.1:${PORT}/api/v1/manga/1/chapter/3/page/0`
    )
    expect(api.pageUrl('manga/1/chapter/3/page/0')).toBe(
      `http://127.0.0.1:${PORT}/api/v1/manga/1/chapter/3/page/0`
    )
  })
})

describe('extension stores (SYS-11/SYS-12)', () => {
  const STORE_URL = 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb'

  it('reads indexUrl + name from the Relay node list', async () => {
    const { api, calls } = client({}, [
      jsonResponse({
        data: {
          extensionStores: {
            nodes: [{ indexUrl: STORE_URL, name: 'Keiyoushi' }]
          }
        }
      })
    ])

    expect(await api.extensionStores()).toEqual([
      { indexUrl: STORE_URL, name: 'Keiyoushi', extensionCount: null }
    ])
    expect(String(calls[0].init.body)).toContain('extensionStores')
  })

  it('reads extensionCount from the nested totalCount', async () => {
    const { api } = client({}, [
      jsonResponse({
        data: {
          extensionStores: {
            nodes: [{ indexUrl: STORE_URL, name: 'Keiyoushi', extensions: { totalCount: 17 } }]
          }
        }
      })
    ])
    expect(await api.extensionStores()).toEqual([
      { indexUrl: STORE_URL, name: 'Keiyoushi', extensionCount: 17 }
    ])
  })

  it('tolerates a null store list', async () => {
    const { api } = client({}, [jsonResponse({ data: { extensionStores: null } })])
    expect(await api.extensionStores()).toEqual([])
  })

  it('adds a store by indexUrl', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { addExtensionStore: { extensionStore: { indexUrl: STORE_URL } } } })
    ])

    await api.addExtensionStore(STORE_URL)
    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: Record<string, unknown> }
    }
    expect(body.operationName).toBe('AddExtensionStore')
    expect(body.variables.input).toEqual({ indexUrl: STORE_URL })
  })

  it('removes a store and tolerates the nullable payload', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { removeExtensionStore: { extensionStore: null } } })
    ])

    await expect(api.removeExtensionStore(STORE_URL)).resolves.toBeUndefined()
    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: Record<string, unknown> }
    }
    expect(body.operationName).toBe('RemoveExtensionStore')
    expect(body.variables.input).toEqual({ indexUrl: STORE_URL })
  })
})

describe('library (FR-LIB-01, FR-DET-10)', () => {
  const SHELF_NODE = {
    id: 7,
    title: 'Sample',
    thumbnailUrl: '/api/v1/manga/7/thumbnail',
    unreadCount: 3,
    sourceId: '42',
    inLibrary: true,
    inLibraryAt: '1763200000000',
    source: { id: '42', name: 'en.sample', displayName: 'Sample', lang: 'en' }
  }

  it('asks for the shelf newest first, with one explicit page size', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { mangas: { totalCount: 1, nodes: [SHELF_NODE] } } })
    ])

    const shelf = await api.libraryMangas()
    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { first: number }
      query: string
    }

    expect(body.operationName).toBe('LibraryMangas')
    expect(body.variables.first).toBe(LIBRARY_PAGE_SIZE)
    // The shelf is the engine's own inLibrary list, ordered by when it was added.
    expect(body.query).toContain('inLibrary: true')
    expect(body.query).toContain('IN_LIBRARY_AT')
    // FR-LIB-13's "Date added" sort needs the stamp on each row, not only in the order.
    expect(body.query).toContain('inLibraryAt')
    expect(shelf).toHaveLength(1)
    expect(shelf[0].unreadCount).toBe(3)
    expect(shelf[0].inLibraryAt).toBe('1763200000000')
    expect(shelf[0].source?.name).toBe('en.sample')
    expect(shelf[0].thumbnailUrl).toBe(`http://127.0.0.1:${PORT}/api/v1/manga/7/thumbnail`)
  })

  it('treats a null shelf as empty, not as an error', async () => {
    const { api } = client({}, [jsonResponse({ data: { mangas: null } })])
    await expect(api.libraryMangas()).resolves.toEqual([])
  })

  it('writes the toggle as the only field UpdateMangaPatchInput has', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { updateManga: { manga: { id: 7, inLibrary: true } } } })
    ])

    await expect(api.setMangaInLibrary(7, true)).resolves.toEqual({
      mangaId: 7,
      inLibrary: true
    })

    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: Record<string, unknown> }
    }
    expect(body.operationName).toBe('UpdateMangaLibrary')
    expect(body.variables.input).toEqual({ id: 7, patch: { inLibrary: true } })
  })

  it('reports a nullable payload as unknown rather than guessing the state', async () => {
    const { api } = client({}, [jsonResponse({ data: { updateManga: { manga: null } } })])
    await expect(api.setMangaInLibrary(7, false)).resolves.toBeNull()
  })

  it('lists the engine categories, and reads a null list as none', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { categories: { nodes: [{ id: 3, name: 'Favourites', order: 0 }] } } })
    ])
    await expect(api.libraryCategories()).resolves.toEqual([
      { id: 3, name: 'Favourites', order: 0 }
    ])
    const body = JSON.parse(String(calls[0].init.body)) as { operationName: string }
    expect(body.operationName).toBe('LibraryCategories')

    // The read cache is process-wide, and this test deliberately asks the same operation twice.
    resetEngineReadCache()
    const empty = client({}, [jsonResponse({ data: { categories: null } })])
    await expect(empty.api.libraryCategories()).resolves.toEqual([])
  })

  it('creates a category with the name and nothing else', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { createCategory: { category: { id: 9, name: 'Winter', order: 1 } } } })
    ])
    await expect(api.createLibraryCategory('Winter')).resolves.toEqual({
      id: 9,
      name: 'Winter',
      order: 1
    })

    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: Record<string, unknown> }
    }
    expect(body.operationName).toBe('CreateLibraryCategory')
    expect(body.variables.input).toEqual({ name: 'Winter' })
  })

  it('files a title with set operations and never sends a clear', async () => {
    const { api, calls } = client({}, [
      jsonResponse({
        data: {
          updateMangaCategories: {
            manga: { id: 7, categories: { nodes: [{ id: 3, name: 'Favourites', order: 0 }] } }
          }
        }
      })
    ])

    await expect(
      api.setMangaCategories({ mangaId: 7, add: [3], remove: [5] })
    ).resolves.toEqual({ mangaId: 7, categories: [{ id: 3, name: 'Favourites', order: 0 }] })

    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: { id: number; patch: Record<string, unknown> } }
    }
    expect(body.operationName).toBe('SetMangaCategories')
    expect(body.variables.input).toEqual({
      id: 7,
      patch: { addToCategories: [3], removeFromCategories: [5] }
    })
    expect(body.variables.input.patch).not.toHaveProperty('clearCategories')
  })

  it('reports a lost title when the category write answers nothing', async () => {
    const { api } = client({}, [
      jsonResponse({ data: { updateMangaCategories: { manga: null } } })
    ])
    await expect(api.setMangaCategories({ mangaId: 7, add: [3], remove: [] })).resolves.toBeNull()
  })

  it('deletes a grouping by id and refuses to claim it when the engine answers nothing', async () => {
    const { api, calls } = client(
      {},
      [jsonResponse({ data: { deleteCategory: { category: { id: 4 } } } })]
    )
    await expect(api.deleteLibraryCategory(4)).resolves.toBe(true)

    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: { categoryId: number } }
    }
    expect(body.operationName).toBe('DeleteLibraryCategory')
    expect(body.variables.input).toEqual({ categoryId: 4 })

    const lost = client({}, [jsonResponse({ data: { deleteCategory: { category: null } } })])
    await expect(lost.api.deleteLibraryCategory(4)).resolves.toBe(false)
  })
})

describe('error taxonomy', () => {
  it('surfaces a GraphQL errors[] payload as a typed error', async () => {
    const { api } = client({}, [
      jsonResponse({ errors: [{ message: 'Something went wrong' }, { message: 'And again' }] })
    ])
    await expect(api.ping()).rejects.toBeInstanceOf(EngineGraphQLError)
    await expect(api.ping()).rejects.toThrow(/Something went wrong; And again/)
  })

  it('treats a bare NPE from fetchSourceManga as a stale source id (D-22)', async () => {
    const sourceId = '2499283573021220255'
    const { api } = client({}, [
      jsonResponse({ errors: [{ message: 'java.lang.NullPointerException' }] })
    ])

    const error = await api.fetchSourceManga({ source: sourceId, type: 'POPULAR' }).catch((e) => e)
    expect(error).toBeInstanceOf(EngineStaleSourceError)
    expect(error.sourceId).toBe(sourceId)
    // The point of the mapping: the caller is told to re-resolve, not to show an NPE.
    expect(error.message).toMatch(/re-resolve/i)
  })

  it('does not apply the stale-source mapping to unrelated GraphQL errors', async () => {
    const { api } = client({}, [jsonResponse({ errors: [{ message: 'Validation error' }] })])
    await expect(
      api.fetchSourceManga({ source: '1', type: 'POPULAR' })
    ).rejects.toBeInstanceOf(EngineGraphQLError)
  })

  it('does not apply the stale-source mapping to a ping NPE', async () => {
    const { api } = client({}, [jsonResponse({ errors: [{ message: 'NullPointerException' }] })])
    await expect(api.ping()).rejects.toBeInstanceOf(EngineGraphQLError)
  })

  it('rejects a non-JSON body distinctly', async () => {
    const { api } = client({}, [new Response('<html>not json</html>', { status: 200 })])
    await expect(api.ping()).rejects.toThrow(/non-JSON body/)
  })

  it('reports a 401 with its status', async () => {
    const { api } = client({}, [new Response('Unauthorized', { status: 401 })])
    const error = await api.ping().catch((e) => e)
    expect(error).toBeInstanceOf(EngineHttpError)
    expect(error.status).toBe(401)
  })

  it('every error is catchable as one EngineError', async () => {
    const { api } = client({}, [new Response('nope', { status: 503 })])
    await expect(api.ping()).rejects.toBeInstanceOf(EngineError)
  })
})

describe('retry policy', () => {
  it('retries once on a network failure, then succeeds', async () => {
    const { api, calls } = client(
      {},
      [new TypeError('fetch failed'), jsonResponse({ data: { aboutServer: { version: '2.4.2366' } } })]
    )
    expect(await api.ping()).toBe('2.4.2366')
    expect(calls).toHaveLength(2)
  })

  it('gives up after one retry and says the engine may not be running', async () => {
    const { api, calls } = client({}, [new TypeError('fetch failed')])
    const error = await api.ping().catch((e) => e)
    expect(error).toBeInstanceOf(EngineNetworkError)
    expect(error.message).toMatch(/may not be running/)
    // First attempt + exactly one retry, then it stops.
    expect(calls).toHaveLength(2)
  })

  it('retries a 5xx but not a 4xx', async () => {
    const server = client({}, [new Response('boom', { status: 500 })])
    await expect(server.api.ping()).rejects.toBeInstanceOf(EngineHttpError)
    expect(server.calls).toHaveLength(2)

    const client4xx = client({}, [new Response('nope', { status: 404 })])
    await expect(client4xx.api.ping()).rejects.toBeInstanceOf(EngineHttpError)
    expect(client4xx.calls).toHaveLength(1)
  })

  it('never retries a GraphQL error, because it will fail identically', async () => {
    const { api, calls } = client({}, [jsonResponse({ errors: [{ message: 'Validation error' }] })])
    await expect(api.ping()).rejects.toBeInstanceOf(EngineGraphQLError)
    expect(calls).toHaveLength(1)
  })

  it('never retries the stale-source mapping', async () => {
    const { api, calls } = client({}, [jsonResponse({ errors: [{ message: 'NullPointerException' }] })])
    await expect(api.fetchSourceManga({ source: '1', type: 'POPULAR' })).rejects.toBeInstanceOf(
      EngineStaleSourceError
    )
    expect(calls).toHaveLength(1)
  })

  it('honours maxRetries: 0', async () => {
    const { api, calls } = client({ maxRetries: 0 }, [new TypeError('fetch failed')])
    await expect(api.ping()).rejects.toBeInstanceOf(EngineNetworkError)
    expect(calls).toHaveLength(1)
  })

  it('times out instead of hanging, and does not spend a second attempt doing it', async () => {
    // A timeout is not retried: the budget already elapsed, and a second 15 s attempt is what
    // kept Browse's Refresh control on "Refreshing…" after the screen had failed.
    const { api, calls } = client({ timeoutMs: 20 }, ['hang'])
    const error = await api.ping().catch((e) => e)
    expect(error).toBeInstanceOf(EngineTimeoutError)
    expect(error.message).toMatch(/timed out after 20 ms/)
    expect(calls).toHaveLength(1)
  })

  it('fetchSourceManga times out without retrying (adult sources can be slow)', async () => {
    vi.useFakeTimers()
    const { api, calls } = client({}, ['hang'])
    const promise = api.fetchSourceManga({ source: 'adult-source', type: 'POPULAR' })
    vi.advanceTimersByTime(30_000)
    const error = await promise.catch((e) => e)
    vi.useRealTimers()
    expect(error).toBeInstanceOf(EngineTimeoutError)
    expect(error.message).toContain('timed out after')
    expect(error.message).toContain('FetchSourceManga')
    expect(calls).toHaveLength(1) // no retry on timeout
  })
})

describe('backup operations (FR-DATA-06/07)', () => {
  const ZIP_BYTES = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from('engine-zip-payload', 'utf8')
  ])

  it('runs createBackup, then downloads its url on the live origin with the credential', async () => {
    const { api, calls } = client({ credentials: { username: 'yomu', password: 'secret' } }, [
      // A stale port, on purpose: the engine names whichever port it answered from.
      jsonResponse({ data: { createBackup: { url: 'http://127.0.0.1:1/backup/library.zip' } } }),
      new Response(ZIP_BYTES, { status: 200 })
    ])

    const bytes = await api.createBackupBytes()
    expect(bytes.equals(ZIP_BYTES)).toBe(true)
    expect(calls).toHaveLength(2)

    const first = JSON.parse(String(calls[0].init.body)) as { operationName?: string }
    expect(first.operationName).toBe('CreateBackup')

    expect(calls[1].url).toBe(`http://127.0.0.1:${PORT}/backup/library.zip`)
    const headers = calls[1].init.headers as Record<string, string>
    expect(headers['authorization']).toBe(
      `Basic ${Buffer.from('yomu:secret', 'utf8').toString('base64')}`
    )
  })

  it('refuses a 200 answer that is not a zip archive', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { createBackup: { url: `http://127.0.0.1:${PORT}/backup/x.zip` } } }),
      new Response('<html>an error page, not a backup</html>', { status: 200 })
    ])

    await expect(api.createBackupBytes()).rejects.toThrow(/not a zip/)
    expect(calls).toHaveLength(2)
  })

  it('times out the backup download with no second attempt', async () => {
    const { api, calls } = client({}, [
      jsonResponse({ data: { createBackup: { url: `http://127.0.0.1:${PORT}/backup/x.zip` } } }),
      'hang'
    ])

    const error = await api.createBackupBytes(20).catch((e) => e)
    expect(error).toBeInstanceOf(EngineTimeoutError)
    expect(error.message).toMatch(/backup download timed out after 20 ms/)
    expect(calls).toHaveLength(2) // mutation + exactly one download
  })

  it('uploads the archive as GraphQL multipart and returns the restore job id', async () => {
    const { api, calls } = client({ credentials: { username: 'yomu', password: 'secret' } }, [
      jsonResponse({
        data: {
          restoreBackup: {
            id: 'job-7',
            status: { state: 'RESTORING_MANGA', mangaProgress: 3, totalManga: 9 }
          }
        }
      })
    ])

    await expect(api.restoreBackupBytes(ZIP_BYTES, 'mine.zip')).resolves.toBe('job-7')

    const body = calls[0].init.body
    expect(body).toBeInstanceOf(FormData)
    const form = body as FormData

    const operations = JSON.parse(String(form.get('operations'))) as {
      operationName?: string
      variables?: { input?: { backup?: unknown } }
    }
    expect(operations.operationName).toBe('RestoreBackup')
    expect(operations.variables?.input?.backup).toBeNull()

    const map = JSON.parse(String(form.get('map'))) as Record<string, string[]>
    expect(map['0']).toEqual(['variables.input.backup'])

    const file = form.get('0')
    expect(file).not.toBeNull()
    const part = file as Blob & { name?: string }
    expect(part.name).toBe('mine.zip')
    expect(part.size).toBe(ZIP_BYTES.byteLength)

    // fetch derives the multipart boundary; we must not set content-type ourselves.
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers['content-type']).toBeUndefined()
    expect(headers['authorization']).toBe(
      `Basic ${Buffer.from('yomu:secret', 'utf8').toString('base64')}`
    )
  })

  it('refuses an empty upload without touching the network', async () => {
    const { api, calls } = client()
    await expect(api.restoreBackupBytes(Buffer.alloc(0))).rejects.toThrow(/empty/)
    expect(calls).toHaveLength(0)
  })

  it('reads a known restore state and null for an id the engine forgot', async () => {
    const { api } = client({}, [
      jsonResponse({
        data: { restoreStatus: { state: 'SUCCESS', mangaProgress: 12, totalManga: 12 } }
      }),
      jsonResponse({ data: { restoreStatus: null } })
    ])

    await expect(api.backupRestoreStatus('job-7')).resolves.toEqual({
      state: 'SUCCESS',
      mangaProgress: 12,
      totalManga: 12
    })
    await expect(api.backupRestoreStatus('gone')).resolves.toBeNull()
  })

  it('rejects an unknown restore state instead of passing it through', async () => {
    const { api } = client({}, [
      jsonResponse({ data: { restoreStatus: { state: 'EXPLODED', mangaProgress: 0, totalManga: 0 } } })
    ])
    await expect(api.backupRestoreStatus('job-9')).rejects.toThrow(/unknown restore state/)
  })
})

describe('cache clearing (FR-DATA-05)', () => {
  it('sends only the caches asked for and reports what the engine cleared', async () => {
    const { api, calls } = client({}, [
      jsonResponse({
        data: {
          clearCachedImages: { cachedPages: true, cachedThumbnails: false, downloadedThumbnails: false }
        }
      })
    ])
    await expect(api.clearCachedImages({ pages: true })).resolves.toEqual({
      pages: true,
      thumbnails: false,
      downloadedThumbnails: false
    })
    const body = JSON.parse(String(calls[0].init.body)) as {
      operationName: string
      variables: { input: Record<string, boolean> }
    }
    expect(body.operationName).toBe('ClearCachedImages')
    expect(body.variables.input).toEqual({
      cachedPages: true,
      cachedThumbnails: false,
      downloadedThumbnails: false
    })
  })

  it('clears nothing unless a cache is named', async () => {
    const { api, calls } = client({}, [
      jsonResponse({
        data: {
          clearCachedImages: { cachedPages: false, cachedThumbnails: false, downloadedThumbnails: false }
        }
      })
    ])
    await api.clearCachedImages({})
    const body = JSON.parse(String(calls[0].init.body)) as {
      variables: { input: Record<string, boolean> }
    }
    expect(body.variables.input).toEqual({
      cachedPages: false,
      cachedThumbnails: false,
      downloadedThumbnails: false
    })
  })
})