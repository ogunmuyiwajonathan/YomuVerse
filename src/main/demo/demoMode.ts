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
import type { LibraryEntry } from '@shared/library'

const DAY_MS = 24 * 60 * 60 * 1000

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
const ALL_EXTENSIONS: readonly DemoExtension[] = [EXT_ALPHA, EXT_BETA]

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
  demoSource('demo-source-three', 'Demo Source Three', 'Demo Source Three', EXT_BETA)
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

/** A neutral generated cover: two-stop gradient varied by seed, title text centred. */
function coverFor(title: DemoTitle): string {
  const hue = (title.seed * 47 + 200) % 360
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue} 45% 32%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 50% 55%)"/>` +
    `</linearGradient></defs><rect width="300" height="420" fill="url(#g)"/>` +
    `<circle cx="230" cy="80" r="90" fill="rgba(255,255,255,0.12)"/>` +
    `<text x="150" y="215" text-anchor="middle" font-family="sans-serif" font-size="24" fill="rgba(255,255,255,0.92)">${escapeXml(title.title)}</text>` +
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
}

function freshState(): DemoState {
  return {
    repos: [{ indexUrl: 'demo://repository', name: 'Demo repository', extensionCount: 2 }],
    installed: new Set(),
    library: new Set(),
    queue: new Map(),
    downloaded: new Set(),
    started: true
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
  const now = Date.now()
  return Array.from({ length: CHAPTERS_PER_TITLE }, (_, index) => {
    const n = index + 1
    const chapterId = mangaId * 100 + n
    return {
      id: chapterId,
      name: `Chapter ${n}`,
      chapterNumber: n,
      isRead: false,
      isDownloaded: state.downloaded.has(chapterId),
      isBookmarked: false,
      uploadDate: now - (CHAPTERS_PER_TITLE - n) * 3 * DAY_MS,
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

  libraryList(): readonly LibraryEntry[] {
    return TITLES.filter((t) => state.library.has(t.id)).map((title) => ({
      id: title.id,
      title: title.title,
      thumbnailUrl: coverFor(title),
      unreadCount: CHAPTERS_PER_TITLE,
      sourceId: title.sourceId,
      sourceName: sourceById(title.sourceId)?.name ?? null,
      status: 'ONGOING',
      inLibraryAt: Date.now(),
      categories: [],
      latestChapterNumber: CHAPTERS_PER_TITLE
    }))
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
