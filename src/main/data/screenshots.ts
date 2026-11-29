/**
 * Local manga screenshots (owner 2026-11-30). The bytes are a page image already converted to PNG
 * by the IPC boundary, so a webp engine page and a local-archive jpeg end up in one format. Files
 * live under <Data>/screenshots and the DB only holds metadata for the virtual Library shelf.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type Database from 'better-sqlite3'

import type { ScreenshotEntry, ScreenshotMeta, ScreenshotSaveRequest } from '@shared/screenshots'

export const SCREENSHOTS_SUBDIR = 'screenshots'

export interface ScreenshotService {
  save(request: ScreenshotSaveRequest): Promise<ScreenshotEntry>
  list(): readonly ScreenshotEntry[]
  remove(id: number): Promise<boolean>
}

export function createScreenshotService(
  db: Database.Database,
  screenshotsDir: string
): ScreenshotService {
  async function ensureDir(): Promise<void> {
    await mkdir(screenshotsDir, { recursive: true })
  }

  function rowToEntry(row: Record<string, unknown>): ScreenshotEntry {
    return {
      id: Number(row.id),
      mangaId: row.mangaId === null ? null : Number(row.mangaId),
      mangaTitle: String(row.mangaTitle),
      chapterId: row.chapterId === null ? null : Number(row.chapterId),
      chapterTitle: String(row.chapterTitle),
      pageNumber: Number(row.pageNumber),
      sourceUrl: row.sourceUrl === null ? null : String(row.sourceUrl),
      filePath: String(row.filePath),
      bytes: Number(row.bytes),
      createdAt: Number(row.createdAt)
    }
  }

  async function save(request: ScreenshotSaveRequest): Promise<ScreenshotEntry> {
    if (request.bytes.byteLength === 0) throw new Error('a screenshot cannot be empty')
    await ensureDir()
    const fileName = `${randomUUID()}.png`
    const filePath = join(screenshotsDir, fileName)
    const bytes = Buffer.from(request.bytes)
    await writeFile(filePath, bytes, { flag: 'wx' })
    const createdAt = Date.now()
    const result = db
      .prepare(
        `INSERT INTO screenshots
          (mangaId, mangaTitle, chapterId, chapterTitle, pageNumber, sourceUrl, filePath, bytes, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        request.mangaId,
        request.mangaTitle,
        request.chapterId,
        request.chapterTitle,
        request.pageNumber,
        request.sourceUrl,
        fileName,
        bytes.byteLength,
        createdAt
      )
    const meta: ScreenshotMeta = {
      mangaId: request.mangaId,
      mangaTitle: request.mangaTitle,
      chapterId: request.chapterId,
      chapterTitle: request.chapterTitle,
      pageNumber: request.pageNumber,
      sourceUrl: request.sourceUrl
    }
    return {
      id: Number(result.lastInsertRowid),
      ...meta,
      filePath,
      bytes: bytes.byteLength,
      createdAt
    }
  }

  function list(): readonly ScreenshotEntry[] {
    const rows = db
      .prepare('SELECT * FROM screenshots ORDER BY createdAt DESC, id DESC')
      .all() as Record<string, unknown>[]
    return rows.map((row) => rowToEntry({ ...row, filePath: join(screenshotsDir, String(row.filePath)) }))
  }

  async function remove(id: number): Promise<boolean> {
    const row = db.prepare('SELECT filePath FROM screenshots WHERE id = ?').get(id) as
      | { filePath: string }
      | undefined
    if (!row) return false
    await unlink(join(screenshotsDir, row.filePath)).catch(() => undefined)
    db.prepare('DELETE FROM screenshots WHERE id = ?').run(id)
    return true
  }

  return { save, list, remove }
}
