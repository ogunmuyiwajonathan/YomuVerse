/**
 * Release notes as blocks and inline tokens (FR-ABOUT-05h).
 *
 * The GitHub release body is markdown, but it is untrusted text and the panel renders it as React
 * text nodes — never `innerHTML` — so this parser is deliberately small: headings, paragraphs,
 * bullets, fenced code, and just enough inline syntax for bold, code and links. A link is only
 * emitted for http(s) and in-app relative targets; anything else stays visible as plain text
 * instead of becoming a clickable `javascript:` URL.
 */

export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string }

export type NoteBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullet'; items: string[] }
  | { type: 'code'; text: string }

/** A release body can be a changelog; the panel has a capped scroll area, so cap the parse too. */
export const MAX_BLOCKS = 40

/** One paragraph should not fill the whole panel on its own. */
export const MAX_PARAGRAPH_CHARS = 1200

/** A changelog bullet list can be hundreds of lines; the panel only ever shows a screenful. */
export const MAX_BULLET_ITEMS = 50

const HEADING = /^(#{1,3})\s+(.+)$/
const BULLET = /^\s*[-*]\s+(.+)$/
const FENCE = /^\s*```/
// A href may carry one balanced pair of parentheses, so `.../Foo_(bar)` stays a whole URL
// instead of being cut at the first `)`. Nested pairs fall back to plain text.
const INLINE = /\*\*[^*]+\*\*|`[^`]+`|\[[^\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g
const LINK = /^\[([^\]]*)\]\(([^()]*(?:\([^()]*\)[^()]*)*)\)$/
const SAFE_HREF = /^https?:\/\//i

export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  let index = 0
  INLINE.lastIndex = index
  let match = INLINE.exec(text)
  while (match !== null) {
    if (match.index > index) tokens.push({ type: 'text', text: text.slice(index, match.index) })
    const raw = match[0]
    if (raw.startsWith('**')) {
      tokens.push({ type: 'bold', text: raw.slice(2, -2) })
    } else if (raw.startsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) })
    } else {
      const parsed = LINK.exec(raw)
      if (parsed !== null && isSafeHref(parsed[2])) {
        tokens.push({ type: 'link', text: parsed[1], href: parsed[2] })
      } else {
        // Keep the original markdown visible: a reader should see what the notes said, and a
        // rejected href must not disappear or turn into a link.
        tokens.push({ type: 'text', text: raw })
      }
    }
    index = match.index + raw.length
    INLINE.lastIndex = index
    match = INLINE.exec(text)
  }
  if (index < text.length) tokens.push({ type: 'text', text: text.slice(index) })
  return tokens
}

export function parseReleaseNotes(markdown: string): NoteBlock[] {
  const blocks: NoteBlock[] = []
  const lines = markdown.split(/\r?\n/)
  let i = 0
  while (i < lines.length && blocks.length < MAX_BLOCKS) {
    const line = lines[i]
    if (line.trim() === '') {
      i += 1
      continue
    }
    if (FENCE.test(line)) {
      i += 1
      const code: string[] = []
      while (i < lines.length && !FENCE.test(lines[i])) {
        code.push(lines[i])
        i += 1
      }
      // Drop the closing fence; an unterminated fence simply ends at EOF. A pasted log can be
      // thousands of lines, so the same cap as a paragraph keeps the panel's scroll region sane.
      i += 1
      blocks.push({ type: 'code', text: truncate(code.join('\n')) })
      continue
    }
    const heading = HEADING.exec(line)
    if (heading !== null) {
      blocks.push({
        type: 'heading',
        level: heading[1].length === 1 ? 1 : heading[1].length === 2 ? 2 : 3,
        text: heading[2].trim()
      })
      i += 1
      continue
    }
    if (BULLET.test(line)) {
      const items: string[] = []
      while (i < lines.length && items.length < MAX_BULLET_ITEMS) {
        const item = BULLET.exec(lines[i])
        if (item === null) break
        items.push(truncate(item[1].trim()))
        i += 1
      }
      // A capped run must not leak its leftover bullets into the next paragraph.
      while (i < lines.length && BULLET.test(lines[i])) i += 1
      blocks.push({ type: 'bullet', items })
      continue
    }
    const paragraph: string[] = []
    while (i < lines.length) {
      const current = lines[i]
      if (
        current.trim() === '' ||
        FENCE.test(current) ||
        HEADING.test(current) ||
        BULLET.test(current)
      ) {
        break
      }
      paragraph.push(current.trim())
      i += 1
    }
    // Soft-wrapped lines stay one paragraph. Each line is trimmed (markdown indentation is not
    // meaningful here), and the newline is kept so the text is not silently reflowed.
    const text = truncate(paragraph.join('\n'))
    if (text !== '') blocks.push({ type: 'paragraph', text })
  }
  return blocks
}

function isSafeHref(href: string): boolean {
  const trimmed = href.trim()
  // A protocol-relative `//host` and a Windows-normalised `/\host` both resolve off-site, so the
  // relative branches below only accept genuinely in-app targets.
  if (trimmed.startsWith('//') || trimmed.includes('\\')) return false
  return SAFE_HREF.test(trimmed) || trimmed.startsWith('#') || trimmed.startsWith('/')
}

function truncate(text: string): string {
  if (text.length <= MAX_PARAGRAPH_CHARS) return text
  return `${text.slice(0, MAX_PARAGRAPH_CHARS - 1)}…`
}
