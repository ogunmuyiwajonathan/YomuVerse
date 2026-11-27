/**
 * NovelHub import + lazy chapter materialization (owner handoff, no plugin index, no SDK).
 *
 * Import creates the novel row and all chapter rows in one pass, but never downloads chapter
 * text. The first open materializes one chapter as sanitized HTML under the novels data folder;
 * later reads are offline. Nothing here touches the auth-gated NovelHub routes.
 */

import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'

import type { NovelStatus, NovelHubDetail, NovelHubImportResult } from '@shared/novel'
import { novelFailure, novelSuccess, type NovelResult } from '@shared/novel'

import { chapterTextToHtml } from './novelHubHtml'
import type { createNovelHubClient } from './novelHubClient'

type HubClient = Pick<
  ReturnType<typeof createNovelHubClient>,
  'detail' | 'chapterList' | 'fetchChapterText' | 'fetchCoverDataUrl'
>

type HubService = {
  findBySourceHash: (hash: string) => { id: number; title: string } | undefined
  createNovel: (request: {
    source: string
    title: string
    author: string | null
    thumbnail: string | null
    status: NovelStatus
    categoryIds: string
    sourceHash: string
    addedAt: number
    updatedAt: number
  }) => NovelResult<{ id: number; title: string }>
  replaceChapters: (
    novelId: number,
    chapters: ReadonlyArray<{
      number: number
      title: string | null
      path: string
      wordCount: number | null
      updatedAt: number
    }>
  ) => NovelResult<void>
}

type HubDb = Pick<import('better-sqlite3').Database, 'prepare'>

/** What lazy chapter materialization needs — no database, no service. */
export interface NovelHubChapterDeps {
  readonly novelsDir: string
  readonly client: HubClient
}

export interface NovelHubImportDeps extends NovelHubChapterDeps {
  readonly service: HubService
  readonly db: HubDb
}

export const NOVELHUB_SOURCE = 'novelhub'

/** Map the API's free-text status onto the existing NovelStatus union. */
export function novelStatusFromDesc(value: string | null | undefined): NovelStatus {
  const status = (value ?? '').toLowerCase()
  if (/complet|finish|end/.test(status)) return 'COMPLETED'
  if (/ongoing|serial|updating/.test(status)) return 'ONGOING'
  if (/hiatus|pause/.test(status)) return 'ON_HIATUS'
  if (/cancel/.test(status)) return 'CANCELLED'
  if (/licen/.test(status)) return 'LICENSED'
  return 'UNKNOWN'
}

export function coverUrl(detail: NovelHubDetail): string | null {
  const cover = detail.cover
  if (typeof cover === 'string') return cover
  return cover?.url ?? null
}

export function novelHubHash(novelId: string, detail: NovelHubDetail): string {
  const stamp = detail.lastUpdateTime ?? detail.firstChapterId ?? detail.novelId ?? ''
  return createHash('sha256').update(`${novelId}|${String(stamp)}`).digest('hex')
}

export function chaptersMapPath(novelsDir: string, novelId: string): string {
  return join(novelsDir, NOVELHUB_SOURCE, novelId, 'chapters.json')
}

export function chapterHtmlPath(novelsDir: string, novelId: string, seq: number): string {
  return join(novelsDir, NOVELHUB_SOURCE, novelId, `${seq}.html`)
}

/** The remote novelId is encoded in the chapter folder; recover it for lazy materialization. */
export function novelHubIdFromPath(filePath: string): string | null {
  return filePath.match(/[\\/]novelhub[\\/](\d+)[\\/]/)?.[1] ?? null
}

function insideNovelsDir(novelsDir: string, file: string): boolean {
  const root = resolve(novelsDir)
  const target = resolve(file)
  return target === root || target.startsWith(root + sep)
}

async function atomicWrite(file: string, contents: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, contents, 'utf8')
  await rename(temp, file)
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}

/** Keep the source list honest; Local and every other source are untouched. */
export function registerNovelHubSource(db: HubDb): void {
  db.prepare(
    `INSERT OR IGNORE INTO novel_sources (id, name, kind, enabled) VALUES (?, ?, ?, ?)`
  ).run(NOVELHUB_SOURCE, 'NovelHub', 'local', 1)
}

export async function importNovelByNovelId(
  deps: NovelHubImportDeps,
  novelId: string
): Promise<NovelResult<NovelHubImportResult>> {
  const id = novelId.trim()
  if (!/^\d{6,}$/.test(id)) return novelFailure('failed', 'Enter a numeric NovelHub novelId')

  try {
    const [detail, chapters] = await Promise.all([deps.client.detail(id), deps.client.chapterList(id)])
    if (chapters.length === 0) return novelFailure('failed', 'NovelHub returned no chapters')

    const hash = novelHubHash(id, detail)
    const existing = deps.service.findBySourceHash(hash)
    if (existing !== undefined) {
      registerNovelHubSource(deps.db)
      return novelSuccess({
        novelId: existing.id,
        title: existing.title,
        chapters: chapters.length,
        duplicate: true
      })
    }

    const cover = coverUrl(detail)
    const thumbnail = cover === null ? null : await deps.client.fetchCoverDataUrl(cover)
    const now = Date.now()
    const created = deps.service.createNovel({
      source: NOVELHUB_SOURCE,
      title: detail.title,
      author: detail.author ?? null,
      thumbnail,
      status: novelStatusFromDesc(detail.novelStatusDesc),
      categoryIds: '',
      sourceHash: hash,
      addedAt: now,
      updatedAt: now
    })
    if (!created.ok) return created

    const map: Record<number, string> = {}
    const rows = chapters.map((chapter) => {
      const htmlPath = chapterHtmlPath(deps.novelsDir, id, chapter.seq)
      map[chapter.seq] = chapter.fileUrl
      const stamp = Number(chapter.lastUpdateTime)
      return {
        number: chapter.seq,
        title: chapter.chapterName,
        path: htmlPath,
        wordCount: chapter.totalWords ?? null,
        updatedAt: Number.isFinite(stamp) && stamp > 0
          ? stamp < 1e11 ? stamp * 1000 : stamp
          : now
      }
    })

    const replaced = deps.service.replaceChapters(created.data.id, rows)
    if (!replaced.ok) return replaced
    registerNovelHubSource(deps.db)
    await atomicWrite(chaptersMapPath(deps.novelsDir, id), JSON.stringify(map))
    return novelSuccess({
      novelId: created.data.id,
      title: detail.title,
      chapters: rows.length,
      duplicate: false
    })
  } catch (error) {
    return novelFailure('failed', error instanceof Error ? error.message : String(error))
  }
}

/**
 * Fetch and cache one chapter on first open. Returns the stored HTML or null when there is no
 * mapping/file; callers keep serving the chapter row's path once it exists.
 */
export async function materializeChapter(
  deps: NovelHubChapterDeps,
  novelId: string,
  chapterPath: string
): Promise<string | null> {
  if (!insideNovelsDir(deps.novelsDir, chapterPath) || isAbsolute(novelId)) return null
  if (await fileExists(chapterPath)) return await readFile(chapterPath, 'utf8')

  const safeId = novelId.replace(/[^\d]/g, '')
  if (safeId === '') return null
  const mapFile = chaptersMapPath(deps.novelsDir, safeId)
  if (!(await fileExists(mapFile))) return null
  const map = JSON.parse(await readFile(mapFile, 'utf8')) as Record<string, string>
  const seq = chapterPath.match(/(?:^|[\\/])(\d+)\.html$/)?.[1]
  const url = seq === undefined ? undefined : map[seq]
  if (url === undefined) return null

  const text = await deps.client.fetchChapterText(url)
  const html = chapterTextToHtml(text)
  await atomicWrite(chapterPath, html)
  return html
}
