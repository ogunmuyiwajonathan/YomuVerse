/**
 * Reading progress, shared by the reader (which writes it), Details (which labels the Read
 * button and the chapter rows) and `settings.json` (where v1 keeps it, like every other
 * preference — SRS 2.5 / NFR-08, never localStorage).
 *
 * Pure data and pure transitions only. The renderer store adds the IPC write; this module is
 * what the tests can reason about without a window.
 *
 * One entry per chapter, keyed by `source:manga:chapter` (FR-RDR-49) so the same title listed by
 * two sources keeps two reads and a reinstalled source cannot inherit an old position. A chapter
 * is "in progress" while `finished` is false; reaching the last page marks it finished and clears
 * the resume position, so reopening it starts at the top.
 */

export interface ChapterProgress {
  /** The source that served the chapter. Informational: the key does not depend on it. */
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  /**
   * The number the source gave, when one was known at save time; null for legacy rows and
   * unnumbered chapters.
   */
  readonly chapterNumber: number | null
  /**
   * The chapter's own title when the source gave no number. Stored so Recent can name an
   * unnumbered chapter without an engine lookup.
   */
  readonly chapterName?: string
  /** 1-based page the reader was on. */
  readonly pageIndex: number
  readonly totalPages: number
  readonly updatedAt: string
  readonly finished: boolean
}

/** What Details needs to say "Continue Ch 12.5" without opening the chapter list. */
export interface LastReadChapter {
  /** The source the chapter came from; empty on legacy rows written before source keying. */
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  /** The number exactly as the source gave it; null when the source has no numbering. */
  readonly chapterNumber: number | null
  /** The chapter name when the source gave no number. */
  readonly chapterName?: string
  /**
   * Display info saved with the progress so Recent renders rows with no engine lookups.
   * All are optional: old records without them still load, and a partial save never
   * clobbers a value already stored.
   */
  readonly title?: string
  readonly coverPath?: string
  readonly sourceName?: string
  /** When this chapter is finished: the next unread chapter in reading order, if any. */
  readonly nextChapterId?: number
  readonly nextChapterLabel?: string
}

export interface ReadingState {
  readonly chapters: Record<string, ChapterProgress>
  readonly lastByManga: Record<string, LastReadChapter>
}

export const EMPTY_READING: ReadingState = { chapters: {}, lastByManga: {} }

/**
 * settings.json is rewritten on every save, so the history is bounded. 300 chapters is several
 * long series' worth of resume points; the oldest finished entries are dropped first.
 */
export const MAX_CHAPTERS = 300

/**
 * Progress is keyed by **source + manga + chapter** (FR-RDR-49): the same title listed by a
 * second source is a different read, and a reinstalled source cannot inherit an old position.
 */
export function chapterKey(sourceId: string, mangaId: number, chapterId: number): string {
  return `${sourceId}:${mangaId}:${chapterId}`
}

/** The "most recently opened chapter" pointer for one title on one source. */
export function lastKey(sourceId: string, mangaId: number): string {
  return `${sourceId}:${mangaId}`
}

/**
 * Rows written before source keying carry an empty `sourceId`. They were already shared across
 * sources, so the honest reading is "whoever asks owns it" until the next save rewrites the entry
 * with a real source.
 */
function findEntry(
  state: ReadingState,
  sourceId: string,
  mangaId: number,
  chapterId: number
): ChapterProgress | undefined {
  return (
    state.chapters[chapterKey(sourceId, mangaId, chapterId)] ??
    state.chapters[chapterKey('', mangaId, chapterId)]
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/** Keeps the map bounded: unfinished entries survive longest, then the most recently read. */
function prune(chapters: Record<string, ChapterProgress>): Record<string, ChapterProgress> {
  const entries = Object.entries(chapters)
  if (entries.length <= MAX_CHAPTERS) return chapters

  entries.sort(([, a], [, b]) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  })

  return Object.fromEntries(entries.slice(0, MAX_CHAPTERS))
}

export interface SaveProgressInput {
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  readonly chapterNumber: number | null
  /** The chapter's own title when the source gave no number. */
  readonly chapterName?: string
  readonly pageIndex: number
  readonly totalPages: number
  /**
   * Display info saved with the progress so Recent renders rows with no engine lookups.
   * All optional: old records without them still load.
   */
  readonly title?: string
  readonly coverPath?: string
  readonly sourceName?: string
  /** The next unread chapter in reading order, if this chapter is finished. */
  readonly nextChapterId?: number
  readonly nextChapterLabel?: string
  /** Injectable for tests; defaults to now. */
  readonly updatedAt?: string
}

/**
 * Records where the reader is. Saving also remembers the chapter as the manga's last read one,
 * which is what the Details button follows.
 */
export function saveProgress(state: ReadingState, input: SaveProgressInput): ReadingState {
  const totalPages = Math.max(1, Math.trunc(input.totalPages))
  const pageIndex = Math.min(totalPages, Math.max(1, Math.trunc(input.pageIndex)))
  const entry: ChapterProgress = {
    sourceId: input.sourceId,
    mangaId: input.mangaId,
    chapterId: input.chapterId,
    chapterNumber:
      typeof input.chapterNumber === 'number' && Number.isFinite(input.chapterNumber)
        ? input.chapterNumber
        : null,
    chapterName: typeof input.chapterName === 'string' ? input.chapterName : undefined,
    pageIndex,
    totalPages,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
    finished: false
  }

  const chapters = prune({
    ...state.chapters,
    [chapterKey(input.sourceId, input.mangaId, input.chapterId)]: entry
  })

  // Rule 7: opening an older chapter marks that chapter read separately, but it must not rewind
  // the "most recently opened" pointer past newer progress.
  const pointerKey = lastKey(input.sourceId, input.mangaId)
  const previous = state.lastByManga[pointerKey]
  const keepPointer =
    previous !== undefined &&
    previous.chapterNumber !== null &&
    input.chapterNumber !== null &&
    input.chapterNumber < previous.chapterNumber

  // A save from a deep link or a reload carries no display info. Keep what the pointer already
  // knows instead of erasing it, so opening a chapter by URL cannot blank a Recent row.
  const stored = state.lastByManga[pointerKey]
  const title = input.title ?? stored?.title
  const coverPath = input.coverPath ?? stored?.coverPath
  const sourceName = input.sourceName ?? stored?.sourceName
  const chapterName =
    input.chapterName ?? (stored?.chapterId === input.chapterId ? stored.chapterName : undefined)

  const pointer: LastReadChapter = {
    sourceId: input.sourceId,
    mangaId: input.mangaId,
    chapterId: input.chapterId,
    chapterNumber: input.chapterNumber,
    ...(chapterName !== undefined ? { chapterName } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(coverPath !== undefined ? { coverPath } : {}),
    ...(sourceName !== undefined ? { sourceName } : {}),
    ...(input.nextChapterId !== undefined ? { nextChapterId: input.nextChapterId } : {}),
    ...(input.nextChapterLabel !== undefined ? { nextChapterLabel: input.nextChapterLabel } : {})
  }

  return {
    chapters,
    lastByManga: keepPointer ? state.lastByManga : { ...state.lastByManga, [pointerKey]: pointer }
  }
}

/**
 * The reader reached the last page. The entry stays (Details dims the row) but `finished` is
 * true, so `restoreProgress` refuses to resume it.
 */
export function finishProgress(
  state: ReadingState,
  sourceId: string,
  mangaId: number,
  chapterId: number,
  updatedAt: string = new Date().toISOString()
): ReadingState {
  const directKey = chapterKey(sourceId, mangaId, chapterId)
  const key =
    state.chapters[directKey] !== undefined ? directKey : chapterKey('', mangaId, chapterId)
  const current = state.chapters[key]
  if (current === undefined) return state
  if (current.finished) return state

  return {
    ...state,
    chapters: {
      ...state.chapters,
      [key]: {
        ...current,
        pageIndex: current.totalPages,
        finished: true,
        updatedAt
      }
    }
  }
}

/** "Start over": forget the position and let Details treat the chapter as unread. */
export function clearProgress(
  state: ReadingState,
  sourceId: string,
  mangaId: number,
  chapterId: number
): ReadingState {
  const keys = [
    chapterKey(sourceId, mangaId, chapterId),
    chapterKey('', mangaId, chapterId)
  ].filter((key) => state.chapters[key] !== undefined)
  if (keys.length === 0) return state
  const chapters = { ...state.chapters }
  for (const key of keys) delete chapters[key]
  return { ...state, chapters }
}

/**
 * Removes a whole title from one source's history — the row's last-read pointer, every chapter
 * position saved for it, and the legacy un-keyed copies. Removing the legacy keys too is what
 * stops a merged legacy row reappearing beside the real one after a delete.
 */
export function removeMangaProgress(
  state: ReadingState,
  sourceId: string,
  mangaId: number
): ReadingState {
  const keys = [
    lastKey(sourceId, mangaId),
    lastKey('', mangaId)
  ].filter((key) => state.lastByManga[key] !== undefined)
  const chapterKeys = Object.entries(state.chapters)
    .filter(
      ([, entry]) =>
        entry.mangaId === mangaId &&
        (entry.sourceId === sourceId || entry.sourceId === '' || sourceId === '')
    )
    .map(([key]) => key)
  if (keys.length === 0 && chapterKeys.length === 0) return state

  const lastByManga = { ...state.lastByManga }
  for (const key of keys) delete lastByManga[key]
  const chapters = { ...state.chapters }
  for (const key of chapterKeys) delete chapters[key]
  return { chapters, lastByManga }
}

/**
 * Fills display fields on existing last-read pointers. Used by Recent's one-time backfill for
 * records saved before the reader wrote titles and covers: only defined fields are written, so a
 * failed lookup cannot erase a value that is already stored.
 */
export interface DisplayInfo {
  readonly title?: string
  readonly coverPath?: string
  readonly sourceName?: string
}

export function withDisplayInfo(
  state: ReadingState,
  patches: Readonly<Record<string, DisplayInfo>>
): ReadingState {
  let changed = false
  const lastByManga: Record<string, LastReadChapter> = { ...state.lastByManga }
  for (const [key, patch] of Object.entries(patches)) {
    const current = lastByManga[key]
    if (current === undefined) continue
    const next: LastReadChapter = {
      ...current,
      ...(patch.title !== undefined && current.title === undefined ? { title: patch.title } : {}),
      ...(patch.coverPath !== undefined && current.coverPath === undefined
        ? { coverPath: patch.coverPath }
        : {}),
      ...(patch.sourceName !== undefined && current.sourceName === undefined
        ? { sourceName: patch.sourceName }
        : {})
    }
    if (
      next.title !== current.title ||
      next.coverPath !== current.coverPath ||
      next.sourceName !== current.sourceName
    ) {
      lastByManga[key] = next
      changed = true
    }
  }
  return changed ? { ...state, lastByManga } : state
}

/** The resume position, or null when the chapter is finished, absent or invalid. */
export function restoreProgress(
  state: ReadingState,
  sourceId: string,
  mangaId: number,
  chapterId: number
): ChapterProgress | null {
  const entry = findEntry(state, sourceId, mangaId, chapterId)
  if (entry === undefined || entry.finished) return null
  if (entry.pageIndex >= entry.totalPages) return null
  return entry
}

/** Whether this chapter was read to the end here (the source may also report its own flag). */
export function isChapterFinished(
  state: ReadingState,
  sourceId: string,
  mangaId: number,
  chapterId: number
): boolean {
  return findEntry(state, sourceId, mangaId, chapterId)?.finished === true
}

export function lastReadFor(
  state: ReadingState,
  sourceId: string,
  mangaId: number
): LastReadChapter | null {
  return (
    state.lastByManga[lastKey(sourceId, mangaId)] ??
    state.lastByManga[lastKey('', mangaId)] ??
    null
  )
}

/**
 * Combines what this session already knows with a fresh read of the file. A progress entry keeps
 * whichever copy was written later, so a refresh started while the reader is saving cannot rewind
 * the page. Last-read pointers are memory-first for the same reason.
 */
export function mergeReading(memory: ReadingState, disk: ReadingState): ReadingState {
  const chapters = { ...disk.chapters }

  for (const [key, entry] of Object.entries(memory.chapters)) {
    const other = chapters[key]
    if (other === undefined || Date.parse(entry.updatedAt) >= Date.parse(other.updatedAt)) {
      chapters[key] = entry
    }
  }

  return {
    chapters: prune(chapters),
    lastByManga: { ...disk.lastByManga, ...memory.lastByManga }
  }
}

/** Folds whatever `settings.json` held into something the UI can trust. Bad rows are dropped. */
export function validateReading(input: unknown): ReadingState {
  if (!isRecord(input)) return EMPTY_READING

  const chapters: Record<string, ChapterProgress> = {}
  const rawChapters = isRecord(input['chapters']) ? input['chapters'] : {}

  for (const raw of Object.values(rawChapters)) {
    if (!isRecord(raw)) continue
    const mangaId = raw['mangaId']
    const chapterId = raw['chapterId']
    const pageIndex = raw['pageIndex']
    const totalPages = raw['totalPages']
    const updatedAt = raw['updatedAt']
    if (!isPositiveInt(mangaId) || !isPositiveInt(chapterId)) continue
    if (!isPositiveInt(pageIndex) || !isPositiveInt(totalPages)) continue
    if (typeof updatedAt !== 'string' || Number.isNaN(Date.parse(updatedAt))) continue

    const sourceId = typeof raw['sourceId'] === 'string' ? raw['sourceId'] : ''
    const rawNumber = raw['chapterNumber']
    const rawName = raw['chapterName']
    chapters[chapterKey(sourceId, mangaId, chapterId)] = {
      sourceId,
      mangaId,
      chapterId,
      chapterNumber:
        typeof rawNumber === 'number' && Number.isFinite(rawNumber) ? rawNumber : null,
      ...(typeof rawName === 'string' ? { chapterName: rawName } : {}),
      pageIndex: Math.min(pageIndex, totalPages),
      totalPages,
      updatedAt,
      finished: raw['finished'] === true
    }
  }

  const lastByManga: Record<string, LastReadChapter> = {}
  const rawLast = isRecord(input['lastByManga']) ? input['lastByManga'] : {}

  for (const [key, raw] of Object.entries(rawLast)) {
    if (!isRecord(raw)) continue
    const chapterId = raw['chapterId']
    if (!isPositiveInt(chapterId)) continue
    const chapterNumber = raw['chapterNumber']
    const sourceId = typeof raw['sourceId'] === 'string' ? raw['sourceId'] : ''
    const rawChapterName = raw['chapterName']
    const rawTitle = raw['title']
    const rawCoverPath = raw['coverPath']
    const rawSourceName = raw['sourceName']
    const rawNextChapterId = raw['nextChapterId']
    const rawNextChapterLabel = raw['nextChapterLabel']
    // Rows written before source keying used the bare manga id as their key.
    const legacyMangaId = /^(\d+)(?::\d+)?$/.exec(key)?.[1]
    const mangaId =
      typeof raw['mangaId'] === 'number' && Number.isSafeInteger(raw['mangaId'])
        ? raw['mangaId']
        : legacyMangaId !== undefined
          ? Number(legacyMangaId)
          : 0
    if (mangaId <= 0) continue
    lastByManga[lastKey(sourceId, mangaId)] = {
      sourceId,
      mangaId,
      chapterId,
      chapterNumber:
        typeof chapterNumber === 'number' && Number.isFinite(chapterNumber)
          ? chapterNumber
          : null,
      ...(typeof rawChapterName === 'string' ? { chapterName: rawChapterName } : {}),
      ...(typeof rawTitle === 'string' ? { title: rawTitle } : {}),
      ...(typeof rawCoverPath === 'string' ? { coverPath: rawCoverPath } : {}),
      ...(typeof rawSourceName === 'string' ? { sourceName: rawSourceName } : {}),
      ...(typeof rawNextChapterId === 'number' && Number.isSafeInteger(rawNextChapterId) && rawNextChapterId > 0 ? { nextChapterId: rawNextChapterId } : {}),
      ...(typeof rawNextChapterLabel === 'string' ? { nextChapterLabel: rawNextChapterLabel } : {})
    }
  }

  return { chapters: prune(chapters), lastByManga }
}
