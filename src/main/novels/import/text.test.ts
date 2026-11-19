/**
 * TXT import parser (FR-NOV-03): chapter detection, encoding detection, and
 * the heading-less size split into Parts.
 *
 * Fixtures are synthetic strings/bytes written at test time only; no real
 * books in the repo.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseText, parseTextFile } from './text'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-text-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

describe('chapter detection', () => {
  it('splits on Chapter N, Prologue and markdown headings', () => {
    const parsed = parseText(
      [
        'Chapter 1',
        'First chapter body.',
        '',
        'Chapter 2',
        'Second chapter body.',
        '',
        'Prologue',
        'Before it began.',
        '',
        '# Appendix',
        'Extra material.'
      ].join('\n'),
      'book.txt'
    )
    expect(parsed.chapters.map((c) => c.title)).toEqual([
      'Chapter 1',
      'Chapter 2',
      'Prologue',
      'Appendix'
    ])
    expect(parsed.chapters[1].textContent).toContain('Second chapter body.')
  })

  it('keeps a heading-less short file as one readable chapter', () => {
    const parsed = parseText('Just a paragraph.\n\nAnd another one.', 'notes.txt')
    expect(parsed.chapters).toHaveLength(1)
    expect(parsed.chapters[0].title).toBe('Chapter 1')
    expect(parsed.chapters[0].textContent).toContain('Just a paragraph.')
  })

  it('derives the title from the file name', () => {
    expect(parseText('body', 'my_great-book.txt').title).toBe('My Great Book')
  })
})

describe('heading-less size split', () => {
  it('splits a very long heading-less file into named Parts', () => {
    const paragraph = 'Lorem-style synthetic filler paragraph used only by this test. '
    const long = Array.from(
      { length: 900 },
      (_, i) => `Paragraph ${i}: ${paragraph.repeat(8)}`
    ).join('\n\n')
    expect(long.length).toBeGreaterThan(40_000)

    const parsed = parseText(long, 'huge.txt')
    expect(parsed.chapters.length).toBeGreaterThan(1)
    expect(parsed.chapters.map((c) => c.title)).toEqual(
      parsed.chapters.map((_, i) => `Part ${i + 1}`)
    )
    // Nothing is lost in the split: every paragraph survives somewhere.
    const all = parsed.chapters.map((c) => c.textContent).join('\n\n')
    for (const marker of ['Paragraph 0:', 'Paragraph 400:', 'Paragraph 899:']) {
      expect(all).toContain(marker)
    }
    for (const chapter of parsed.chapters) {
      expect(chapter.textContent.length).toBeLessThan(200_000)
    }
  })

  it('does not split a short heading-less file', () => {
    const parsed = parseText('Short but fine.', 'short.txt')
    expect(parsed.chapters).toHaveLength(1)
    expect(parsed.chapters[0].title).toBe('Chapter 1')
  })
})

describe('HTML escaping', () => {
  it('escapes markup in chapter text', () => {
    const parsed = parseText('Danger <script>alert(1)</script> & "quotes"', 'x.txt')
    expect(parsed.chapters[0].html).not.toContain('<script>')
    expect(parsed.chapters[0].html).toContain('&lt;script&gt;')
    expect(parsed.chapters[0].html).toContain('&amp;')
  })
})

describe('encoding detection', () => {
  const read = async (name: string, bytes: Buffer | string): Promise<string> => {
    const file = join(dir, name)
    await writeFile(file, bytes)
    const parsed = await parseTextFile(file)
    return parsed.chapters.map((c) => c.textContent).join('\n')
  }

  it('reads plain UTF-8 including multi-byte characters', async () => {
    const text = await read('utf8.txt', 'caf\u00e9 \u201Csmart quotes\u201D \u2014 dash')
    expect(text).toContain('caf\u00e9')
    expect(text).toContain('\u201Csmart quotes\u201D')
    expect(text).not.toContain('\uFFFD')
  })

  it('strips a UTF-8 BOM', async () => {
    const file = join(dir, 'bom.txt')
    await writeFile(
      file,
      Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('BOM body', 'utf8')])
    )
    const parsed = await parseTextFile(file)
    expect(parsed.chapters[0].textContent).toContain('BOM body')
    expect(parsed.chapters[0].textContent).not.toContain('\uFEFF')
  })

  it('decodes UTF-16LE via its BOM', async () => {
    const body = 'Chapter 1\ncaf\u00e9 r\u00e9sum\u00e9'
    const file = join(dir, 'le.txt')
    await writeFile(
      file,
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(body, 'utf16le')])
    )
    const parsed = await parseTextFile(file)
    expect(parsed.chapters[0].textContent).toContain('caf\u00e9 r\u00e9sum\u00e9')
    expect(parsed.chapters[0].textContent).not.toContain('\u0000')
  })

  it('decodes UTF-16BE via its BOM', async () => {
    const body = 'Chapter 1\nna\u00efve fa\u00e7ade'
    const utf16le = Buffer.from(body, 'utf16le')
    const swapped = Buffer.alloc(utf16le.length)
    for (let i = 0; i + 1 < utf16le.length; i += 2) {
      swapped[i] = utf16le[i + 1]
      swapped[i + 1] = utf16le[i]
    }
    const file = join(dir, 'be.txt')
    await writeFile(file, Buffer.concat([Buffer.from([0xfe, 0xff]), swapped]))
    const parsed = await parseTextFile(file)
    expect(parsed.chapters[0].textContent).toContain('na\u00efve fa\u00e7ade')
    expect(parsed.chapters[0].textContent).not.toContain('\u0000')
  })

  it('falls back to Windows-1252 for bytes that are not valid UTF-8', async () => {
    // "caf\u00e9\u2019s \u201Cquote\u201D" saved as ANSI: 0xE9, 0x92, 0x93, 0x94 — invalid UTF-8.
    const bytes = Buffer.from([
      0x63, 0x61, 0x66, 0xe9, 0x73, 0x20, 0x92, 0x73, 0x20, 0x93, 0x71, 0x75, 0x6f, 0x74, 0x65,
      0x94
    ])
    const text = await read('ansi.txt', bytes)
    expect(text).toContain('caf\u00e9')
    expect(text).toContain('\u2019s')
    expect(text).toContain('\u201Cquote\u201D')
    expect(text).not.toContain('\uFFFD')
  })
})