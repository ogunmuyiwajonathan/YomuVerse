import { Capacitor, registerPlugin } from '@capacitor/core'

export interface SourceInfo {
  id: string
  name: string
  lang: string
  packageName: string
  supportsLatest: boolean
}

export interface InstalledExtension {
  packageName: string
  name: string
  versionName: string
}

export interface Manga {
  sourceId: string
  url: string
  title: string
  author: string
  artist: string
  description: string
  genres: string[]
  status: number
  thumbnailUrl: string
  initialized: boolean
}

export interface MangaPage {
  mangas: Manga[]
  hasNextPage: boolean
}

export interface Chapter {
  url: string
  name: string
  number: number
  dateUpload: number
  scanlator: string
}

export interface PageInfo {
  index: number
  url: string
  imageUrl: string
}

export interface RepoExtension {
  repo: string
  repoName: string
  name: string
  packageName: string
  versionName: string
  apkUrl: string
  iconUrl: string
  lang: string
  nsfw: boolean
  sourceCount: number
  sourceNames: string[]
}

export interface DownloadEntry {
  key: string
  mangaTitle: string
  chapterTitle: string
  sourceId: string
  mangaUrl: string
  chapterUrl: string
  files: string[]
  savedAt: number
}

interface Data<T> {
  data: T
}

export interface YomuSourcePlugin {
  sources(): Promise<Data<SourceInfo[]>>
  installed(): Promise<Data<InstalledExtension[]>>
  installExtension(o: { url: string }): Promise<Data<string>>
  removeExtension(o: { packageName: string }): Promise<Data<InstalledExtension[]>>
  repos(): Promise<Data<string[]>>
  addRepo(o: { url: string }): Promise<Data<string[]>>
  removeRepo(o: { url: string }): Promise<Data<string[]>>
  repoExtensions(): Promise<Data<RepoExtension[]>>
  popular(o: { sourceId: string; page: number }): Promise<Data<MangaPage>>
  latest(o: { sourceId: string; page: number }): Promise<Data<MangaPage>>
  search(o: { sourceId: string; query: string; page: number }): Promise<Data<MangaPage>>
  details(o: { sourceId: string; url: string }): Promise<Data<Manga>>
  chapters(o: { sourceId: string; url: string }): Promise<Data<Chapter[]>>
  pages(o: { sourceId: string; url: string }): Promise<Data<PageInfo[]>>
  cacheImage(o: { url: string }): Promise<Data<string>>
  downloadChapter(o: {
    key: string
    mangaTitle: string
    chapterTitle: string
    sourceId: string
    mangaUrl: string
    chapterUrl: string
    pages: string[]
  }): Promise<Data<DownloadEntry>>
  listDownloads(): Promise<Data<DownloadEntry[]>>
  deleteDownload(o: { key: string }): Promise<Data<DownloadEntry[]>>
}

export const YomuSource = registerPlugin<YomuSourcePlugin>('YomuSource')

export const fileSrc = (path: string): string => Capacitor.convertFileSrc(path)

export const isNative = (): boolean => Capacitor.isNativePlatform()

export const friendlyError = (e: unknown): string => {
  const text =
    e instanceof Error && e.message ? e.message : String(e ?? '').replace(/^Error:\s*/i, '')
  const raw = text.trim()
  const lower = raw.toLowerCase()
  if (
    lower.includes('unable to resolve host') ||
    lower.includes('no such host') ||
    lower.includes('failed to connect') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('network is unreachable') ||
    lower.includes('socket')
  ) {
    return 'Could not reach the source. Check your connection and try again.'
  }
  if (lower.includes('http 404') || lower.includes('http 410')) {
    return 'That title or chapter is no longer on the source.'
  }
  if (lower.includes('http 403') || lower.includes('http 401')) {
    return 'The source refused the request. Try again later or pick another source.'
  }
  if (lower.includes('http 5')) {
    return 'The source is having trouble right now. Try again in a few minutes.'
  }
  if (raw.includes('Exception') || /\b[a-z]+(\.[a-z]+){2,}\b/.test(raw)) {
    return 'Something went wrong while talking to the source. Try again.'
  }
  return raw || 'Something went wrong. Check the connection and try again.'
}

export function hashKey(text: string): string {
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  }
  return (hash >>> 0).toString(36)
}
