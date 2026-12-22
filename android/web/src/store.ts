import type { Manga } from './plugin'

export interface LibraryEntry {
  sourceId: string
  url: string
  title: string
  author: string
  thumbnailUrl: string
  addedAt: number
}

export interface HistoryEntry {
  sourceId: string
  mangaUrl: string
  mangaTitle: string
  chapterUrl: string
  chapterName: string
  thumbnailUrl: string
  at: number
}

const LIB_KEY = 'yomu.library.v1'
const HIST_KEY = 'yomu.history.v1'
const SOURCE_KEY = 'yomu.source.v1'
const MAX_HISTORY = 60

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or unavailable: keep the in-memory screen working.
  }
}

export const loadLibrary = (): LibraryEntry[] => readJson<LibraryEntry[]>(LIB_KEY, [])

export const saveLibrary = (entries: LibraryEntry[]): void => writeJson(LIB_KEY, entries)

export const loadHistory = (): HistoryEntry[] => readJson<HistoryEntry[]>(HIST_KEY, [])

export const saveHistory = (entries: HistoryEntry[]): void => writeJson(HIST_KEY, entries)

export const loadSourceId = (): string => readJson<string>(SOURCE_KEY, '')

export const saveSourceId = (id: string): void => writeJson(SOURCE_KEY, id)

export function isInLibrary(manga: { sourceId: string; url: string }): boolean {
  return loadLibrary().some((e) => e.sourceId === manga.sourceId && e.url === manga.url)
}

export function addToLibrary(entry: LibraryEntry): void {
  const current = loadLibrary()
  if (current.some((e) => e.sourceId === entry.sourceId && e.url === entry.url)) return
  saveLibrary([entry, ...current])
}

export function removeFromLibrary(manga: { sourceId: string; url: string }): void {
  saveLibrary(loadLibrary().filter((e) => !(e.sourceId === manga.sourceId && e.url === manga.url)))
}

export function libraryEntryFromManga(manga: Manga): LibraryEntry {
  return {
    sourceId: manga.sourceId,
    url: manga.url,
    title: manga.title,
    author: manga.author,
    thumbnailUrl: manga.thumbnailUrl,
    addedAt: Date.now(),
  }
}

export function addHistory(entry: Omit<HistoryEntry, 'at'>): void {
  const current = loadHistory().filter(
    (e) => !(e.sourceId === entry.sourceId && e.chapterUrl === entry.chapterUrl),
  )
  saveHistory([{ ...entry, at: Date.now() }, ...current].slice(0, MAX_HISTORY))
}
