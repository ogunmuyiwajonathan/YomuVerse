/**
 * Novel storage (FR-NOV-01..12, Stage A).
 *
 * Pure SQLite operations over the same `yomuverse.db` the app already opens (migration v2 adds
 * the novel tables). Nothing touches manga tables, manga queries, or the Suwayomi engine.
 *
 * All paths live under `<Data folder>/novels/` so a backup or a folder move carries novels with
 * the rest of the app's data (FR-DATA-06).
 */

import Database from 'better-sqlite3'
import { novelFailure, novelSuccess, type NovelSourceKind } from '@shared/novel'
import type {
  NovelCreateRequest,
  NovelEntry,
  NovelChapter,
  NovelHistory,
  NovelHistorySummary,
  NovelChapterProgressRequest,
  NovelResult,
  NovelSource,
  NovelCategory,
  NovelCategoryDeleteResult,
  NovelCategoryRestoreRequest,
} from '@shared/novel'

/**
 * The novels storage folder sits next to the engine inside the Data folder, so a backup or a
 * folder move carries imported books with everything else.
 */
export const NOVELS_STORAGE_SUBDIR = 'novels'

/** Novel sources known to the app. The "local" source is always present. */
export const NOVEL_SOURCE_LOCAL = 'local'

/**
 * A novel row plus whether it is followed. Following and having files are separate: a novel can
 * be removed from the library and still be readable from the Downloads tab, because its chapters
 * and their files stay.
 */
export type NovelLibraryEntry = NovelEntry & { readonly inLibrary: boolean }

const NOVEL_COLUMNS =
  'id, source, title, author, thumbnail, status, categoryIds, source_hash AS sourceHash, inLibrary, favourite, sortOrder, addedAt, updatedAt'

/** SQLite returns 0/1 for these two booleans; the public entry uses real booleans. */
type NovelRow = Omit<NovelEntry, 'favourite'> & { inLibrary: number; favourite: number }

function toLibraryEntry(row: NovelRow): NovelLibraryEntry {
  return { ...row, inLibrary: row.inLibrary === 1, favourite: row.favourite === 1 }
}

interface NovelServiceDeps {
  db: Database.Database
  novelsDir: string
}

export function createNovelService({ db, novelsDir }: NovelServiceDeps) {
  /** Ensure the novels storage directory exists. */
  async function ensureStorageDir(): Promise<void> {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(novelsDir, { recursive: true })
  }

  /** List every novel, newest first. `inLibraryOnly` is what the shelf shows. */
  function listNovels(options: { readonly inLibraryOnly?: boolean } = {}): NovelLibraryEntry[] {
    const where = options.inLibraryOnly ? 'WHERE inLibrary = 1 ' : ''
    const rows = db
      .prepare(`SELECT ${NOVEL_COLUMNS} FROM novels ${where}ORDER BY addedAt DESC`)
      .all() as NovelRow[]
    return rows.map(toLibraryEntry)
  }

  /** Get one novel by id. */
  function getNovel(id: number): NovelLibraryEntry | undefined {
    const row = db
      .prepare(`SELECT ${NOVEL_COLUMNS} FROM novels WHERE id = ?`)
      .get(id) as NovelRow | undefined
    return row ? toLibraryEntry(row) : undefined
  }

  /** Create a novel from a local import. Returns the new row. */
  function createNovel(request: NovelCreateRequest): NovelResult<NovelLibraryEntry> {
    try {
      const result = db
        .prepare(
          `INSERT INTO novels (source, title, author, thumbnail, status, categoryIds, source_hash, addedAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          request.source,
          request.title,
          request.author ?? null,
          request.thumbnail ?? null,
          request.status,
          request.categoryIds,
          request.sourceHash ?? null,
          request.addedAt,
          request.updatedAt
        )
      const entry: NovelLibraryEntry = {
        id: Number(result.lastInsertRowid),
        source: request.source,
        title: request.title,
        author: request.author ?? null,
        thumbnail: request.thumbnail ?? null,
        status: request.status,
        categoryIds: request.categoryIds,
        sourceHash: request.sourceHash ?? null,
        inLibrary: true,
        favourite: false,
        sortOrder: 0,
        addedAt: request.addedAt,
        updatedAt: request.updatedAt,
      }
      return novelSuccess(entry)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** The novel (if any) that already holds these exact bytes — the dedupe lookup. */
  function findBySourceHash(hash: string): NovelLibraryEntry | undefined {
    const row = db
      .prepare(`SELECT ${NOVEL_COLUMNS} FROM novels WHERE source_hash = ? LIMIT 1`)
      .get(hash) as NovelRow | undefined
    return row ? toLibraryEntry(row) : undefined
  }

  /** `"3,1,x,1"` → `"1,3"` — digits only, deduped, numeric sort; junk tokens dropped. */
  function normalizeCategoryIds(value: string): string {
    const ids = value
      .split(',')
      .map((token) => token.trim())
      .filter((token) => /^\d+$/.test(token) && Number(token) > 0)
    return [...new Set(ids.map(Number))].sort((a, b) => a - b).join(',')
  }

  /** Update a novel's editable metadata (title, author, status, thumbnail, categories). */
  function updateNovel(
    id: number,
    patch: {
      title?: string
      author?: string | null
      status?: NovelEntry['status']
      thumbnail?: string | null
      categoryIds?: string
    }
  ): NovelResult<NovelEntry> {
    try {
      const existing = getNovel(id)
      if (!existing) return novelFailure('not_found', 'That novel no longer exists')
      const title = patch.title?.trim() ? patch.title.trim() : existing.title
      const author = patch.author !== undefined ? patch.author : existing.author
      const status = patch.status ?? existing.status
      const thumbnail = patch.thumbnail !== undefined ? patch.thumbnail : existing.thumbnail
      const categoryIds =
        patch.categoryIds !== undefined ? normalizeCategoryIds(patch.categoryIds) : existing.categoryIds
      const updatedAt = Date.now()
      db.prepare(
        `UPDATE novels SET title = ?, author = ?, status = ?, thumbnail = ?, categoryIds = ?, updatedAt = ? WHERE id = ?`
      ).run(title, author, status, thumbnail, categoryIds, updatedAt, id)
      const entry = getNovel(id)
      if (!entry) return novelFailure('not_found', 'That novel no longer exists')
      return novelSuccess(entry)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /**
   * Owner spec 2026-11-27: following is its own action. Removing a novel from the library keeps
   * the row, so its chapters, history and downloaded files stay readable from Downloads; only
   * the shelf and Updates stop listing it. `deleteNovel` remains the destructive path.
   */
  function setNovelInLibrary(id: number, inLibrary: boolean): NovelResult<NovelLibraryEntry> {
    try {
      const existing = getNovel(id)
      if (!existing) return novelFailure('not_found', 'That novel no longer exists')
      if (existing.inLibrary !== inLibrary) {
        db.prepare('UPDATE novels SET inLibrary = ? WHERE id = ?').run(inLibrary ? 1 : 0, id)
      }
      const entry = getNovel(id)
      if (!entry) return novelFailure('not_found', 'That novel no longer exists')
      return novelSuccess(entry)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Star a novel on the shelf. Independent of categories and of being in the library. */
  function setNovelFavourite(id: number, favourite: boolean): NovelResult<NovelLibraryEntry> {
    try {
      const existing = getNovel(id)
      if (!existing) return novelFailure('not_found', 'That novel no longer exists')
      if (existing.favourite !== favourite) {
        db.prepare('UPDATE novels SET favourite = ? WHERE id = ?').run(favourite ? 1 : 0, id)
      }
      const entry = getNovel(id)
      if (!entry) return novelFailure('not_found', 'That novel no longer exists')
      return novelSuccess(entry)
    } catch (error) {
      return novelFailure('failed', error instanceof Error ? error.message : String(error))
    }
  }

  /** Persist a drag-to-reorder of the shelf. One transaction, so a partial order cannot land. */
  function reorderNovels(ids: readonly number[]): NovelResult<void> {
    try {
      const statement = db.prepare('UPDATE novels SET sortOrder = ? WHERE id = ?')
      db.transaction(() => {
        ids.forEach((id, index) => statement.run(index, id))
      })()
      return novelSuccess(undefined)
    } catch (error) {
      return novelFailure('failed', error instanceof Error ? error.message : String(error))
    }
  }

  /** Delete a novel and all of its chapters and history. */
  function deleteNovel(id: number): NovelResult<void> {
    try {
      db.prepare('DELETE FROM novels WHERE id = ?').run(id)
      return novelSuccess(undefined)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** List chapters for one novel, ordered by number. */
  function listChapters(novelId: number): NovelChapter[] {
    return db
      .prepare(
        `SELECT id, novelId, number, title, path, wordCount, updatedAt
         FROM novel_chapters WHERE novelId = ? ORDER BY number ASC`
      )
      .all(novelId) as NovelChapter[]
  }

  /** Get one chapter by id. */
  function getChapter(id: number): NovelChapter | undefined {
    return db
      .prepare(`SELECT id, novelId, number, title, path, wordCount, updatedAt FROM novel_chapters WHERE id = ?`)
      .get(id) as NovelChapter | undefined
  }

  /** Insert one chapter. */
  function createChapter(novelId: number, chapter: {
    readonly number: number
    readonly title: string | null
    readonly path: string
    readonly wordCount: number | null
    readonly updatedAt: number
  }): NovelResult<NovelChapter> {
    try {
      const result = db
        .prepare(
          `INSERT INTO novel_chapters (novelId, number, title, path, wordCount, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          novelId,
          chapter.number,
          chapter.title,
          chapter.path,
          chapter.wordCount ?? null,
          chapter.updatedAt
        )
      const entry: NovelChapter = {
        id: Number(result.lastInsertRowid),
        novelId,
        number: chapter.number,
        title: chapter.title,
        path: chapter.path,
        wordCount: chapter.wordCount,
        updatedAt: chapter.updatedAt,
      }
      return novelSuccess(entry)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Replace all chapters for a novel (used on re-import / re-split). */
  function replaceChapters(
    novelId: number,
    chapters: ReadonlyArray<{
      readonly number: number
      readonly title: string | null
      readonly path: string
      readonly wordCount: number | null
      readonly updatedAt: number
    }>
  ): NovelResult<void> {
    try {
      db.exec('BEGIN')
      try {
        db.prepare('DELETE FROM novel_chapters WHERE novelId = ?').run(novelId)
        const insert = db.prepare(
          `INSERT INTO novel_chapters (novelId, number, title, path, wordCount, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        for (const chapter of chapters) {
          insert.run(
            novelId,
            chapter.number,
            chapter.title,
            chapter.path,
            chapter.wordCount ?? null,
            chapter.updatedAt
          )
        }
        db.exec('COMMIT')
        return novelSuccess(undefined)
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Read a resume position for one chapter of one novel. */
  function getHistory(novelId: number, chapterId: number): NovelHistory | undefined {
    return db
      .prepare(
        `SELECT novelId, chapterId, ratio, paragraphIndex, pageIndex, totalPages, updatedAt, finished
         FROM novel_history WHERE novelId = ? AND chapterId = ?`
      )
      .get(novelId, chapterId) as NovelHistory | undefined
  }

  /** Every history row for one novel, so the chapter list can mark read/resume state. */
  function listHistory(novelId: number): NovelHistory[] {
    return db
      .prepare(
        `SELECT novelId, chapterId, ratio, paragraphIndex, pageIndex, totalPages, updatedAt, finished
         FROM novel_history WHERE novelId = ?`
      )
      .all(novelId) as NovelHistory[]
  }

  /** Cross-novel history for the History tab, newest first (limit keeps the list bounded). */
  function listAllHistory(limit = 200): NovelHistorySummary[] {
    const rows = db
      .prepare(
        `SELECT h.novelId, h.chapterId, n.title AS novelTitle, n.thumbnail,
                c.number AS chapterNumber, c.title AS chapterTitle,
                h.ratio, h.paragraphIndex, h.pageIndex, h.totalPages, h.updatedAt, h.finished
         FROM novel_history h
         JOIN novels n ON n.id = h.novelId
         LEFT JOIN novel_chapters c ON c.id = h.chapterId
         ORDER BY h.updatedAt DESC
         LIMIT ?`
      )
      .all(limit) as readonly (Omit<NovelHistorySummary, 'finished'> & { finished: number })[]
    return rows.map((row) => ({ ...row, finished: row.finished === 1 }))
  }

  /** Save or update a resume position (schema v4: ratio + paragraph index). */
  function setHistory(request: NovelChapterProgressRequest): NovelResult<void> {
    try {
      const existing = getHistory(request.novelId, request.chapterId)
      const ratio = Math.min(1, Math.max(0, request.ratio))
      if (existing) {
        db.prepare(
          `UPDATE novel_history SET ratio = ?, paragraphIndex = ?, updatedAt = ?, finished = ?
           WHERE novelId = ? AND chapterId = ?`
        ).run(
          ratio,
          request.paragraphIndex,
          request.updatedAt,
          request.finished ? 1 : 0,
          request.novelId,
          request.chapterId
        )
      } else {
        db.prepare(
          `INSERT INTO novel_history (novelId, chapterId, ratio, paragraphIndex, updatedAt, finished)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          request.novelId,
          request.chapterId,
          ratio,
          request.paragraphIndex,
          request.updatedAt,
          request.finished ? 1 : 0
        )
      }
      return novelSuccess(undefined)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** List known novel sources. The "local" source is always present. */
  function listSources(): NovelSource[] {
    const rows = db
      .prepare(`SELECT id, name, kind, enabled FROM novel_sources ORDER BY name ASC`)
      .all() as { id: string; name: string; kind: string; enabled: number }[]
    const local: NovelSource = {
      id: NOVEL_SOURCE_LOCAL,
      name: 'Local',
      kind: 'local',
      enabled: true,
    }
    const hasLocal = rows.some((row) => row.id === NOVEL_SOURCE_LOCAL)
    const sources: NovelSource[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: row.kind as NovelSourceKind,
      enabled: row.enabled === 1,
    }))
    return hasLocal ? sources : [local, ...sources]
  }

  /** Enable or disable a source (plugin repos can be turned off; Local stays on). */
  function setSourceEnabled(id: string, enabled: boolean): NovelResult<void> {
    try {
      if (id === NOVEL_SOURCE_LOCAL) return novelFailure('failed', "The 'Local' source can't be disabled")
      const result = db.prepare(`UPDATE novel_sources SET enabled = ? WHERE id = ?`).run(enabled ? 1 : 0, id)
      if (result.changes === 0) return novelFailure('not_found', 'That source no longer exists')
      return novelSuccess(undefined)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Record an installed plugin as a source. Re-installing keeps one row and refreshes its name. */
  function addSource(id: string, name: string): void {
    db.prepare(
      `INSERT INTO novel_sources (id, name, kind, enabled) VALUES (?, ?, 'plugin', 1)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name`
    ).run(id, name)
  }

  /** Drop a source row. Chapters and novels already imported from it are left alone. */
  function removeSource(id: string): void {
    db.prepare(`DELETE FROM novel_sources WHERE id = ?`).run(id)
  }

  /** Ids of every installed plugin source, for the registry's installed list. */
  function sourceIds(): string[] {
    return (
      db.prepare(`SELECT id FROM novel_sources ORDER BY id ASC`).all() as { id: string }[]
    ).map((row) => row.id)
  }

  /** List user categories. */
  function listCategories(): NovelCategory[] {
    return db
      .prepare(`SELECT id, name, color FROM novel_categories ORDER BY name ASC`)
      .all() as NovelCategory[]
  }

  /** Create a category. */
  function createCategory(name: string, color: string | null): NovelResult<NovelCategory> {
    try {
      const result = db
        .prepare(`INSERT INTO novel_categories (name, color) VALUES (?, ?)`)
        .run(name, color)
      return novelSuccess({
        id: Number(result.lastInsertRowid),
        name,
        color,
      })
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Rename a category. Rejects empty names and names another category already uses. */
  function renameCategory(id: number, name: string): NovelResult<NovelCategory> {
    try {
      const trimmed = name.trim()
      if (trimmed === '') return novelFailure('failed', "Category name can't be empty")
      const existing = db
        .prepare(`SELECT id, name, color FROM novel_categories WHERE id = ?`)
        .get(id) as { id: number; name: string; color: string | null } | undefined
      if (!existing) return novelFailure('not_found', 'That category no longer exists')
      const duplicate = db
        .prepare(`SELECT id FROM novel_categories WHERE LOWER(TRIM(name)) = LOWER(?) AND id <> ?`)
        .get(trimmed, id)
      if (duplicate) return novelFailure('failed', 'A category with that name already exists')
      db.prepare(`UPDATE novel_categories SET name = ? WHERE id = ?`).run(trimmed, id)
      return novelSuccess({ id, name: trimmed, color: existing.color })
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Delete a category. Clears the shelf assignment from novels that had it — no novel is deleted.
   *  Returns enough detail to undo the removal. */
  function deleteCategory(id: number): NovelResult<NovelCategoryDeleteResult> {
    try {
      const category = db
        .prepare(`SELECT id, name, color FROM novel_categories WHERE id = ?`)
        .get(id) as { id: number; name: string; color: string | null } | undefined
      if (!category) return novelFailure('not_found', 'That category no longer exists')
      const novels = db
        .prepare(`SELECT id, categoryIds FROM novels`)
        .all() as Array<{ id: number; categoryIds: string }>
      const removedFromNovels: Array<{ novelId: number; oldCategoryIds: string }> = []
      for (const novel of novels) {
        const tokens = novel.categoryIds.split(',').filter(Boolean)
        const kept = tokens.filter((token) => Number(token) !== id)
        if (kept.length !== tokens.length) {
          removedFromNovels.push({ novelId: novel.id, oldCategoryIds: novel.categoryIds })
          db.prepare(
            `UPDATE novels SET categoryIds = ?, updatedAt = ? WHERE id = ?`
          ).run(kept.join(','), Date.now(), novel.id)
        }
      }
      db.prepare(`DELETE FROM novel_categories WHERE id = ?`).run(id)
      return novelSuccess({
        id: category.id,
        name: category.name,
        color: category.color,
        removedFromNovels
      })
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /** Undo deleteCategory: re-inserts the category with its original id and restores shelf assignments. */
  function restoreCategory(request: NovelCategoryRestoreRequest): NovelResult<void> {
    try {
      db.prepare(`INSERT INTO novel_categories (id, name, color) VALUES (?, ?, ?)`).run(
        request.id,
        request.name,
        request.color
      )
      for (const { novelId, oldCategoryIds } of request.removedFromNovels) {
        db.prepare(
          `UPDATE novels SET categoryIds = ?, updatedAt = ? WHERE id = ?`
        ).run(oldCategoryIds, Date.now(), novelId)
      }
      return novelSuccess(undefined)
    } catch (error) {
      return novelFailure(
        'failed',
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  return {
    ensureStorageDir,
    listNovels,
    getNovel,
    createNovel,
    updateNovel,
    setNovelInLibrary,
    setNovelFavourite,
    reorderNovels,
    deleteNovel,
    listChapters,
    getChapter,
    createChapter,
    replaceChapters,
    getHistory,
    listHistory,
    listAllHistory,
    setHistory,
    findBySourceHash,
    listSources,
    setSourceEnabled,
    addSource,
    removeSource,
    sourceIds,
    listCategories,
    createCategory,
    renameCategory,
    deleteCategory,
    restoreCategory,
    novelsDir
  }
}

export type NovelService = ReturnType<typeof createNovelService>
