import { describe, expect, it } from 'vitest'

import { genreRowId, orderGenres } from './genreRows'

describe('orderGenres', () => {
  it('leads with the curated order, then the rest alphabetically', () => {
    const genres = ['Thriller', 'Mecha', 'Action', 'Comedy', 'Ecchi', 'Drama']
    expect(orderGenres(genres, true)).toEqual([
      'Action',
      'Comedy',
      'Drama',
      'Thriller',
      'Ecchi',
      'Mecha'
    ])
  })

  it('drops adult-only genres (Hentai and Ecchi) while 18+ is off and keeps them when it is on', () => {
    const genres = ['Action', 'Hentai', 'Ecchi']
    expect(orderGenres(genres, false)).toEqual(['Action'])
    expect(orderGenres(genres, true)).toEqual(['Action', 'Ecchi', 'Hentai'])
  })

  it('is case-insensitive about the adult genres and never duplicates a genre', () => {
    expect(orderGenres(['hentai', 'Action', 'Action'], false)).toEqual(['Action'])
    expect(orderGenres(['HENTAI', 'ECCHI'], false)).toEqual([])
    expect(orderGenres(['Ecchi', 'Action'], false)).toEqual(['Action'])
  })

  it('keeps a genre AniList adds later instead of dropping it', () => {
    expect(orderGenres(['Action', 'Isekai'], true)).toEqual(['Action', 'Isekai'])
  })
})

describe('genreRowId', () => {
  it('builds a stable test id from the genre name', () => {
    expect(genreRowId('Slice of Life')).toBe('discover-row-genre-slice-of-life')
    expect(genreRowId('Sci-Fi')).toBe('discover-row-genre-sci-fi')
  })
})
