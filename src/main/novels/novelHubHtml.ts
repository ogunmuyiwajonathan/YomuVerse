/**
 * NovelHub chapter text -> safe HTML for the existing novel reader.
 *
 * The source is plain text from a CDN. Everything is escaped, so no script, style, remote image
 * or data URL can enter the reader. Paragraphs are split on blank lines; single newlines become
 * `<br />`. The numberless reader progress and path guard stay in the existing IPC handler.
 */

const ESCAPES: ReadonlyArray<readonly [RegExp, string]> = [
  [/&/g, '&amp;'],
  [/</g, '&lt;'],
  [/>/g, '&gt;'],
  [/"/g, '&quot;'],
  [/'/g, '&#39;']
]

export function escapeNovelText(value: string): string {
  return ESCAPES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value)
}

/** Plain text to a small, self-contained HTML document. Pure and fixture-testable. */
export function chapterTextToHtml(text: string, title?: string | null): string {
  const normalized = text.replace(/\r\n?/g, '\n').trim()
  const safeTitle = title === null || title === undefined || title.trim() === ''
    ? 'Chapter'
    : escapeNovelText(title.trim())
  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((part) => part.trim())
    .filter((part) => part !== '')
    .map((part) => `<p>${escapeNovelText(part).replace(/\n/g, '<br />')}</p>`)
    .join('\n')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${safeTitle}</title></head><body>${paragraphs}</body></html>`
}
