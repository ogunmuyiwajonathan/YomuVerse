import { describe, expect, it } from 'vitest'

import { parseSourceDescription } from './parseSourceDescription'

/**
 * The real Asura Scans description for Overgeared, shortened to the parts the parser cares
 * about: the stats prefix run into the synopsis, and the alt list flattened with " - ".
 */
describe('parseSourceDescription', () => {
  it('splits a flattened Asura description into synopsis, stats and titles', () => {
    const raw =
      "Rank: #1 • Rating: 9.10 • Bookmarks: 67.7K Shin Youngwoo (a.k.a. Greed) is an unlucky man in life. " +
      "Alternative Titles: - 템펠 - Overgeared - Grid's Item Peak - Item Overgeared"

    const parsed = parseSourceDescription(raw)

    expect(parsed.synopsis).toBe('Shin Youngwoo (a.k.a. Greed) is an unlucky man in life.')
    expect(parsed.rank).toBe('1')
    expect(parsed.rating).toBe('9.10')
    expect(parsed.bookmarks).toBe('67.7K')
    expect(parsed.altTitles).toEqual([
      '템펠',
      'Overgeared',
      "Grid's Item Peak",
      'Item Overgeared'
    ])
  })

  it('reads a newline-bulleted title list and keeps stats on the first line', () => {
    const raw = [
      'Rank: #1 • Rating: 9.10 • Bookmarks: 67.7K',
      'Shin Youngwoo is an unlucky man.',
      'Alternative Titles:',
      '- 템펠',
      '- Overgeared',
      '- Over Geared'
    ].join('\n')

    const parsed = parseSourceDescription(raw)

    expect(parsed.synopsis).toBe('Shin Youngwoo is an unlucky man.')
    expect(parsed.rank).toBe('1')
    expect(parsed.rating).toBe('9.10')
    expect(parsed.bookmarks).toBe('67.7K')
    expect(parsed.altTitles).toEqual(['템펠', 'Overgeared', 'Over Geared'])
  })

  it('returns a description with no known structure unchanged', () => {
    const raw = 'A swordsman walks into a tower, and the tower does not let him leave.'

    const parsed = parseSourceDescription(raw)

    expect(parsed.synopsis).toBe(raw)
    expect(parsed.rank).toBeNull()
    expect(parsed.rating).toBeNull()
    expect(parsed.bookmarks).toBeNull()
    expect(parsed.altTitles).toEqual([])
  })

  it('never splits a title on a bare hyphen', () => {
    const parsed = parseSourceDescription(
      'Alternative Titles:\n- Spider-Man\n- X-Men\n- Re:Zero - Starting Life in Another World'
    )

    // Only the spaced " - " inside Re:Zero is a separator; the hyphen inside Spider-Man is not.
    expect(parsed.altTitles).toEqual([
      'Spider-Man',
      'X-Men',
      'Re:Zero',
      'Starting Life in Another World'
    ])
  })

  it('drops duplicate titles and surrounding whitespace', () => {
    const parsed = parseSourceDescription(
      'Alternative Titles: -  Overgeared  - overgeared - Grid’s Item Peak  '
    )

    expect(parsed.altTitles).toEqual(['Overgeared', 'Grid’s Item Peak'])
  })

  it('keeps stats when the source lists no alternative titles', () => {
    const parsed = parseSourceDescription('Rank: #2 • Rating: 8.5 • Bookmarks: 1.2M\nA short synopsis.')

    expect(parsed.synopsis).toBe('A short synopsis.')
    expect(parsed.rank).toBe('2')
    expect(parsed.bookmarks).toBe('1.2M')
    expect(parsed.altTitles).toEqual([])
  })

  it('treats an empty description as empty', () => {
    expect(parseSourceDescription('   ')).toEqual({
      synopsis: '',
      rank: null,
      rating: null,
      bookmarks: null,
      altTitles: []
    })
  })
})
