/**
 * NovelHub direct client (owner handoff, 2026-11-26).
 *
 * No plugin index, no mini-app SDK, no credentials and no auth-gated routes. Every response is
 * `{code, message, data}`; only `code === 0` is accepted. The network layer is injectable so the
 * parsers and error paths are testable without touching the service.
 */

import type {
  NovelHubBook,
  NovelHubCatalog,
  NovelHubChapterRef,
  NovelHubCover,
  NovelHubDetail,
  NovelHubSection
} from '@shared/novel'

export const NOVELHUB_BASE = 'https://applet-api.aoneroom.com'
export const NOVELHUB_TIMEOUT_MS = 10_000
export const NOVELHUB_MAX_JSON_BYTES = 10 * 1024 * 1024
export const NOVELHUB_MAX_TEXT_BYTES = 2 * 1024 * 1024

export type NovelHubFetch = typeof fetch

const PATHS = {
  home: '/wefeed-applet-bff/novelhub/home/op-list',
  topPicks: '/wefeed-applet-bff/novelstore/home/tab-page',
  rankings: '/wefeed-applet-bff/novelhub/operation/rank-group-list',
  genres: '/wefeed-applet-bff/novelhub/genre/content-list',
  detail: (novelId: string) =>
    `/wefeed-applet-bff/novelhub/content/detail?novelId=${encodeURIComponent(novelId)}`,
  chapters: (novelId: string) =>
    `/wefeed-applet-bff/novelhub/content/chapter-list?novelId=${encodeURIComponent(novelId)}`
} as const

type Envelope = { readonly code?: unknown; readonly message?: unknown; readonly data?: unknown }
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const numeric = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

/** The API returns a cover object, but older sections sometimes carry a bare URL. */
export function parseCover(value: unknown): NovelHubCover | string | null {
  if (typeof value === 'string') return text(value)
  const obj = record(value)
  if (obj === null) return null
  const url = text(obj['url'])
  if (url === null) return null
  const width = numeric(obj['width'])
  const height = numeric(obj['height'])
  return width !== null && height !== null ? { url, width, height } : { url }
}

export function parseBook(value: unknown): NovelHubBook | null {
  const obj = record(value)
  if (obj === null) return null
  const novelId = text(obj['novelId'])
  const title = text(obj['title'])
  if (novelId === null || title === null) return null
  const genres = Array.isArray(obj['genres'])
    ? obj['genres'].filter((g): g is string => typeof g === 'string')
    : null
  return {
    novelId,
    title,
    author: text(obj['author']),
    cover: parseCover(obj['cover']),
    summary: text(obj['summary']),
    novelStatusDesc: text(obj['novelStatusDesc']),
    totalChapters: numeric(obj['totalChapters']) ?? undefined,
    genres
  }
}

export function parseSection(value: unknown): NovelHubSection | null {
  const obj = record(value)
  if (obj === null) return null
  const content = Array.isArray(obj['contentList'])
    ? obj['contentList'].map(parseBook).filter((book): book is NovelHubBook => book !== null)
    : Array.isArray(obj['list'])
      ? obj['list'].map(parseBook).filter((book): book is NovelHubBook => book !== null)
      : []
  return {
    title: text(obj['title']) ?? undefined,
    type: text(obj['type']) ?? undefined,
    link: text(obj['link']) ?? undefined,
    contentList: content
  }
}

export function parseDetail(value: unknown): NovelHubDetail | null {
  const book = parseBook(value)
  if (book === null) return null
  const obj = value as Record<string, unknown>
  return {
    ...book,
    totalWords: numeric(obj['totalWords']) ?? undefined,
    firstChapterId: text(obj['firstChapterId']),
    navFileUrl: text(obj['navFileUrl']),
    lastUpdateTime: numeric(obj['lastUpdateTime']) ?? text(obj['lastUpdateTime'])
  }
}

export function parseChapterList(value: unknown): NovelHubChapterRef[] {
  const obj = record(value)
  const list = obj === null ? null : obj['list']
  if (!Array.isArray(list)) return []
  const chapters: NovelHubChapterRef[] = []
  for (const raw of list) {
    const row = record(raw)
    if (row === null) continue
    const seq = numeric(row['seq'])
    const chapterName = text(row['chapterName'])
    const fileUrl = text(row['fileUrl'])
    if (seq === null || chapterName === null || fileUrl === null) continue
    chapters.push({
      chapterId: text(row['chapterId']) ?? undefined,
      seq,
      chapterName,
      fileUrl,
      totalWords: numeric(row['totalWords']) ?? undefined,
      fileSize: numeric(row['fileSize']) ?? undefined,
      lastUpdateTime:
        numeric(row['lastUpdateTime']) ?? text(row['lastUpdateTime']) ?? undefined
    })
  }
  return chapters.sort((a, b) => a.seq - b.seq)
}

/** Read at most `limit` bytes so a huge or endless response cannot exhaust memory. */
async function readCapped(response: Response, limit: number): Promise<string> {
  const declared = response.headers?.get?.('content-length')
  if (declared !== null && declared !== undefined) {
    const bytes = Number(declared)
    if (Number.isFinite(bytes) && bytes > limit) throw new Error('NovelHub response is too large')
  }
  if (response.body === null || typeof response.body.getReader !== 'function') {
    const body = await response.text()
    if (body.length > limit) throw new Error('NovelHub response is too large')
    return body
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let out = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    out += decoder.decode(value, { stream: true })
    if (out.length > limit) {
      await reader.cancel().catch(() => undefined)
      throw new Error('NovelHub response is too large')
    }
  }
  return out
}

export function createNovelHubClient(impl: NovelHubFetch = fetch) {
  const cache = new Map<string, Promise<unknown>>()

  async function envelope(path: string): Promise<unknown> {
    let pending = cache.get(path)
    if (pending === undefined) {
      pending = (async () => {
        const response = await impl(`${NOVELHUB_BASE}${path}`, {
          signal: AbortSignal.timeout(NOVELHUB_TIMEOUT_MS)
        })
        if (!response.ok) throw new Error(`NovelHub HTTP ${response.status}`)
        const raw = await readCapped(response as Response, NOVELHUB_MAX_JSON_BYTES)
        const parsed: Envelope = JSON.parse(raw) as Envelope
        if (parsed?.code !== 0) {
          throw new Error(`NovelHub ${String(parsed?.code ?? '?')}: ${String(parsed?.message ?? 'unknown error')}`)
        }
        return parsed.data
      })()
      cache.set(path, pending)
      pending.catch(() => cache.delete(path))
    }
    return pending
  }

  const sections = (value: unknown): readonly NovelHubSection[] =>
    Array.isArray(value)
      ? value.map(parseSection).filter((section): section is NovelHubSection => section !== null)
      : []

  async function detail(novelId: string): Promise<NovelHubDetail> {
    if (text(novelId) === null) throw new Error('A novelId is required')
    const parsed = parseDetail(await envelope(PATHS.detail(novelId)))
    if (parsed === null) throw new Error('NovelHub returned no novel detail')
    return parsed
  }

  async function chapterList(novelId: string): Promise<readonly NovelHubChapterRef[]> {
    if (text(novelId) === null) throw new Error('A novelId is required')
    return parseChapterList(await envelope(PATHS.chapters(novelId)))
  }

  return {
    /** Home sections, with their nested `contentList` books. */
    async homeOpList(): Promise<readonly NovelHubSection[]> {
      const data = record(await envelope(PATHS.home))
      return sections(data?.['list'])
    },
    /** The Discover-style top picks row. */
    async topPicks(): Promise<readonly NovelHubBook[]> {
      const data = record(await envelope(PATHS.topPicks))
      const source = Array.isArray(data?.['list']) ? data['list'] : data?.['topPicks']
      return Array.isArray(source)
        ? source.map(parseBook).filter((book): book is NovelHubBook => book !== null)
        : []
    },
    async rankGroups(): Promise<readonly NovelHubSection[]> {
      const data = record(await envelope(PATHS.rankings))
      return sections(data?.['rankings'])
    },
    async genres(): Promise<readonly NovelHubSection[]> {
      const data = record(await envelope(PATHS.genres))
      return sections(data?.['genres'])
    },
    detail,
    chapterList,
    async catalog(): Promise<NovelHubCatalog> {
      const [home, rankings, genres, topPicks] = await Promise.all([
        this.homeOpList(),
        this.rankGroups(),
        this.genres(),
        this.topPicks()
      ])
      return {
        home: [...(topPicks.length > 0 ? [{ title: 'Top picks', contentList: topPicks }] : []), ...home],
        rankings,
        genres
      }
    },
    /** Cover art as a data URL so it paints under the existing CSP without a remote allowlist. */
    async fetchCoverDataUrl(url: string): Promise<string | null> {
      if (!/^https:\/\//.test(url)) return null
      try {
        const response = await impl(url, { signal: AbortSignal.timeout(NOVELHUB_TIMEOUT_MS) })
        if (!response.ok) return null
        const declared = response.headers?.get?.('content-length')
        if (declared !== null && declared !== undefined && Number(declared) > 4 * 1024 * 1024) {
          return null
        }
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (bytes.byteLength === 0 || bytes.byteLength > 4 * 1024 * 1024) return null
        const mime = response.headers?.get?.('content-type')?.split(';')[0] ?? 'image/jpeg'
        if (!mime.startsWith('image/')) return null
        return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
      } catch {
        return null
      }
    },
    /** One chapter's plain text from the CDN; cached chapters never hit this again. */
    async fetchChapterText(url: string): Promise<string> {
      if (!/^https:\/\//.test(url)) throw new Error('Refusing a non-HTTPS chapter URL')
      const response = await impl(url, { signal: AbortSignal.timeout(NOVELHUB_TIMEOUT_MS) })
      if (!response.ok) throw new Error(`NovelHub chapter HTTP ${response.status}`)
      const body = await readCapped(response as Response, NOVELHUB_MAX_TEXT_BYTES)
      if (body.trim() === '') throw new Error('NovelHub returned an empty chapter')
      return body
    }
  }
}

export const novelHubClient = createNovelHubClient()
