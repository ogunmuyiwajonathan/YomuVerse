/**
 * Fixture pages for the Stage 3 reader.
 *
 * Stage 2 has not landed yet, so the reader needs pages that behave like real ones: several
 * distinct JPEG encodings, each page its OWN byte-unique blob URL (a trailer appended after the
 * JPEG EOI marker, which decoders ignore). That matters because identical URLs would share one
 * decoded bitmap in the browser cache, and the whole point of the FR-RDR-23 window is per-page
 * decode/release. The same technique is what made the scroll spike's numbers real.
 *
 * Everything here is labelled a fixture on screen, and swapped for engine data in Stage 2.
 */

const SOURCE_WIDTH = 1000
const SOURCE_HEIGHT = 1500

/** Small deterministic PRNG so every run produces the same pages. */
function mulberry32(seed: number): () => number {
  let t = seed
  return () => {
    t = (t + 0x6d2b79f5) | 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/** One base encoding: a light manga page with panel borders, line work and a little grain. */
function renderBase(variant: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = SOURCE_WIDTH
  canvas.height = SOURCE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  const rand = mulberry32(4100 + variant)

  // Paper.
  ctx.fillStyle = '#ece9e2'
  ctx.fillRect(0, 0, SOURCE_WIDTH, SOURCE_HEIGHT)

  const panels = 4
  const panelHeight = SOURCE_HEIGHT / panels
  for (let p = 0; p < panels; p++) {
    const left = 34
    const top = p * panelHeight + 26
    const width = SOURCE_WIDTH - 68
    const height = panelHeight - 52

    // Panel fill: alternating white / warm grey, like toned manga panels.
    ctx.fillStyle = p % 2 === 1 ? '#f8f6f0' : '#ded9cf'
    ctx.fillRect(left, top, width, height)
    ctx.strokeStyle = '#15161a'
    ctx.lineWidth = 5
    ctx.strokeRect(left, top, width, height)

    // Line work: a horizon and a few diagonals, clipped to the panel.
    ctx.save()
    ctx.beginPath()
    ctx.rect(left + 3, top + 3, width - 6, height - 6)
    ctx.clip()
    ctx.strokeStyle = 'rgba(24,26,32,0.7)'
    ctx.lineWidth = 2
    for (let l = 0; l < 12; l++) {
      const x = left + rand() * width
      const y = top + rand() * height
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (rand() - 0.5) * 260, y + (rand() - 0.5) * 180)
      ctx.stroke()
    }
    // A character-ish silhouette so pages read as content, not graph paper.
    ctx.fillStyle = 'rgba(28,30,38,0.85)'
    ctx.beginPath()
    ctx.arc(left + width * (0.25 + rand() * 0.5), top + height * 0.55, height * 0.16, 0, Math.PI * 2)
    ctx.fill()
    // Speech bubble.
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#15161a'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.ellipse(
      left + width * (0.3 + rand() * 0.4),
      top + height * (0.2 + rand() * 0.2),
      86 + rand() * 40,
      46 + rand() * 22,
      0,
      0,
      Math.PI * 2
    )
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }

  // Page number, bottom centre (the DOM also shows one, but a real scan has it baked in).
  ctx.fillStyle = '#3a3d46'
  ctx.font = '28px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(String(variant + 1), SOURCE_WIDTH / 2, SOURCE_HEIGHT - 18)

  // Subtle grain: enough entropy for a realistic JPEG, not a wall of static.
  const bandHeight = 120
  const noise = document.createElement('canvas')
  noise.width = SOURCE_WIDTH
  noise.height = bandHeight
  const noiseCtx = noise.getContext('2d')
  if (noiseCtx) {
    const grain = noiseCtx.createImageData(SOURCE_WIDTH, bandHeight)
    for (let i = 0; i < grain.data.length; i += 4) {
      const v = 96 + Math.floor(rand() * 64)
      grain.data[i] = v
      grain.data[i + 1] = v
      grain.data[i + 2] = v
      grain.data[i + 3] = 255
    }
    noiseCtx.putImageData(grain, 0, 0)
    ctx.globalAlpha = 0.06
    for (let y = 0; y < SOURCE_HEIGHT; y += bandHeight) ctx.drawImage(noise, 0, y)
    ctx.globalAlpha = 1
  }

  const url = canvas.toDataURL('image/jpeg', 0.82)
  canvas.width = 0
  noise.width = 0
  return url
}

/** Three distinct encodings, generated once per launch. */
let baseCache: string[] | null = null
function baseBytes(): Uint8Array[] {
  if (!baseCache) baseCache = Array.from({ length: 3 }, (_, i) => renderBase(i))
  return baseCache.map((dataUrl) => {
    const comma = dataUrl.indexOf(',')
    const bin = atob(dataUrl.slice(comma + 1))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  })
}

export interface FixturePage {
  /** Blob URL, unique per page on purpose. */
  readonly url: string
  readonly width: number
  readonly height: number
}

export interface FixtureChapter {
  readonly mangaTitle: string
  readonly chapterLabel: string
  readonly pages: readonly FixturePage[]
  /** Release every blob URL. Call on unmount. */
  readonly revoke: () => void
}

/** Build a chapter of fixture pages (one blob URL each, ~1500 px tall). */
export function createFixtureChapter(pageCount = 24): FixtureChapter {
  const bases = baseBytes()
  const urls: string[] = []
  const trailerPrefix = new TextEncoder()

  const pages: FixturePage[] = Array.from({ length: pageCount }, (_, i) => {
    const base = bases[i % bases.length] ?? new Uint8Array(0)
    const trailer = trailerPrefix.encode(`yomu-reader-page-${i}`)
    const unique = new Uint8Array(base.length + trailer.length)
    unique.set(base, 0)
    unique.set(trailer, base.length)
    const url = URL.createObjectURL(new Blob([unique], { type: 'image/jpeg' }))
    urls.push(url)
    return { url, width: SOURCE_WIDTH, height: SOURCE_HEIGHT }
  })

  return {
    mangaTitle: 'YomuVerse fixture',
    chapterLabel: 'Chapter 1',
    pages,
    revoke: () => {
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }
}
