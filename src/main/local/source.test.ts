import { describe, expect, it, vi } from 'vitest'

import { applyLocalSource, scanLocalSource, type LocalSourceClient } from './source'

function fakeClient(options: { withSource?: boolean } = {}): LocalSourceClient & {
  setLocalSourcePath: ReturnType<typeof vi.fn>
  fetchSourceManga: ReturnType<typeof vi.fn>
  sourceMangaCount: ReturnType<typeof vi.fn>
} {
  const withSource = options.withSource ?? true
  return {
    sources: async () =>
      withSource
        ? ([
            {
              id: '0',
              name: 'Local source',
              extension: { pkgName: 'eu.kanade.tachiyomi.source.local' }
            },
            { id: '42', name: 'Other', extension: { pkgName: 'other.source' } }
          ] as never)
        : ([] as never),
    setLocalSourcePath: vi.fn(async () => undefined),
    fetchSourceManga: vi.fn(async () => ({ hasNextPage: false, mangas: [] })),
    sourceMangaCount: vi.fn(async () => 12)
  }
}

describe('applyLocalSource (FR-DL-08)', () => {
  it('writes the folder to the engine and re-indexes it', async () => {
    const client = fakeClient()

    const status = await applyLocalSource(client, 'C:/comics')

    expect(client.setLocalSourcePath).toHaveBeenCalledWith('C:/comics')
    expect(client.fetchSourceManga).toHaveBeenCalledWith({
      source: '0',
      type: 'POPULAR',
      page: 1
    })
    expect(status).toEqual({ dir: 'C:/comics', sourceId: '0', indexed: 12 })
  })

  it('clears the path without fetching or counting on clear', async () => {
    const client = fakeClient()

    const status = await applyLocalSource(client, null)

    expect(client.setLocalSourcePath).toHaveBeenCalledWith('')
    expect(client.fetchSourceManga).not.toHaveBeenCalled()
    expect(client.sourceMangaCount).not.toHaveBeenCalled()
    expect(status).toEqual({ dir: null, sourceId: null, indexed: 0 })
  })
})

describe('scanLocalSource', () => {
  it('reports a missing local source instead of throwing', async () => {
    const client = fakeClient({ withSource: false })

    expect(await scanLocalSource(client, 'C:/comics')).toEqual({
      dir: 'C:/comics',
      sourceId: null,
      indexed: 0
    })
    expect(client.fetchSourceManga).not.toHaveBeenCalled()
  })

  it('does not fetch when the folder is null but still reports the source', async () => {
    const client = fakeClient()

    expect(await scanLocalSource(client, null)).toEqual({ dir: null, sourceId: '0', indexed: 12 })
    expect(client.fetchSourceManga).not.toHaveBeenCalled()
  })
})