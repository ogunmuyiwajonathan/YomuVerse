/**
 * TXT / Markdown import parser (FR-NOV-03).
 *
 * Detects chapters by heading patterns (Chapter N, Prologue, Epilogue, ##, roman numerals).
 * If no headings are found, splits by size into named Parts.
 * Detects encoding (UTF-8, UTF-16, Windows-1252).
 */

import { join } from 'node:path'
import { readFile, mkdir, writeFile } from 'node:fs/promises'

/** A parsed chapter before it is written to disk. */
interface ParsedChapter {
  /** 1-based chapter number. */
  readonly number: number
  readonly title: string | null
  readonly html: string
  readonly textContent: string
}

/** A parsed text document before it is stored. */
interface ParsedText {
  readonly title: string
  readonly author: string | null
  readonly description: string | null
  readonly language: string | null
  readonly cover: string | null
  readonly chapters: ParsedChapter[]
}

/** Heading detection patterns, most specific first. */
const CHAPTER_PATTERNS: RegExp[] = [
  /^(chapter\s+\d+[.\s]*.*)/i,
  /^(prologue\b.*)/i,
  /^(epilogue\b.*)/i,
  /^(part\s+\d+[.\s]*.*)/i,
  /^(book\s+\d+[.\s]*.*)/i,
  /^(#{1,6}\s+.+)/,
  /^(chapter\s+[ivxlcdm]+[.\s]*.*)/i,
  /^([ivxlcdm]+\.\s+.+)/i
]

/** Bytes 0x80–0x9F in Windows-1252 differ from Latin-1 (curly quotes, dashes, €). */
const CP1252_HIGH =
  '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ'

/** Decode as Windows-1252: the code page real "ANSI" TXT files were saved in. */
function decodeCp1252(bytes: Buffer): string {
  let out = ''
  for (const byte of bytes) {
    out += byte >= 0x80 && byte <= 0x9f ? CP1252_HIGH[byte - 0x80] : String.fromCharCode(byte)
  }
  return out
}

/**
 * Detect encoding from BOM, then fall back UTF-8 → Windows-1252.
 * `Buffer.toString('utf8')` never throws — it silently turns bad bytes into
 * U+FFFD — so invalid-UTF-8 detection must use a fatal decoder instead.
 */
function decodeText(bytes: Buffer): string {
  // UTF-16 BE BOM: swap byte pairs, then read as UTF-16LE.
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const body = bytes.subarray(2)
    const swapped = Buffer.alloc(body.length - (body.length % 2))
    for (let i = 0; i + 1 < body.length; i += 2) {
      swapped[i] = body[i + 1]
      swapped[i + 1] = body[i]
    }
    return swapped.toString('utf16le')
  }
  // UTF-16 LE BOM.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return bytes.subarray(2).toString('utf16le')
  }
  // UTF-8 BOM.
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return bytes.subarray(3).toString('utf8')
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return decodeCp1252(bytes)
  }
}

/** Check if a line looks like a chapter heading. */
function isChapterHeading(line: string): { isHeading: boolean; title: string } | null {
  const trimmed = line.trim()
  if (trimmed.length === 0 || trimmed.length > 120) return null

  for (const pattern of CHAPTER_PATTERNS) {
    const match = trimmed.match(pattern)
    if (match) {
      return { isHeading: true, title: (match[1] ?? trimmed).trim() }
    }
  }

  // All-caps short line could be a heading.
  if (trimmed.length > 2 && trimmed.length < 60 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
    return { isHeading: true, title: trimmed }
  }

  return null
}

/** Characters before a heading-less file is split into named Parts. */
const PART_SPLIT_THRESHOLD = 40_000

/** Parse plain text into chapters. */
export function parseText(text: string, fileName: string): ParsedText {
  const lines = text.split(/\r?\n/)
  const chapters: ParsedChapter[] = []
  let currentChapter: { number: number; title: string | null; lines: string[] } | null = null
  let chapterNumber = 0
  let sawHeading = false

  for (const line of lines) {
    const heading = isChapterHeading(line)
    if (heading) {
      sawHeading = true
      if (currentChapter) {
        chapters.push(buildChapter(currentChapter))
      }
      chapterNumber += 1
      currentChapter = {
        number: chapterNumber,
        title: heading.title,
        lines: []
      }
    } else if (currentChapter) {
      currentChapter.lines.push(line)
    } else {
      chapterNumber += 1
      currentChapter = { number: chapterNumber, title: null, lines: [line] }
    }
  }

  if (currentChapter) {
    chapters.push(buildChapter(currentChapter))
  }

  // No headings anywhere: honour the "splits by size into named Parts" promise
  // for long files, so a huge chapter-less TXT still reads in chunks.
  if (!sawHeading && chapters.length === 1 && chapters[0].textContent.length > PART_SPLIT_THRESHOLD) {
    const parts = splitIntoParts(chapters[0].textContent)
    if (parts.length > 1) {
      chapters.length = 0
      chapters.push(...parts)
    }
  }

  // If we found headings but some chapters have no title, give them generic names.
  const finalChapters = chapters.map((chapter) => ({
    ...chapter,
    title: (chapter.title ?? `Chapter ${chapter.number}`).replace(/^#{1,6}\s*/, '')
  }))

  return {
    title: deriveTitle(fileName),
    author: null,
    description: null,
    language: null,
    cover: null,
    chapters: finalChapters
  }
}

/** Split a heading-less document into "Part N" chapters at paragraph boundaries. */
function splitIntoParts(text: string): ParsedChapter[] {
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0)
  const groups: string[][] = []
  let current: string[] = []
  let currentLength = 0

  for (const paragraph of paragraphs) {
    // Always take at least one paragraph so an over-long paragraph still advances.
    if (current.length > 0 && currentLength + paragraph.length > PART_SPLIT_THRESHOLD) {
      groups.push(current)
      current = []
      currentLength = 0
    }
    current.push(paragraph)
    currentLength += paragraph.length + 2
  }
  if (current.length > 0) groups.push(current)

  return groups.map((group, index) =>
    buildChapter({
      number: index + 1,
      title: `Part ${index + 1}`,
      lines: [group.join('\n\n')]
    })
  )
}

/** Build a ParsedChapter from accumulated lines. */
function buildChapter(chapter: { number: number; title: string | null; lines: string[] }): ParsedChapter {
  const text = chapter.lines.join('\n').trim()
  const paragraphs = text.split(/\n\s*\n/).filter((p) => p.trim().length > 0)
  const html = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')
  return {
    number: chapter.number,
    title: chapter.title,
    html,
    textContent: text
  }
}

/** Derive a title from a file name. */
function deriveTitle(fileName: string): string {
  const name = fileName.replace(/\.[^/.]+$/, '')
  return name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Escape HTML special characters. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Read and parse a TXT/MD file from disk. */
export async function parseTextFile(filePath: string): Promise<ParsedText> {
  const bytes = await readFile(filePath)
  const text = decodeText(bytes)
  const fileName = filePath.split(/[\\/]/).pop() ?? 'Untitled'
  return parseText(text, fileName)
}

/** Write parsed chapters to disk under the novel's import folder. */
export async function writeTextChapters(
  novelsDir: string,
  novelId: number,
  chapters: ParsedChapter[]
): Promise<string[]> {
  const chapterDir = join(novelsDir, 'imports', String(novelId))
  await mkdir(chapterDir, { recursive: true })

  const paths: string[] = []
  for (const chapter of chapters) {
    const safeTitle = (chapter.title ?? `Chapter ${chapter.number}`).replace(/[^a-z0-9]+/gi, '-').slice(0, 60)
    const fileName = `${String(chapter.number).padStart(4, '0')}-${safeTitle}.html`
    const filePath = join(chapterDir, fileName)
    await writeFile(filePath, chapter.html, 'utf8')
    paths.push(filePath)
  }
  return paths
}
