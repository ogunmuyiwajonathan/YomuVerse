/**
 * EPUB import parser (FR-NOV-03).
 *
 * Reads an EPUB (ZIP of XHTML + OPF) and extracts title, author, description, language,
 * cover, and chapters from the spine/TOC. Falls back to spine order when the TOC is missing.
 * Sanitizes chapter HTML and rewrites images to local data URLs.
 * Uses regex-based XML/HTML parsing (no DOM) so it works in the Node.js main process.
 */

import JSZip from 'jszip'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, extname } from 'node:path'

/** A parsed chapter before it is written to disk. */
interface ParsedChapter {
  readonly number: number
  readonly title: string | null
  readonly html: string
  readonly textContent: string
}

/** A parsed EPUB before it is stored. */
interface ParsedEpub {
  readonly title: string
  readonly author: string | null
  readonly description: string | null
  readonly language: string | null
  readonly cover: string | null
  readonly chapters: ParsedChapter[]
}

/** Allowed HTML tags after sanitization. */
const ALLOWED_TAGS = new Set([
  'p', 'br', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'b', 'i', 'strong', 'em', 'u', 'sup', 'sub',
  'ul', 'ol', 'li', 'blockquote',
  'a', 'img',
  'div', 'span',
  'hr',
  'pre', 'code'
])

/** Allowed HTML attributes after sanitization. */
const ALLOWED_ATTRS = new Set(['href', 'src', 'alt', 'title', 'id', 'class', 'style'])

const TAG_RE = /<[^>]*>/g
const OPENING_TAG_RE = /<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/

// ---------------------------------------------------------------------------
// XML attribute / tag helpers (regex-based, no DOM)
// ---------------------------------------------------------------------------

/** Extract the value of an attribute from an XML tag string. */
function getAttr(tagStr: string, attrName: string): string | null {
  const match = tagStr.match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'))
  return match ? match[1] : null
}

/** Extract text content between opening and closing tags. */
function getTagContent(xml: string, tagName: string): string | null {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = xml.match(new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, 'i'))
  return match ? match[1].trim() : null
}

/** Resolve a relative path against a base directory path. */
function resolvePath(base: string, rel: string): string {
  const baseParts = base.split('/').filter(Boolean)
  baseParts.pop() // remove the file name
  const relParts = rel.split('/')
  for (const part of relParts) {
    if (part === '..') baseParts.pop()
    else if (part !== '.' && part !== '') baseParts.push(part)
  }
  return baseParts.join('/')
}

/** Strip all HTML tags, returning plain text. */
function stripTags(html: string): string {
  return html.replace(TAG_RE, ' ').replace(/\s+/g, ' ').trim()
}

/** Sanitize chapter HTML: strip scripts, remote requests, unsafe styles; rewrite images. */
function sanitizeHtml(
  html: string,
  rewriteAsset: (url: string) => string
): string {
  let result = html

  // Remove script elements entirely.
  result = result.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')

  // Remove style elements.
  result = result.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')

  // Remove event handler attributes.
  result = result.replace(/\son[A-Z]+=["'][^"']*["']/gi, '')

  // Process each tag: drop disallowed ones (unwrap content), sanitize attributes.
  return result.replace(TAG_RE, (tag) => {
    const openingMatch = tag.match(OPENING_TAG_RE)
    if (!openingMatch) return '' // closing tag or something else

    const tagName = openingMatch[1].toLowerCase()
    const isClosing = tag.startsWith('</')
    const isSelfClosing = tag.endsWith('/>')

    if (isClosing) {
      // Keep closing tags for allowed tags only.
      return ALLOWED_TAGS.has(tagName) ? tag : ''
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      // Drop the tag but keep its content (unwrap).
      return ''
    }

    // Sanitize attributes of allowed tags.
    let sanitizedTag = `<${tagName}`
    const attrMatches = tag.matchAll(/([a-zA-Z][a-zA-Z0-9]*)=["']([^"']*)["']/g)
    for (const attr of attrMatches) {
      const attrName = attr[1].toLowerCase()
      const attrValue = attr[2]
      if (!ALLOWED_ATTRS.has(attrName)) continue
      if (attrName === 'src' || attrName === 'href') {
        if (/^(https?:|javascript:|data:)/i.test(attrValue)) continue
        sanitizedTag += ` ${attrName}="${rewriteAsset(attrValue)}"`
      } else {
        sanitizedTag += ` ${attrName}="${escapeHtmlAttr(attrValue)}"`
      }
    }

    return isSelfClosing ? sanitizedTag + '/>' : sanitizedTag + '>'
  })
}

/** Escape HTML attribute values. */
function escapeHtmlAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

/** Parse the OPF package document for metadata (regex-based). */
function parseOpf(opfXml: string, basePath: string): {
  title: string
  author: string | null
  description: string | null
  language: string | null
  coverHref: string | null
  spine: readonly string[]
  manifest: ReadonlyMap<string, { href: string; mediaType: string }>
} {
  const title = getTagContent(opfXml, 'dc:title') ?? ''

  const author = getTagContent(opfXml, 'dc:creator')

  const description = getTagContent(opfXml, 'dc:description')

  const language = getTagContent(opfXml, 'dc:language')

  // Manifest: id -> {href, mediaType}
  const manifest = new Map<string, { href: string; mediaType: string }>()
  const manifestMatches = opfXml.matchAll(/<item\b[^>]*>/gi)
  for (const match of manifestMatches) {
    const tagStr = match[0]
    const id = getAttr(tagStr, 'id')
    const href = getAttr(tagStr, 'href')
    const mediaType = getAttr(tagStr, 'media-type')
    if (id && href && mediaType) {
      manifest.set(id, { href: resolvePath(basePath, href), mediaType })
    }
  }

  // Cover: look for meta[name="cover"]
  let coverHref: string | null = null
  const coverMetaMatch = opfXml.match(/<meta\b[^>]*name=["']cover["'][^>]*>/i)
  if (coverMetaMatch) {
    const coverId = getAttr(coverMetaMatch[0], 'content')
    if (coverId) coverHref = manifest.get(coverId)?.href ?? null
  }
  if (!coverHref) {
    for (const [, item] of manifest) {
      if (item.mediaType.startsWith('image/')) {
        coverHref = item.href
        break
      }
    }
  }

  // Spine: ordered list of idrefs
  const spine: string[] = []
  const spineMatches = opfXml.matchAll(/<itemref\b[^>]*>/gi)
  for (const match of spineMatches) {
    const idref = getAttr(match[0], 'idref')
    if (idref) spine.push(idref)
  }

  return { title, author, description, language, coverHref, spine, manifest }
}

/** Parse the NCX table of contents for chapter titles. */
function parseNcx(ncxXml: string): { title: string | null; navPoints: readonly { label: string; href: string }[] } {
  const docTitle = getTagContent(ncxXml, 'docTitle')

  const navPoints: { label: string; href: string }[] = []
  const navPointMatches = ncxXml.matchAll(/<navPoint\b[^>]*>[\s\S]*?<\/navPoint>/gi)
  for (const match of navPointMatches) {
    const npXml = match[0]
    const label = getTagContent(npXml, 'text') ?? 'Untitled'
    const contentMatch = npXml.match(/<content\b[^>]*src=["']([^"']*)["']/i)
    const src = contentMatch ? contentMatch[1] : null
    if (src) navPoints.push({ label, href: src })
  }

  return { title: docTitle, navPoints }
}

/** Read a file from the zip, throwing a clear error if missing. */
async function zipEntry(zip: JSZip, path: string): Promise<Buffer> {
  const entry = zip.file(path)
  if (!entry) throw new Error(`EPUB entry not found: ${path}`)
  return entry.async('nodebuffer')
}

/** Determine if a media type is XHTML/HTML. */
function isXhtml(mediaType: string): boolean {
  return mediaType === 'application/xhtml+xml' || mediaType === 'text/html'
}

/** Determine if a media type is an image. */
function isImage(mediaType: string): boolean {
  return mediaType.startsWith('image/')
}

/** Main EPUB parsing entry point. */
export async function parseEpub(filePath: string): Promise<ParsedEpub> {
  const zipBytes = await readFile(filePath)
  const zip = await JSZip.loadAsync(zipBytes)

  const containerXml = await zipEntry(zip, 'META-INF/container.xml').then((b) => b.toString('utf8'))
  const rootfile = findRootfile(containerXml)
  if (!rootfile) throw new Error('EPUB container.xml has no rootfile')

  const basePath = dirname(rootfile)
  const opfXml = await zipEntry(zip, rootfile).then((b) => b.toString('utf8'))
  const { title, author, description, language, coverHref, spine, manifest } =
    parseOpf(opfXml, basePath)

  // Read cover image if present.
  let coverDataUrl: string | null = null
  if (coverHref) {
    try {
      const coverBytes = await zipEntry(zip, coverHref)
      const ext = extname(coverHref).toLowerCase()
      const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.png' ? 'image/png' : 'image/gif'
      coverDataUrl = `data:${mime};base64,${coverBytes.toString('base64')}`
    } catch {
      // Cover missing or unreadable — continue without it.
    }
  }

  // Build chapter list from spine, enriched with TOC labels.
  const tocMap = new Map<string, string>()
  for (const [, item] of manifest) {
    if (item.mediaType === 'application/x-dtbncx+xml') {
      try {
        const ncxXml = await zipEntry(zip, item.href).then((b) => b.toString('utf8'))
        const parsed = parseNcx(ncxXml)
        for (const np of parsed.navPoints) tocMap.set(np.href, np.label)
      } catch {
        // TOC unreadable — fall back to spine order.
      }
      break
    }
  }

  // Pre-resolve all image assets to data URLs so sanitization can be synchronous.
  const imageDataUrls = new Map<string, string>()
  for (const [, item] of manifest) {
    if (isImage(item.mediaType)) {
      try {
        const bytes = await zipEntry(zip, item.href)
        imageDataUrls.set(item.href, `data:${item.mediaType};base64,${bytes.toString('base64')}`)
      } catch {
        // Skip unreadable images.
      }
    }
  }

  const chapters: ParsedChapter[] = []
  let chapterNumber = 0

  for (const idref of spine) {
    const item = manifest.get(idref)
    if (!item || !isXhtml(item.mediaType)) continue

    chapterNumber += 1
    const rawHtml = await zipEntry(zip, item.href).then((b) => b.toString('utf8'))

    // Use TOC label if available, otherwise first heading, otherwise generic.
    let title: string | null = tocMap.get(item.href) ?? null
    if (!title) {
      const headingMatch = rawHtml.match(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/i)
      title = headingMatch ? stripTags(headingMatch[1]) : null
    }
    if (!title) title = `Chapter ${chapterNumber}`

    // Extract body content.
    const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
    const bodyHtml = bodyMatch ? bodyMatch[1] : rawHtml

    // Sanitize body content.
    const rewriteAsset = (url: string): string => {
      const resolved = resolvePath(basePath, url)
      const dataUrl = imageDataUrls.get(resolved)
      if (dataUrl) return dataUrl
      return url
    }
    const innerHtml = sanitizeHtml(bodyHtml, rewriteAsset)

    const textContent = stripTags(bodyHtml)

    chapters.push({ number: chapterNumber, title, html: innerHtml, textContent })
  }

  if (chapters.length === 0) {
    throw new Error('EPUB contains no readable chapters')
  }

  return { title, author, description, language, cover: coverDataUrl, chapters }
}

/** Find the container.xml rootfile path inside the EPUB META-INF. */
function findRootfile(containerXml: string): string | null {
  const match = containerXml.match(/<rootfile\b[^>]*full-path=["']([^"']*)["']/i)
  return match ? match[1] : null
}

/** Write parsed chapters to disk under the novel's import folder. */
export async function writeEpubChapters(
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
