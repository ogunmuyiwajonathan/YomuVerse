import { YomuSource, type Manga } from './plugin'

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

const SOURCE_KEY = 'yomu.source.v1'

export function loadSourceId(): string {
  try {
    return localStorage.getItem(SOURCE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveSourceId(id: string): void {
  try {
    localStorage.setItem(SOURCE_KEY, id)
  } catch {
    // Storage unavailable: the chosen source still applies for this session.
  }
}

/** Library and history live in the native SQLite store (yomuverse.db), shared with widgets. */
export const loadLibrary = async (): Promise<LibraryEntry[]> => (await YomuSource.library()).data

export const loadHistory = async (): Promise<HistoryEntry[]> => (await YomuSource.history()).data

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

export const addToLibrary = async (entry: LibraryEntry): Promise<LibraryEntry[]> =>
  (
    await YomuSource.addToLibrary({
      sourceId: entry.sourceId,
      url: entry.url,
      title: entry.title,
      author: entry.author,
      thumbnailUrl: entry.thumbnailUrl,
    })
  ).data

export const removeFromLibrary = async (manga: {
  sourceId: string
  url: string
}): Promise<LibraryEntry[]> =>
  (await YomuSource.removeFromLibrary({ sourceId: manga.sourceId, url: manga.url })).data

export const addHistory = async (entry: Omit<HistoryEntry, 'at'>): Promise<void> => {
  await YomuSource.addHistory({
    sourceId: entry.sourceId,
    mangaUrl: entry.mangaUrl,
    mangaTitle: entry.mangaTitle,
    chapterUrl: entry.chapterUrl,
    chapterName: entry.chapterName,
    thumbnailUrl: entry.thumbnailUrl,
  })
}
