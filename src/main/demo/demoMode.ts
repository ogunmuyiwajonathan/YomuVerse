/**
 * FR-UI-09 demo mode: the data the automatic tour shows on a brand-new install.
 *
 * One switch at the IPC boundary: while demo mode is active, the discovery / extensions /
 * library / downloads handlers answer from memory instead of the engine, so the tour can walk
 * the real screens with demo content and leave the user's real data untouched. Nothing here
 * writes settings, the database, downloads or the network — state lives in this module and
 * dies with `exit()`, including on crash (the process memory is the only store).
 *
 * Covers are generated SVG gradients with the title text: neutral, in-memory, no real art.
 */

import type {
  BrowsePage,
  BrowseRequest,
  DiscoveryChapter,
  DiscoveryManga,
  DiscoverySource,
  MangaDetails
} from '@shared/discovery'
import type { DownloadQueueItem, DownloadStatus, DownloadedChapters } from '@shared/download'
import type { ExtensionSummary, ExtensionsView, RepoSummary } from '@shared/extensions'
import type { LibraryCategory, LibraryEntry } from '@shared/library'
import type { ChapterPageUrls } from '@shared/reader/chapter'

const DAY_MS = 24 * 60 * 60 * 1000

/** R1 (ad-kit): pinned demo epoch so captures are deterministic, never "today". */
const DEMO_EPOCH = Date.UTC(2026, 0, 5, 12, 0, 0)

interface DemoExtension {
  readonly pkgName: string
  readonly name: string
  readonly lang: string
  readonly sourceIds: readonly string[]
}

const EXT_ALPHA: DemoExtension = {
  pkgName: 'demo.extension.alpha',
  name: 'Demo Extension Alpha',
  lang: 'en',
  sourceIds: ['demo-source-one', 'demo-source-two']
}
const EXT_BETA: DemoExtension = {
  pkgName: 'demo.extension.beta',
  name: 'Demo Extension Beta',
  lang: 'en',
  sourceIds: ['demo-source-three']
}
const EXT_GAMMA: DemoExtension = {
  pkgName: 'demo.extension.gamma',
  name: 'Demo Extension Gamma',
  lang: 'en',
  sourceIds: ['demo-source-four', 'demo-source-five']
}
const EXT_DELTA: DemoExtension = {
  pkgName: 'demo.extension.delta',
  name: 'Demo Extension Delta',
  lang: 'en',
  sourceIds: ['demo-source-six']
}
const EXT_EPSILON: DemoExtension = {
  pkgName: 'demo.extension.epsilon',
  name: 'Demo Extension Epsilon',
  lang: 'en',
  sourceIds: ['demo-source-seven']
}
const EXT_ZETA: DemoExtension = {
  pkgName: 'demo.extension.zeta',
  name: 'Demo Extension Zeta',
  lang: 'en',
  sourceIds: ['demo-source-eight']
}
const ALL_EXTENSIONS: readonly DemoExtension[] = [
  EXT_ALPHA,
  EXT_BETA,
  EXT_GAMMA,
  EXT_DELTA,
  EXT_EPSILON,
  EXT_ZETA
]

function demoSource(id: string, name: string, displayName: string, extension: DemoExtension): DiscoverySource {
  return {
    id,
    name,
    displayName,
    lang: 'en',
    iconUrl: null,
    homeUrl: null,
    contentWarning: 'SAFE',
    supportsLatest: true,
    extension: { pkgName: extension.pkgName, name: extension.name, lang: extension.lang },
    filters: []
  }
}

const SOURCES: readonly DiscoverySource[] = [
  demoSource('demo-source-one', 'Demo Source One', 'Demo Source One', EXT_ALPHA),
  demoSource('demo-source-two', 'Demo Source Two', 'Demo Source Two', EXT_ALPHA),
  demoSource('demo-source-three', 'Demo Source Three', 'Demo Source Three', EXT_BETA),
  demoSource('demo-source-four', 'Demo Source Four', 'Demo Source Four', EXT_GAMMA),
  demoSource('demo-source-five', 'Demo Source Five', 'Demo Source Five', EXT_GAMMA),
  demoSource('demo-source-six', 'Demo Source Six', 'Demo Source Six', EXT_DELTA),
  demoSource('demo-source-seven', 'Demo Source Seven', 'Demo Source Seven', EXT_EPSILON),
  demoSource('demo-source-eight', 'Demo Source Eight', 'Demo Source Eight', EXT_ZETA)
]

interface DemoTitle {
  readonly id: number
  readonly title: string
  readonly sourceId: string
  readonly seed: number
}

const TITLE_NAMES: ReadonlyArray<readonly [string, string[]]> = [
  [
    'demo-source-one',
    ['Harbor Lights', 'Paper Garden', 'Winter Cartographer', 'Salt & Cinder', 'The Long Platform', 'Moths in the Attic']
  ],
  [
    'demo-source-two',
    ['Bramble House', 'Low Tide', 'The Night Post', 'Glass Orchard', 'Ferry to Nowhere', 'Amber Fields']
  ],
  [
    'demo-source-three',
    ['Cinder Archive', 'Moon Market', 'The Salt Meridian', 'Paper Lanterns', 'Hollow Creek', 'Star Chart']
  ],
  [
    'demo-source-four',
    ['Amber Meridian', 'Clockwork Harbor', 'The Ivory Post', 'Northlight', 'Sable and Smoke', 'The Vermilion Room']
  ],
  [
    'demo-source-five',
    ['Lowland Tales', 'The Copper Garden', 'Fable of Ashes', 'Wren Hollow', 'The Long Winter', 'Marigold']
  ],
  [
    'demo-source-six',
    ['Iron Petal', 'The Ninth Lighthouse', 'Cobalt Fields', 'Ashes of the Harbor', 'The Paper Kingdom', 'Slow Rivers']
  ]
]

const TITLES: readonly DemoTitle[] = TITLE_NAMES.flatMap(([sourceId, names], sourceIndex) =>
  names.map((title, index) => ({
    id: 900100 * (sourceIndex + 1) + (index + 1) * 100 + 1,
    title,
    sourceId,
    seed: sourceIndex * 6 + index
  }))
)

const CHAPTERS_PER_TITLE = 12

function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/**
 * Generated cover (owner, 2026-12-15 polish): gradient sky, burst star, speed
 * lines and screentone — the resources/ look without copying any real art.
 * Vector SVG, so it stays crisp at 4K screenshot scale.
 */
function coverFor(title: DemoTitle): string {
  let state = (title.seed * 997 + 13) >>> 0
  const rand = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0xffffffff
  }
  const hue = (title.seed * 47 + 200) % 360
  const hue2 = (hue + 55) % 360
  const cx = 300
  const cy = 330
  let burst = ''
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = i % 2 === 0 ? 235 : 150 + rand() * 40
    burst += `${i === 0 ? 'M' : 'L'}${(cx + Math.cos(a) * r).toFixed(1)} ${(cy + Math.sin(a) * r).toFixed(1)}`
  }
  burst += 'Z'
  let speed = ''
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2
    const r1 = 250 + rand() * 80
    const r2 = r1 + 120 + rand() * 160
    speed += `<line x1="${(cx + Math.cos(a) * r1).toFixed(0)}" y1="${(cy + Math.sin(a) * r1).toFixed(0)}" x2="${(cx + Math.cos(a) * r2).toFixed(0)}" y2="${(cy + Math.sin(a) * r2).toFixed(0)}" stroke="rgba(255,255,255,0.16)" stroke-width="3"/>`
  }
  const words = title.title.split(/\s+/)
  const lines: string[] = []
  for (const w of words) {
    const last = lines[lines.length - 1]
    if (last !== undefined && last.length + w.length < 14) lines[lines.length - 1] = `${last} ${w}`
    else lines.push(w)
  }
  const titleText = lines
    .map(
      (line, i) =>
        `<text x="303" y="${302 + i * 62}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="52" fill="rgba(0,0,0,0.35)">${escapeXml(line)}</text>` +
        `<text x="300" y="${300 + i * 62}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="52" fill="#ffffff">${escapeXml(line)}</text>`
    )
    .join('')
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue} 55% 30%)"/><stop offset="0.55" stop-color="hsl(${hue2} 60% 45%)"/><stop offset="1" stop-color="hsl(${(hue2 + 40) % 360} 55% 62%)"/>` +
    `</linearGradient>` +
    `<pattern id="tone" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="2" fill="rgba(255,255,255,0.20)"/></pattern></defs>` +
    `<rect width="600" height="840" fill="url(#g)"/>` +
    `<path d="${burst}" fill="rgba(255,255,255,0.10)"/>${speed}` +
    `<rect y="560" width="600" height="280" fill="url(#tone)"/>` +
    `<circle cx="478" cy="128" r="64" fill="rgba(255,255,255,0.18)"/>` +
    `<circle cx="478" cy="128" r="40" fill="rgba(255,255,255,0.22)"/>` +
    titleText +
    `<rect y="756" width="600" height="84" fill="rgba(0,0,0,0.28)"/>` +
    `<text x="300" y="796" text-anchor="middle" font-family="sans-serif" font-size="21" letter-spacing="6" fill="rgba(255,255,255,0.92)">DEMO EDITION</text>` +
    `</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

interface DemoDownload {
  progress: number
  state: string
}

interface DemoState {
  repos: RepoSummary[]
  installed: Set<string>
  library: Set<number>
  queue: Map<number, DemoDownload>
  downloaded: Set<number>
  started: boolean
  /** Highest chapter number marked read per title (demo progress for Updates/Library). */
  readThrough: Map<number, number>
  /** Category ids per title in the library. */
  titleCategories: Map<number, readonly number[]>
}

/** Demo shelves (FR-LIB-14 shape); ids are stable within a demo session. */
const DEMO_CATEGORIES: readonly LibraryCategory[] = [
  { id: 1, name: 'Favourites' },
  { id: 2, name: 'Currently reading' },
  { id: 3, name: 'Completed' },
  { id: 4, name: 'Weekend reads' }
]

function freshState(): DemoState {
  // Preloaded (owner, 2026-12-22): every demo screen already has its content the moment the
  // tour enters demo mode, so fast-forwarding past a step's script can never leave a later
  // step staring at an empty screen. Two deliberate gaps keep the tour's own clicks meaningful:
  // one extension stays uninstalled (the Extensions step presses its real Install button) and
  // Harbor Lights (900201) stays off the shelf (the title step's "Add to library" adds it).
  return {
    repos: [
      {
        indexUrl: 'demo://repository',
        name: 'Demo repository',
        extensionCount: ALL_EXTENSIONS.length
      }
    ],
    installed: new Set([EXT_ALPHA.pkgName]),
    library: new Set([900301, 900401, 1800301, 2700401, 3600501, 4500601, 5400701]),
    queue: new Map(),
    downloaded: new Set(),
    started: true,
    readThrough: new Map<number, number>([
      [900201, 5],
      [900301, 12],
      [900401, 2],
      [1800301, 8],
      [2700401, 4],
      [3600501, 7],
      [4500601, 1],
      [5400701, 10]
    ]),
    titleCategories: new Map<number, readonly number[]>([
      [900201, [1]],
      [900301, [1, 3]],
      [900401, [2]],
      [1800301, [3]],
      [2700401, [2, 4]],
      [3600501, [1]],
      [4500601, [4]],
      [5400701, [2]]
    ])
  }
}

let active = false
let state: DemoState = freshState()
let ticker: ReturnType<typeof setInterval> | null = null

function titleById(mangaId: number): DemoTitle | undefined {
  return TITLES.find((t) => t.id === mangaId)
}

function sourceById(sourceId: string): DiscoverySource | undefined {
  return SOURCES.find((s) => s.id === sourceId)
}

function chaptersFor(mangaId: number): DiscoveryChapter[] {
  return Array.from({ length: CHAPTERS_PER_TITLE }, (_, index) => {
    const n = index + 1
    const chapterId = mangaId * 100 + n
    return {
      id: chapterId,
      name: `Chapter ${n}`,
      chapterNumber: n,
      isRead: n <= (state.readThrough.get(mangaId) ?? 0),
      isDownloaded: state.downloaded.has(chapterId),
      isBookmarked: false,
      uploadDate: DEMO_EPOCH - (CHAPTERS_PER_TITLE - n) * 3 * DAY_MS,
      scanlator: null,
      pageCount: 18,
      lastPageRead: 0
    }
  })
}

function toDiscoveryManga(title: DemoTitle): DiscoveryManga {
  const source = sourceById(title.sourceId)
  return {
    id: title.id,
    title: title.title,
    thumbnailUrl: coverFor(title),
    description: 'A demo title shown by the YomuVerse tour. It is sample content, not a real series.',
    author: 'Demo Author',
    artist: 'Demo Artist',
    status: 'ONGOING',
    genre: ['Demo'],
    inLibrary: state.library.has(title.id),
    unreadCount: CHAPTERS_PER_TITLE,
    categories: [],
    source:
      source === undefined
        ? null
        : {
            id: source.id,
            name: source.name,
            displayName: source.displayName,
            lang: source.lang,
            contentWarning: source.contentWarning,
            homeUrl: source.homeUrl
          }
  }
}

function findChapter(chapterId: number): { title: DemoTitle; chapter: DiscoveryChapter } | null {
  for (const title of TITLES) {
    const chapter = chaptersFor(title.id).find((c) => c.id === chapterId)
    if (chapter !== undefined) return { title, chapter }
  }
  return null
}

function extensionsView(): ExtensionsView {
  return {
    repos: [...state.repos],
    extensions: ALL_EXTENSIONS.map((ext): ExtensionSummary => ({
      pkgName: ext.pkgName,
      name: ext.name,
      lang: ext.lang,
      versionName: '1.0.0',
      isInstalled: state.installed.has(ext.pkgName),
      hasUpdate: false,
      isObsolete: false,
      isNsfw: false,
      iconUrl: null,
      storeIndexUrl: state.repos[0]?.indexUrl ?? null,
      storeName: 'Demo repository'
    }))
  }
}

function startTicker(): void {
  stopTicker()
  ticker = setInterval(() => {
    for (const [chapterId, entry] of state.queue) {
      if (entry.state === 'FINISHED') continue
      if (entry.state === 'QUEUED') {
        entry.state = 'DOWNLOADING'
        entry.progress = 15
      } else {
        entry.progress = Math.min(100, entry.progress + 22)
      }
      if (entry.progress >= 100) {
        entry.state = 'FINISHED'
        state.downloaded.add(chapterId)
      }
    }
  }, 350)
}

function stopTicker(): void {
  if (ticker !== null) {
    clearInterval(ticker)
    ticker = null
  }
}

/**
 * R2 (ad-kit): synthetic demo reader pages. Deterministic abstract panels,
 * no real manga art, generated in memory as SVG data URIs so the reader can
 * be captured in demo mode without touching the engine or the network.
 */
const DEMO_PAGE_COUNT = 12

function demoPageFor(chapterId: number, pageIndex: number): string {
  let state = (chapterId * 31 + pageIndex * 17 + 7) >>> 0
  const rand = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0xffffffff
  }
  const hue = Math.floor(rand() * 360)
  const grads: string[] = []
  let gradCount = 0
  const panel = (x: number, y: number, w: number, h: number): string => {
    const variant = Math.floor(rand() * 4)
    const h1 = (hue + Math.floor(rand() * 120)) % 360
    const gid = `pg${gradCount++}`
    grads.push(
      `<linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h1} 45% ${62 + Math.floor(rand() * 14)}%)"/><stop offset="1" stop-color="hsl(${(h1 + 45) % 360} 50% ${38 + Math.floor(rand() * 12)}%)"/></linearGradient>`
    )
    let inner = ''
    if (variant === 0) {
      const sx = x + 40 + rand() * Math.max(w - 80, 10)
      const sy = y + 34 + rand() * 40
      inner += `<circle cx="${sx.toFixed(0)}" cy="${sy.toFixed(0)}" r="${(26 + rand() * 14).toFixed(0)}" fill="rgba(255,255,255,0.85)"/>`
      for (let i = 0; i < 5; i++) {
        const ly = y + 18 + rand() * Math.max(h - 36, 10)
        inner += `<line x1="${x + 14}" y1="${ly.toFixed(0)}" x2="${x + w - 14}" y2="${(ly + (rand() - 0.5) * 26).toFixed(0)}" stroke="rgba(255,255,255,0.35)" stroke-width="3"/>`
      }
    } else if (variant === 1) {
      const base = y + h - 16
      inner += `<path d="M${x} ${base} Q${(x + w * 0.3).toFixed(0)} ${(y + h * 0.45).toFixed(0)} ${(x + w * 0.55).toFixed(0)} ${base - 18} T${x + w} ${base - 30} V${y + h} H${x} Z" fill="rgba(10,14,24,0.55)"/>`
      inner += `<circle cx="${(x + w * 0.72).toFixed(0)}" cy="${(y + h * 0.3).toFixed(0)}" r="20" fill="rgba(255,255,255,0.8)"/>`
    } else if (variant === 2) {
      inner += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#tone)"/>`
      inner += `<circle cx="${(x + w / 2).toFixed(0)}" cy="${(y + h / 2).toFixed(0)}" r="${(Math.min(w, h) * 0.22).toFixed(0)}" fill="rgba(255,255,255,0.5)"/>`
    } else {
      inner += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="rgba(8,10,18,0.35)"/>`
      for (let i = 0; i < 7; i++) {
        inner += `<rect x="${(x + 18 + rand() * Math.max(w - 36, 10)).toFixed(0)}" y="${(y + 16 + rand() * Math.max(h - 32, 10)).toFixed(0)}" width="7" height="7" fill="rgba(255,214,120,0.9)"/>`
      }
    }
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${gid})" stroke="#1c2333" stroke-width="5"/>${inner}`
  }
  const bubble = (x: number, y: number, w: number): string => {
    const lines = 2 + Math.floor(rand() * 2)
    let text = ''
    for (let i = 0; i < lines; i++) {
      text += `<rect x="${(x - w / 2 + 18).toFixed(0)}" y="${y - 16 + i * 15}" width="${(w - 36 - rand() * 30).toFixed(0)}" height="7" rx="3" fill="#9aa3b5"/>`
    }
    return (
      `<polygon points="${x - 18},${y + 22} ${x + 6},${y + 22} ${x - 26},${y + 52}" fill="#ffffff" stroke="#1c2333" stroke-width="3"/>` +
      `<ellipse cx="${x}" cy="${y}" rx="${w / 2}" ry="${26 + lines * 7}" fill="#ffffff" stroke="#1c2333" stroke-width="3"/>${text}`
    )
  }
  let panels = ''
  let y = 36
  while (y < 1000) {
    const h = 170 + Math.floor(rand() * 150)
    panels += panel(36, y, 728, h)
    if (rand() > 0.5) {
      panels += bubble(220 + rand() * 360, y + 44, 200 + rand() * 120)
    }
    y += h + 20
  }
  const found = findChapter(chapterId)
  const label = found === null ? 'Demo chapter' : `${found.title.title} - Chapter ${found.chapter.chapterNumber}`
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1140" viewBox="0 0 800 1140">` +
    `<defs>${grads.join('')}` +
    `<pattern id="tone" width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.8" fill="rgba(20,26,40,0.28)"/></pattern></defs>` +
    `<rect width="800" height="1140" fill="#fdfcf8"/>${panels}` +
    `<ellipse cx="400" cy="1066" rx="230" ry="34" fill="#ffffff" stroke="#1c2333" stroke-width="3"/>` +
    `<text x="400" y="1074" text-anchor="middle" font-family="sans-serif" font-size="21" fill="#1c2333">Demo page ${pageIndex + 1}</text>` +
    `<text x="400" y="1122" text-anchor="middle" font-family="sans-serif" font-size="19" fill="#6b7280">${escapeXml(label)}</text>` +
    `</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export const demoMode = {
  isActive(): boolean {
    return active
  },

  enter(): void {
    state = freshState()
    active = true
    startTicker()
  },

  exit(): void {
    active = false
    stopTicker()
    state = freshState()
  },

  snapshot(): string {
    return JSON.stringify({
      repos: state.repos,
      installed: [...state.installed],
      libraryIds: [...state.library],
      downloads: [...state.queue.entries()].map(([chapterId, entry]) => ({
        chapterId,
        progress: entry.progress,
        state: entry.state
      })),
      downloadedIds: [...state.downloaded],
      readThrough: [...state.readThrough.entries()],
      titleCategories: [...state.titleCategories.entries()],
      started: state.started
    })
  },

  restore(json: string): void {
    const parsed = JSON.parse(json) as {
      repos?: RepoSummary[]
      installed?: string[]
      libraryIds?: number[]
      downloads?: Array<{ chapterId: number; progress: number; state: string }>
      downloadedIds?: number[]
      readThrough?: Array<[number, number]>
      titleCategories?: Array<[number, number[]]>
      started?: boolean
    }
    state = {
      repos: parsed.repos ?? [],
      installed: new Set(parsed.installed ?? []),
      library: new Set(parsed.libraryIds ?? []),
      queue: new Map(
        (parsed.downloads ?? []).map((d) => [d.chapterId, { progress: d.progress, state: d.state }])
      ),
      downloaded: new Set(parsed.downloadedIds ?? []),
      readThrough: new Map(parsed.readThrough ?? []),
      titleCategories: new Map(parsed.titleCategories ?? []),
      started: parsed.started ?? true
    }
    if (active) startTicker()
  },

  sources(): readonly DiscoverySource[] {
    return SOURCES.filter((source) =>
      ALL_EXTENSIONS.some(
        (ext) => ext.sourceIds.includes(source.id) && state.installed.has(ext.pkgName)
      )
    )
  },

  browse(request: BrowseRequest): BrowsePage {
    let titles = TITLES.filter((t) => t.sourceId === request.sourceId)
    if (request.kind === 'SEARCH' && request.query !== undefined && request.query.trim() !== '') {
      const query = request.query.trim().toLowerCase()
      titles = titles.filter((t) => t.title.toLowerCase().includes(query))
    }
    if (request.kind === 'LATEST') {
      titles = [...titles].sort((a, b) => b.seed - a.seed)
    }
    return {
      page: request.page,
      hasNextPage: false,
      mangas: titles.map((title) => toDiscoveryManga(title))
    }
  },

  details(mangaId: number): MangaDetails | null {
    const title = titleById(mangaId)
    if (title === undefined) return null
    return { manga: toDiscoveryManga(title), chapters: chaptersFor(mangaId) }
  },

  /** R2: synthetic pages for the reader while demo mode is active. */
  chapterPages(chapterId: number): ChapterPageUrls {
    if (findChapter(chapterId) === null) return { chapterId, pages: [] }
    return {
      chapterId,
      pages: Array.from({ length: DEMO_PAGE_COUNT }, (_, index) => demoPageFor(chapterId, index))
    }
  },

  libraryList(): readonly LibraryEntry[] {
    return TITLES.filter((t) => state.library.has(t.id)).map((title) => {
      const read = state.readThrough.get(title.id) ?? 0
      return {
        id: title.id,
        title: title.title,
        thumbnailUrl: coverFor(title),
        unreadCount: CHAPTERS_PER_TITLE - read,
        sourceId: title.sourceId,
        sourceName: sourceById(title.sourceId)?.name ?? null,
        status: read >= CHAPTERS_PER_TITLE ? ('COMPLETED' as const) : ('ONGOING' as const),
        inLibraryAt: DEMO_EPOCH,
        categories: (state.titleCategories.get(title.id) ?? [])
          .map((id) => DEMO_CATEGORIES.find((c) => c.id === id))
          .filter((c): c is LibraryCategory => c !== undefined),
        latestChapterNumber: CHAPTERS_PER_TITLE
      }
    })
  },

  /** Demo shelves for the Categories screen and Library tabs. */
  categories(): readonly LibraryCategory[] {
    return DEMO_CATEGORIES
  },

  librarySet(mangaId: number, inLibrary: boolean): { mangaId: number; inLibrary: boolean } {
    if (inLibrary) state.library.add(mangaId)
    else state.library.delete(mangaId)
    return { mangaId, inLibrary }
  },

  extensionsView,

  addRepo(url: string): ExtensionsView {
    if (!state.repos.some((repo) => repo.indexUrl === url)) {
      state.repos = [
        ...state.repos,
        { indexUrl: url, name: 'Demo repository', extensionCount: 1 }
      ]
    }
    return extensionsView()
  },

  removeRepo(indexUrl: string): ExtensionsView {
    state.repos = state.repos.filter((repo) => repo.indexUrl !== indexUrl)
    return extensionsView()
  },

  act(pkgName: string, action: 'install' | 'update' | 'uninstall'): ExtensionsView {
    if (action === 'install') {
      state.installed.add(pkgName)
    } else if (action === 'uninstall') {
      state.installed.delete(pkgName)
      const ext = ALL_EXTENSIONS.find((e) => e.pkgName === pkgName)
      if (ext !== undefined) {
        for (const title of TITLES) {
          if (ext.sourceIds.includes(title.sourceId)) state.library.delete(title.id)
        }
      }
    }
    return extensionsView()
  },

  status(): DownloadStatus {
    const queue: DownloadQueueItem[] = [...state.queue.entries()].map(([chapterId, entry], index) => {
      const found = findChapter(chapterId)
      return {
        position: index,
        progress: entry.progress,
        state: entry.state,
        chapter: {
          id: chapterId,
          name: found?.chapter.name ?? `Chapter ${chapterId}`,
          chapterNumber: found?.chapter.chapterNumber ?? null,
          isDownloaded: state.downloaded.has(chapterId),
          manga: { id: found?.title.id ?? 0, title: found?.title.title ?? 'Demo title' }
        }
      }
    })
    return { state: state.started ? 'STARTED' : 'STOPPED', queue }
  },

  enqueue(chapterId: number): void {
    if (findChapter(chapterId) === null) return
    if (!state.queue.has(chapterId)) {
      state.queue.set(chapterId, { progress: 0, state: 'QUEUED' })
    }
  },

  dequeue(chapterId: number): void {
    state.queue.delete(chapterId)
  },

  deleteFile(chapterId: number): void {
    state.queue.delete(chapterId)
    state.downloaded.delete(chapterId)
  },

  downloaded(): DownloadedChapters {
    const chapters = [...state.downloaded]
      .map((chapterId) => findChapter(chapterId))
      .filter((found): found is NonNullable<typeof found> => found !== null)
      .map((found) => ({
        id: found.chapter.id,
        name: found.chapter.name,
        chapterNumber: found.chapter.chapterNumber,
        isDownloaded: true,
        manga: { id: found.title.id, title: found.title.title }
      }))
    return { totalCount: chapters.length, chapters }
  },

  clear(): void {
    state.queue.clear()
  },

  setStarted(started: boolean): void {
    state.started = started
  },

  reorder(chapterId: number, to: number): void {
    const entries = [...state.queue.entries()]
    const from = entries.findIndex(([id]) => id === chapterId)
    if (from < 0) return
    const [moved] = entries.splice(from, 1) as [[number, DemoDownload]]
    entries.splice(Math.max(0, Math.min(to, entries.length)), 0, moved)
    state.queue = new Map(entries)
  }
}
