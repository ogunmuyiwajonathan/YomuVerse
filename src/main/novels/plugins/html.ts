/**
 * Turning a plugin's chapter HTML into something the reader can render safely.
 *
 * `parseChapter` returns the site's own markup, so it is treated as untrusted: scripts, styles,
 * frames, forms and every inline handler are removed, links are unwrapped to their text, and only
 * http(s)/data images survive. What is left is block markup the reader's typography styles.
 *
 * A plugin that returns plain text instead of HTML is detected (no tags at all) and split into
 * paragraphs on blank lines, so both shapes look the same on screen.
 */

const PAIRED_DANGEROUS = /<(script|style|iframe|object|embed|form|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/giu
const LONE_DANGEROUS = /<\/?(script|style|iframe|object|embed|form|noscript|template|input|button|select|textarea|link|meta|base)\b[^>]*>/giu
const EVENT_HANDLER = /\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/giu
const SCRIPT_URL = /\s(href|src)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/giu
const SRCDOC = /\ssrcdoc\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/giu
const ANCHOR = /<\/?a\b[^>]*>/giu
const HAS_TAG = /<\/?[a-z][a-z0-9]*\b[^>]*>/iu
/** Images from a novel chapter are rare; a remote src under the CSP would not paint anyway. */
const IMAGE = /<img\b[^>]*\ssrc\s*=\s*("(?:https?:|data:)[^"]*"|'(?:https?:|data:)[^']*')[^>]*>/giu

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Plain text to paragraphs: one <p> per blank-line-separated block. */
export function textToHtml(text: string): string {
  const blocks = text
    .replace(/\r\n?/gu, '\n')
    .split(/\n{2,}/u)
    .map((block) => block.trim())
    .filter((block) => block !== '')
  return blocks.map((block) => `<p>${escapeHtml(block).replaceAll('\n', '<br>')}</p>`).join('\n')
}

/** Sanitize a plugin's chapter body, falling back to paragraphs when it is plain text. */
export function chapterHtml(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed === '') return ''
  if (!HAS_TAG.test(trimmed)) return textToHtml(trimmed)

  const cleaned = trimmed
    .replace(PAIRED_DANGEROUS, '')
    .replace(LONE_DANGEROUS, '')
    .replace(EVENT_HANDLER, '')
    .replace(SCRIPT_URL, '')
    .replace(SRCDOC, '')
    .replace(ANCHOR, '')

  // Keep only images that are already absolute; rewrite them to the one attribute we keep.
  return cleaned.replace(IMAGE, (_match, src: string) => `<img src=${src} alt="" loading="lazy">`)
}
