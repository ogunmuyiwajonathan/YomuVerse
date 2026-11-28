import { describe, expect, it } from 'vitest'

import type { NovelHubBook, NovelHubCatalog } from '@shared/novel'

import { bookCoverUrl, buildShelves, isMatureBook, parseNovelId, SHELF_LIMIT } from './novelHubFilters'

const book = (novelId: string, extra: Partial<NovelHubBook> = {}): NovelHubBook => ({
  novelId,
  title: `Book ${novelId}`,
  ...extra
})

const catalog = (over: Partial<NovelHubCatalog> = {}): NovelHubCatalog => ({
  home: [{ title: 'Top picks', contentList: [book('1'), book('2')] }],
  rankings: [],
  genres: [],
  ...over
})

describe('parseNovelId', () => {
  it('accepts a bare id with surrounding spaces', () => {
    expect(parseNovelId('  1626278406411666880 ')).toBe('1626278406411666880')
  })

  it('pulls the id out of a pasted link', () => {
    expect(parseNovelId('https://novelhub.example/novel?novelId=123456')).toBe('123456')
    expect(parseNovelId('https://novelhub.example/novel/123456?from=home')).toBe('123456')
  })

  it('rejects text, short numbers and empty input', () => {
    expect(parseNovelId('')).toBeNull()
    expect(parseNovelId('super gene')).toBeNull()
    expect(parseNovelId('12345')).toBeNull()
  })
})

describe('18+ gate', () => {
  it('treats a mature genre as mature and leaves ordinary genres alone', () => {
    expect(isMatureBook(book('1', { genres: ['Fantasy', 'Adult'] }))).toBe(true)
    expect(isMatureBook(book('1', { genres: ['Erotica'] }))).toBe(true)
    expect(isMatureBook(book('1', { genres: ['Fantasy', 'Romance'] }))).toBe(false)
    expect(isMatureBook(book('1'))).toBe(false)
  })

  it('drops mature books, and a shelf left empty, while the switch is off', () => {
    const data = catalog({
      home: [
        { title: 'Mixed', contentList: [book('1'), book('2', { genres: ['Adult'] })] },
        { title: 'Only adult', contentList: [book('3', { genres: ['Mature'] })] }
      ]
    })
    const off = buildShelves(data, false)
    expect(off).toHaveLength(1)
    expect(off[0].books.map((b) => b.novelId)).toEqual(['1'])
    const on = buildShelves(data, true)
    expect(on).toHaveLength(2)
    expect(on[1].books.map((b) => b.novelId)).toEqual(['3'])
  })
})

describe('buildShelves', () => {
  it('keeps home, rankings and genres in order and falls back to the group name', () => {
    const shelves = buildShelves(
      catalog({
        home: [{ contentList: [book('1')] }],
        rankings: [{ title: 'Weekly', contentList: [book('2')] }],
        genres: [{ title: 'Action', contentList: [book('3')] }]
      }),
      false
    )
    expect(shelves.map((s) => s.title)).toEqual(['Home', 'Weekly', 'Action'])
    expect(shelves.map((s) => s.key)).toEqual(['home-0', 'rankings-0', 'genres-0'])
  })

  it('drops empty shelves, duplicate ids and books past the row limit', () => {
    const many = Array.from({ length: SHELF_LIMIT + 5 }, (_, i) => book(String(100 + i)))
    const shelves = buildShelves(
      catalog({
        home: [{ title: 'A', contentList: [book('1'), book('1'), ...many] }, { contentList: [] }]
      }),
      false
    )
    expect(shelves).toHaveLength(1)
    expect(shelves[0].books).toHaveLength(SHELF_LIMIT)
    expect(shelves[0].books.filter((b) => b.novelId === '1')).toHaveLength(1)
  })
})

describe('bookCoverUrl', () => {
  it('reads a cover from either shape and returns null when there is none', () => {
    expect(bookCoverUrl(book('1', { cover: 'https://x/c.jpg' }))).toBe('https://x/c.jpg')
    expect(bookCoverUrl(book('1', { cover: { url: 'https://x/d.jpg' } }))).toBe('https://x/d.jpg')
    expect(bookCoverUrl(book('1', { cover: null }))).toBeNull()
    expect(bookCoverUrl(book('1', { cover: '  ' }))).toBeNull()
  })
})
