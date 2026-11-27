import { describe, expect, it } from 'vitest'

import {
  createNovelHubClient,
  parseBook,
  parseChapterList,
  parseCover,
  parseDetail,
  parseSection,
  type NovelHubFetch
} from './novelHubClient'

const envelope = (data: unknown, code = 0, message = 'ok') =>
  ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: null,
    text: async () => JSON.stringify({ code, message, data })
  }) as unknown as Response

const clientWith = (responses: readonly Response[]) => {
  let index = 0
  const impl = (async () => responses[Math.min(index++, responses.length - 1)]) as unknown as NovelHubFetch
  return { client: createNovelHubClient(impl), calls: () => index }
}

describe('NovelHub parsers (fixtures only, no network)', () => {
  it('parses a cover object or a bare URL', () => {
    expect(parseCover({ url: 'https://x/c.jpg', width: 300, height: 450 })).toEqual({
      url: 'https://x/c.jpg',
      width: 300,
      height: 450
    })
    expect(parseCover('https://x/c.jpg')).toBe('https://x/c.jpg')
    expect(parseCover(null)).toBeNull()
  })

  it('parses books and sections from contentList', () => {
    const book = parseBook({ novelId: '1', title: 'A', author: 'B', cover: { url: 'https://x/c.jpg' } })
    expect(book?.title).toBe('A')
    expect(parseBook({ title: 'missing id' })).toBeNull()
    const section = parseSection({ title: 'Best', contentList: [book, null] })
    expect(section?.title).toBe('Best')
    expect(section?.contentList).toHaveLength(1)
  })

  it('parses detail and a sorted chapter list', () => {
    const detail = parseDetail({ novelId: '1', title: 'A', lastUpdateTime: '1739427165', totalChapters: 2 })
    expect(detail?.lastUpdateTime).toBe(1739427165)
    expect(detail?.totalChapters).toBe(2)
    const chapters = parseChapterList({
      list: [
        { seq: 2, chapterName: 'Two', fileUrl: 'https://x/2.txt' },
        { seq: 1, chapterName: 'One', fileUrl: 'https://x/1.txt', lastUpdateTime: '1739427165' },
        { seq: 3, chapterName: 'No url' }
      ]
    })
    expect(chapters.map((c) => c.seq)).toEqual([1, 2])
    expect(chapters[0].lastUpdateTime).toBe(1739427165)
  })
})

describe('NovelHub client', () => {
  it('accepts code 0 and rejects other envelopes', async () => {
    const { client } = clientWith([envelope({ novelId: '1', title: 'A' })])
    await expect(client.detail('1')).resolves.toMatchObject({ title: 'A' })
    const bad = clientWith([envelope(null, 401, 'JWT token is missing')])
    await expect(bad.client.detail('1')).rejects.toThrow('401')
  })

  it('caches a successful call by path', async () => {
    const { client, calls } = clientWith([envelope({ novelId: '1', title: 'A' })])
    await client.detail('1')
    await client.detail('1')
    expect(calls()).toBe(1)
  })

  it('rejects a response larger than the declared cap', async () => {
    const huge = {
      ok: true,
      status: 200,
      headers: { get: () => '99999999' },
      body: null,
      text: async () => '{}'
    } as unknown as Response
    const { client } = clientWith([huge])
    await expect(client.detail('1')).rejects.toThrow(/too large/)
  })

  it('only fetches chapter text over HTTPS and refuses an empty body', async () => {
    const { client } = clientWith([])
    await expect(client.fetchChapterText('http://x/1.txt')).rejects.toThrow(/HTTPS/)
    const blank = {
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: null,
      text: async () => '   '
    } as unknown as Response
    const empty = clientWith([blank])
    await expect(empty.client.fetchChapterText('https://x/1.txt')).rejects.toThrow(/empty/)
  })

  it('never calls an auth-gated route', async () => {
    const seen: string[] = []
    const impl = (async (url: string) => {
      seen.push(url)
      return envelope({ list: [], rankings: [], genres: [] })
    }) as unknown as NovelHubFetch
    const client = createNovelHubClient(impl)
    await client.catalog()
    expect(seen.every((url) => !url.includes('group-content-list') && !url.includes('user/info'))).toBe(true)
    expect(seen.some((url) => url.includes('code='))).toBe(false)
  })
})
