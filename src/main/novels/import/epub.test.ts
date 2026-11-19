/**
 * EPUB import parser (FR-NOV-03): cover handling, sanitization, spine order,
 * and missing-cover edge cases.
 *
 * EPUBs are synthetic ZIPs built in-memory at test time via JSZip; no real
 * books or covers in the repo.
 */
import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { parseEpub } from './epub'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'yv-epub-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
})

/** Build a minimal EPUB zip from pieces and return its path. */
async function buildEpub(name: string, pieces: {
  opfXml?: string
  ncxXml?: string
  chapters: Array<{ href: string; html: string; mediaType?: string }>
  images?: Array<{ href: string; bytes: Buffer; mediaType?: string }>
}): Promise<string> {
  const zip = new JSZip()

  zip.file('META-INF/container.xml', epubContainer)

  const manifest = [
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
    '<item id="cover-img" href="cover.png" media-type="image/png"/>',
    ...pieces.chapters.map(
      (c, i) =>
        '<item id="ch' +
        (i + 1) +
        '" href="' +
        c.href +
        '" media-type="' +
        (c.mediaType ?? 'application/xhtml+xml') +
        '"/>'
    ),
    ...(pieces.images ?? []).map(
      (img, i) =>
        '<item id="img' +
        (i + 1) +
        '" href="' +
        img.href +
        '" media-type="' +
        (img.mediaType ?? 'image/png') +
        '"/>'
    )
  ].join('\n    ')
  const spine = pieces.chapters.map((_, i) => `<itemref idref="ch${i + 1}"/>`).join('\n    ')
  const defaultOpf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Synthetic Novel</dc:title>
    <dc:creator>Test Author</dc:creator>
    <dc:language>en</dc:language>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    ${manifest}
  </manifest>
  <spine toc="ncx">
    ${spine}
  </spine>
</package>`
  zip.file('OPS/content.opf', pieces.opfXml ?? defaultOpf)

  for (const chapter of pieces.chapters) zip.file(chapter.href, chapter.html)
  for (const image of pieces.images ?? []) zip.file(image.href, image.bytes)

  const filePath = join(dir, name)
  await writeFile(filePath, await zip.generateAsync({ type: 'nodebuffer' }))
  return filePath
}

const epubContainer = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`

const epubNcx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/">
  <docTitle><text>Synthetic Novel</text></docTitle>
  <navMap>
    <navPoint id="np1"><navLabel><text>Chapter One</text></navLabel><content src="chapter1.xhtml"/></navPoint>
    <navPoint id="np2"><navLabel><text>Chapter Two</text></navLabel><content src="chapter2.xhtml"/></navPoint>
  </navMap>
</ncx>`

describe('parseEpub', () => {
  it('parses metadata, chapters in spine order, and the cover', async () => {
    const file = await buildEpub('novel.epub', {
      ncxXml: epubNcx,
      chapters: [
        { href: 'chapter1.xhtml', html: '<html><body><h1>Chapter One</h1><p>Body one</p></body></html>' },
        { href: 'chapter2.xhtml', html: '<html><body><h1>Chapter Two</h1><p>Body two</p></body></html>' }
      ],
      images: [{ href: 'cover.png', bytes: Buffer.from([137, 80, 78, 71]), mediaType: 'image/png' }]
    })
    const parsed = await parseEpub(file)
    expect(parsed.title).toContain('Synthetic Novel')
    expect(parsed.author).toBe('Test Author')
    expect(parsed.chapters.map((c) => c.title)).toEqual(['Chapter One', 'Chapter Two'])
    expect(parsed.chapters[0].textContent).toContain('Body one')
    expect(parsed.cover).not.toBeNull()
    expect(parsed.chapters[0].html).not.toContain('<script')
  })

  it('falls back to spine order when NCX is missing', async () => {
    const file = await buildEpub('novel.epub', {
      chapters: [
        { href: 'chapter1.xhtml', html: '<html><body><p>First</p></body></html>' },
        { href: 'chapter2.xhtml', html: '<html><body><p>Second</p></body></html>' }
      ]
    })
    const parsed = await parseEpub(file)
    expect(parsed.chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2'])
  })

  it('strips script elements from chapter HTML', async () => {
    const file = await buildEpub('novel.epub', {
      chapters: [
        {
          href: 'chapter1.xhtml',
          html: '<html><body><p>Safe</p><script>alert("x")</script></body></html>'
        }
      ]
    })
    const parsed = await parseEpub(file)
    expect(parsed.chapters[0].html).not.toContain('alert')
    expect(parsed.chapters[0].html).not.toContain('<script')
    expect(parsed.chapters[0].html).toContain('Safe')
  })

  it('throws when there are no readable chapters', async () => {
    const zip = new JSZip()
    zip.file('META-INF/container.xml', epubContainer)
    zip.file('OPS/content.opf', `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Empty</dc:title>
  </metadata>
  <manifest/>
  <spine/>
</package>`)
    const file = join(dir, 'empty.epub')
    await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }))
    await expect(parseEpub(file)).rejects.toThrow(/no readable chapters/i)
  })

  it('continues without a cover when the referenced cover file is missing', async () => {
    const opfWithoutCoverItem = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Synthetic Novel</dc:title>
    <dc:creator>Test Author</dc:creator>
    <dc:language>en</dc:language>
    <meta name="cover" content="cover-img"/>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="ch1"/>
  </spine>
</package>`
    const file = await buildEpub('novel.epub', {
      opfXml: opfWithoutCoverItem,
      ncxXml: epubNcx,
      chapters: [{ href: 'chapter1.xhtml', html: '<html><body><p>Body</p></body></html>' }]
    })
    const parsed = await parseEpub(file)
    expect(parsed.cover).toBeNull()
    expect(parsed.chapters).toHaveLength(1)
  })

  it('rejects a non-EPUB file clearly', async () => {
    const file = join(dir, 'not.epub')
    await writeFile(file, Buffer.from('not a zip at all'))
    await expect(parseEpub(file)).rejects.toThrow()
  })
})
