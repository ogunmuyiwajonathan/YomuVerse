import { describe, expect, it } from 'vitest'

import type { EngineClient } from '../engine/client'
import { createDiscoveryService } from './service'

/**
 * FR-RDR-01/02: the reader asks main for a chapter, never the engine directly, and never has to
 * know the engine's port. The engine answers with relative paths; the service must resolve them
 * before they cross IPC (SYS-06a).
 */
function serviceWith(client: Partial<EngineClient>) {
  return createDiscoveryService({
    withClient: (work) => work(client as EngineClient)
  })
}

describe('discovery.chapterPages', () => {
  it('resolves engine-relative page paths against the loopback origin', async () => {
    const service = serviceWith({
      fetchChapterPages: async ({ chapterId }) => ({
        chapterId,
        pages: [
          '/api/v1/manga/1/chapter/3/page/0',
          '/api/v1/manga/1/chapter/3/page/1'
        ]
      }),
      pageUrl: (path) => `http://127.0.0.1:4571${path}`
    })

    const result = await service.chapterPages(3)

    expect(result).toEqual({
      ok: true,
      data: {
        chapterId: 3,
        pages: [
          'http://127.0.0.1:4571/api/v1/manga/1/chapter/3/page/0',
          'http://127.0.0.1:4571/api/v1/manga/1/chapter/3/page/1'
        ]
      }
    })
  })

  it('keeps an empty page list honest instead of inventing pages', async () => {
    const service = serviceWith({
      fetchChapterPages: async ({ chapterId }) => ({ chapterId, pages: [] }),
      pageUrl: (path) => `http://127.0.0.1:4571${path}`
    })

    const result = await service.chapterPages(7)

    expect(result).toEqual({ ok: true, data: { chapterId: 7, pages: [] } })
  })

  it('translates an engine failure into a DiscoveryResult', async () => {
    const service = createDiscoveryService({
      withClient: async () => {
        throw new Error('source is gone')
      }
    })

    const result = await service.chapterPages(9)

    expect(result).toEqual({ ok: false, error: { kind: 'failed', message: 'source is gone' } })
  })
})
