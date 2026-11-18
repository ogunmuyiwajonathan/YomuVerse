/**
 * HTML / DOCX import parser (FR-NOV-03).
 *
 * Splits on h1/h2 headings into chapters. DOCX is converted via mammoth to HTML first.
 * Uses regex-based parsing (no DOM) so it works in the Node.js main process.
 */

import { join } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import mammoth from 'mammoth'

/** A parsed chapter before it is written to disk. */
interface ParsedChapter {
  readonly number: number
  readonly title: string | null
  readonly html: string
  readonly textContent: string
}

/** A parsed HTML/DOCX document before it is stored. */
interface ParsedHtmlDoc {
  readonly title: string
  readonly author: string | null
  readonly description: string | null
  readonly language: string | null
  readonly cover: string | null
  readonly chapters: ParsedChapter[]
}

const HEADING_RE = /^<h([12])\b[^>]*>(.*?)<\/h[12]>\s*$/i
const TAG_RE = /<[^>]*>/g

/** Strip all HTML tags, returning plain text. */
function stripTags(html: string): string {
  return html.replace(TAG_RE, ' ').replace(/\s+/g, ' ').trim()
}

/** Parse HTML into chapters split on h1/h2 headings. */
export function parseHtml(html: string, fileName: string): ParsedHtmlDoc {
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i)
  const title = titleMatch ? titleMatch[1].trim() : deriveTitle(fileName)

  // Extract body content.
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
  const bodyHtml = bodyMatch ? bodyMatch[1] : html

  // Split body into top-level elements by looking for h1/h2 tags.
  // We walk through the HTML and split whenever we hit an h1/h2.
  const chapters: ParsedChapter[] = []
  let currentChapter: { number: number; title: string | null; htmlParts: string[] } | null = null
  let chapterNumber = 0

  const flush = (): void => {
    if (currentChapter) {
      chapters.push({
        number: currentChapter.number,
        title: currentChapter.title ?? `Chapter ${chapterNumber}`,
        html: currentChapter.htmlParts.join('\n'),
        textContent: stripTags(currentChapter.htmlParts.join('\n'))
      })
      currentChapter = null
    }
  }

  // Split the body HTML into chunks at h1/h2 boundaries.
  const chunks = splitAtHeadings(bodyHtml)

  for (const chunk of chunks) {
    const headingMatch = chunk.match(HEADING_RE)
    if (headingMatch) {
      flush()
      chapterNumber += 1
      currentChapter = {
        number: chapterNumber,
        title: stripTags(headingMatch[2]),
        htmlParts: [chunk]
      }
    } else if (currentChapter) {
      currentChapter.htmlParts.push(chunk)
    } else {
      chapterNumber += 1
      currentChapter = {
        number: chapterNumber,
        title: null,
        htmlParts: [chunk]
      }
    }
  }
  flush()

  // If no headings at all, treat the whole body as one chapter.
  if (chapters.length === 0) {
    chapters.push({
      number: 1,
      title: 'Chapter 1',
      html: bodyHtml,
      textContent: stripTags(bodyHtml)
    })
  }

  return {
    title,
    author: null,
    description: null,
    language: null,
    cover: null,
    chapters
  }
}

/** Split HTML into chunks at h1/h2 boundaries, keeping the heading with its chunk. */
function splitAtHeadings(html: string): string[] {
  const chunks: string[] = []
  let current = ''
  let i = 0

  while (i < html.length) {
    // Look for the next <h1 or <h2 tag.
    const nextHeading = html.indexOf('<h1', i)
    const nextHeading2 = html.indexOf('<h2', i)
    let next = -1
    let tagLen = 0

    if (nextHeading !== -1 && (nextHeading2 === -1 || nextHeading < nextHeading2)) {
      next = nextHeading
      tagLen = 3
    } else if (nextHeading2 !== -1) {
      next = nextHeading2
      tagLen = 3
    }

    if (next === -1) {
      current += html.slice(i)
      break
    }

    // Add everything up to the heading to current chunk.
    current += html.slice(i, next)

    // Find the end of this heading tag (skip attributes).
    const gtIndex = html.indexOf('>', next)
    const headingEnd = gtIndex !== -1 ? gtIndex + 1 : next + tagLen

    // Find the closing tag.
    const tagName = html.slice(next + 1, next + 3) // h1 or h2
    const closeTag = `</${tagName}>`
    const closeIndex = html.indexOf(closeTag, headingEnd)
    const headingCompleteEnd = closeIndex !== -1 ? closeIndex + closeTag.length : headingEnd

    // If we have accumulated content, save it as a chunk.
    if (current.trim().length > 0) {
      chunks.push(current)
      current = ''
    }

    // Add the complete heading element as its own chunk.
    chunks.push(html.slice(next, headingCompleteEnd))
    i = headingCompleteEnd
  }

  if (current.trim().length > 0) {
    chunks.push(current)
  }

  return chunks
}

/** Derive a title from a file name. */
function deriveTitle(fileName: string): string {
  const name = fileName.replace(/\.[^/.]+$/, '')
  return name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Read and parse an HTML file from disk. */
export async function parseHtmlFile(filePath: string): Promise<ParsedHtmlDoc> {
  const bytes = await readFile(filePath)
  const text = bytes.toString('utf8')
  const fileName = filePath.split(/[\\/]/).pop() ?? 'Untitled'
  return parseHtml(text, fileName)
}

/** Read and parse a DOCX file from disk via mammoth. */
export async function parseDocxFile(filePath: string): Promise<ParsedHtmlDoc> {
  const result = await mammoth.convertToHtml({ path: filePath })
  const html = result.value
  const fileName = filePath.split(/[\\/]/).pop() ?? 'Untitled'
  return parseHtml(html, fileName)
}

/** Write parsed chapters to disk under the novel's import folder. */
export async function writeHtmlChapters(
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
