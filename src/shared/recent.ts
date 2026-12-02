import { chapterKey, lastKey, type LastReadChapter, type ReadingState } from './reading'

/**
 * The Recent screen shows one row per manga — the most recently opened chapter for that
 * source + manga — newest first, capped at 200 rows and windowed by the screen.
 *
 * `lastByManga` holds one pointer per title + source, and `chapters` holds the position of
 * every chapter touched. Joining them gives a list that needs no new storage and no new IPC:
 * it is the same data Details uses for its Read button.
 *
 * Legacy rows written before source keying carry an empty `sourceId`. A legacy pointer merges
 * into a real-source pointer for the same mangaId (the real source wins); a legacy pointer
 * with no real counterpart stays as its own row. Two genuinely different sources that happen
 * to share a mangaId stay separate rows: `engine-api-notes.md` does not promise ids are
 * unique across sources, and FR-RDR-49 keeps their progress separate anyway.
 */

/** Most rows one visit lists; the screen reveals them a page at a time. */
export const RECENT_LIMIT = 200

/** How many rows "Show more" adds at a time. */
export const RECENT_PAGE = 40

export interface RecentEntry {
  /** `sourceId:mangaId`, stable as a React key. */
  readonly key: string
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  /** The number the source gave; null for legacy rows and unnumbered chapters. */
  readonly chapterNumber: number | null
  /** The chapter's own title when the source gave no number. */
  readonly chapterName?: string
  /** Display info saved with the progress so rows render with no engine lookup. */
  readonly title?: string
  readonly coverPath?: string
  readonly sourceName?: string
  /** When this chapter is finished: the next unread chapter in reading order, if any. */
  readonly nextChapterId?: number
  readonly nextChapterLabel?: string
  /** ISO timestamp of the last save, or null when the matching chapter row is gone. */
  readonly updatedAt: string | null
  readonly finished: boolean
  readonly pageIndex: number | null
  readonly totalPages: number | null
}

/**
 * The engine listens on a **new loopback port every launch**, but a saved `coverPath` keeps the
 * port of the launch that wrote it. Main already re-points its own cover fetch, yet the renderer's
 * plain-URL fallback (the copy painted after a short grace, and the one used while main is busy)
 * still points at the dead port, so the row can flash an empty box and then settle on a letter
 * tile. Re-pointing the URL at render fixes the fallback and keeps the cache key stable, with no
 * extra request.
 *
 * A CDN cover, a relative path, `null` and an empty string pass through untouched; so does any URL
 * while the engine is not ready, because there is no live port to point at yet.
 */
export function liveEngineUrl(
  url: string | undefined | null,
  port: number | null
): string | null {
  if (url === undefined || url === null || url === '') return null
  if (port === null) return url
  const match = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+(?=\/|$)/i.exec(url)
  if (match === null) return url
  const rest = url.slice(match[0].length)
  return `http://127.0.0.1:${port}${rest === '' ? '/' : rest.startsWith('/') ? rest : `/${rest}`}`
}

function progressFor(
  state: ReadingState,
  sourceId: string,
  mangaId: number,
  chapterId: number
) {
  return (
    state.chapters[chapterKey(sourceId, mangaId, chapterId)] ??
    state.chapters[chapterKey('', mangaId, chapterId)]
  )
}

function when(entry: RecentEntry): number {
  if (entry.updatedAt === null) return 0
  const parsed = Date.parse(entry.updatedAt)
  return Number.isNaN(parsed) ? 0 : parsed
}

/** Most recently read first; undated rows last; ties broken by manga id so the order is stable. */
export function recentEntries(state: ReadingState, limit = RECENT_LIMIT): RecentEntry[] {
  const byManga = new Map<number, { reals: LastReadChapter[]; legacy: LastReadChapter | null }>()

  for (const pointer of Object.values(state.lastByManga)) {
    let slot = byManga.get(pointer.mangaId)
    if (!slot) {
      slot = { reals: [], legacy: null }
      byManga.set(pointer.mangaId, slot)
    }
    if (pointer.sourceId === '') {
      const progress = progressFor(state, '', pointer.mangaId, pointer.chapterId)
      const updated = progress?.updatedAt ?? ''
      const previous = slot.legacy
        ? (progressFor(state, '', slot.legacy.mangaId, slot.legacy.chapterId)?.updatedAt ?? '')
        : ''
      if (updated > previous) slot.legacy = pointer
    } else {
      slot.reals.push(pointer)
    }
  }

  const rows: RecentEntry[] = []

  const pick = (pointer: LastReadChapter): RecentEntry => {
    const progress = progressFor(state, pointer.sourceId, pointer.mangaId, pointer.chapterId)
    return {
      key: lastKey(pointer.sourceId, pointer.mangaId),
      sourceId: pointer.sourceId,
      mangaId: pointer.mangaId,
      chapterId: pointer.chapterId,
      chapterNumber: pointer.chapterNumber,
      chapterName: pointer.chapterName,
      title: pointer.title,
      coverPath: pointer.coverPath,
      sourceName: pointer.sourceName,
      nextChapterId: pointer.nextChapterId,
      nextChapterLabel: pointer.nextChapterLabel,
      updatedAt: progress?.updatedAt ?? null,
      finished: progress?.finished ?? false,
      pageIndex: progress?.pageIndex ?? null,
      totalPages: progress?.totalPages ?? null
    }
  }

  for (const slot of byManga.values()) {
    for (const pointer of slot.reals) rows.push(pick(pointer))
    // A legacy pointer only survives when no real source claimed this manga.
    if (slot.reals.length === 0 && slot.legacy) rows.push(pick(slot.legacy))
  }

  return rows
    .sort((a, b) => when(b) - when(a) || b.mangaId - a.mangaId)
    .slice(0, Math.max(0, limit))
}

/** "Ch 12" or "Ch 12.5"; a chapter with no number names itself; never an id, never bare "Chapter". */
export function rowChapterLabel(
  entry: Pick<RecentEntry, 'chapterNumber' | 'chapterName'>
): string | null {
  if (entry.chapterNumber !== null && Number.isFinite(entry.chapterNumber)) {
    return `Ch ${entry.chapterNumber}`
  }
  return entry.chapterName ?? null
}

/** The title a row shows — never an internal id. */
export function displayTitle(entry: Pick<RecentEntry, 'title'>): string {
  return entry.title ?? 'Untitled manga'
}

/** The one-line summary under the title: "Ch 12 · Page 3 of 31", or just the chapter. */
export function metaLine(entry: Pick<RecentEntry, 'chapterNumber' | 'chapterName' | 'finished' | 'pageIndex' | 'totalPages'>): string {
  const label = rowChapterLabel(entry)
  if (entry.finished) return label ?? 'Finished'
  const page =
    entry.pageIndex !== null &&
    entry.totalPages !== null &&
    entry.totalPages > 0 &&
    entry.pageIndex > 0
      ? `Page ${entry.pageIndex} of ${entry.totalPages}`
      : null
  const parts = [label, page].filter((part): part is string => part !== null)
  return parts.length > 0 ? parts.join(' · ') : 'No page saved'
}

/** "N min ago", "N h ago", "Yesterday", a date once older — never an exact clock time. */
export function relativeTime(iso: string | null, now: number = Date.now()): string {
  if (iso === null) return 'No saved position'
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return 'No saved position'

  const today = dayStamp(new Date(now))
  const atDate = new Date(at)
  if (dayStamp(atDate) === today) {
    const diff = now - at
    if (diff < 60_000) return 'Just now'
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`
    return `${Math.floor(diff / 3_600_000)} h ago`
  }
  const yesterday = dayStamp(new Date(now - 86_400_000))
  if (dayStamp(atDate) === yesterday) return 'Yesterday'
  return atDate.toLocaleDateString()
}

/** The exact moment, for the row's tooltip — the chip itself stays relative. */
export function exactTime(iso: string | null): string | null {
  if (iso === null) return null
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return null
  return new Date(at).toLocaleString()
}

/** `YYYY-M-D` in local time, so "today" follows the user's clock, not UTC. */
export function dayStamp(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

/** Today, Yesterday, This week, a month name, or Earlier. */
export function dayLabel(iso: string | null, now: Date = new Date()): string {
  if (iso === null) return 'Earlier'
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return 'Earlier'

  const today = dayStamp(now)
  if (dayStamp(at) === today) return 'Today'
  if (dayStamp(at) === dayStamp(new Date(now.getTime() - 86_400_000))) return 'Yesterday'
  if (now.getTime() - at.getTime() < 7 * 86_400_000) return 'This week'
  if (at.getFullYear() === now.getFullYear()) {
    return at.toLocaleDateString(undefined, { month: 'long' })
  }
  return 'Earlier'
}

/** Client-side title filter; an empty query passes every row through unchanged. */
export function filterRows(entries: readonly RecentEntry[], query: string): RecentEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries.slice()
  return entries.filter((entry) => displayTitle(entry).toLowerCase().includes(q))
}

export interface ContinueTarget {
  readonly label: string
  /** Chapter id to open; page 1 for a fresh chapter. */
  readonly chapterId: number
  readonly pageIndex: number
  /** The stored chapter label ("Ch 13") or the chapter's own name, for the reader's state. */
  readonly chapterLabel: string | null
  /**
   * The number to save if the reader writes progress for this target. The next chapter's
   * number is recovered from its stored label, so a chapter opened from Recent never loses it.
   */
  readonly chapterNumber: number | null
}

function numberFromLabel(label: string | null): number | null {
  if (label === null) return null
  const match = /^Ch (\d+(?:\.\d+)?)$/.exec(label)
  if (!match) return null
  const value = Number(match[1])
  return Number.isFinite(value) ? value : null
}

/**
 * Builds Continue from stored data only: no chapter-list fetch.
 * In progress → "Continue Ch N" at the saved page.
 * Finished with a stored next → "Continue <next label>" at page 1.
 * Finished with none stored → "Read again" at page 1.
 *
 * The label follows FR-RDR-49 rule 5: incognito says a plain "Read".
 */
export function continueState(
  entry: Pick<
    RecentEntry,
    | 'chapterId'
    | 'chapterNumber'
    | 'chapterName'
    | 'finished'
    | 'nextChapterId'
    | 'nextChapterLabel'
    | 'pageIndex'
  >,
  incognito = false
): ContinueTarget {
  const current = rowChapterLabel({
    chapterNumber: entry.chapterNumber,
    chapterName: entry.chapterName
  })
  if (!entry.finished) {
    return {
      label: incognito ? 'Read' : `Continue ${current ?? 'reading'}`,
      chapterId: entry.chapterId,
      pageIndex: entry.pageIndex ?? 1,
      chapterLabel: current,
      chapterNumber: entry.chapterNumber
    }
  }
  if (entry.nextChapterId !== undefined && entry.nextChapterLabel !== undefined) {
    return {
      label: incognito ? 'Read' : `Continue ${entry.nextChapterLabel}`,
      chapterId: entry.nextChapterId,
      pageIndex: 1,
      chapterLabel: entry.nextChapterLabel,
      chapterNumber: numberFromLabel(entry.nextChapterLabel)
    }
  }
  return {
    label: incognito ? 'Read' : 'Read again',
    chapterId: entry.chapterId,
    pageIndex: 1,
    chapterLabel: current,
    chapterNumber: entry.chapterNumber
  }
}

/**
 * How far through **its chapter** the reader is, 0–100. This is the only progress number the app
 * can honestly show: it knows pages read in the saved chapter, not pages read in the title.
 * A finished chapter reads 100; an unsaved position reads 0.
 */
export function chapterPercent(entry: Pick<RecentEntry, 'finished' | 'pageIndex' | 'totalPages'>): number {
  if (entry.finished) return 100
  if (entry.pageIndex === null || entry.totalPages === null || entry.totalPages <= 0) return 0
  const raw = Math.round((entry.pageIndex / entry.totalPages) * 100)
  return Math.min(100, Math.max(0, raw))
}

/** The page counter beside the bar: "3 / 31", or "Finished" when the chapter is done. */
export function pageCounter(
  entry: Pick<RecentEntry, 'finished' | 'pageIndex' | 'totalPages'>
): string {
  if (entry.finished) return 'Finished'
  if (entry.pageIndex === null || entry.totalPages === null || entry.totalPages <= 0) return '—'
  return `${entry.pageIndex} / ${entry.totalPages}`
}

export interface RecentDay {
  readonly label: string
  readonly items: RecentEntry[]
}

/**
 * Groups rows by day, newest first. Rows arrive newest-first, so the insertion order is already
 * Today, Yesterday, This week, month names, Earlier — no extra sort, no reordering surprises.
 */
export function groupByDay(entries: readonly RecentEntry[], now: Date = new Date()): RecentDay[] {
  const groups = new Map<string, RecentEntry[]>()
  for (const entry of entries) {
    const label = dayLabel(entry.updatedAt, now)
    const bucket = groups.get(label)
    if (bucket === undefined) groups.set(label, [entry])
    else bucket.push(entry)
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items }))
}

// ---------------------------------------------------------------------------
// Activity feed
//
// Kept for Statistics, which reads the per-chapter log rather than Recent's one-row-per-title
// list. Statistics is an owner screen and must keep compiling unchanged.
// ---------------------------------------------------------------------------

/** One save event: a chapter the reader touched, with the number it had at save time. */
export interface ActivityItem {
  readonly key: string
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  readonly chapterNumber: number | null
  readonly pageIndex: number
  readonly totalPages: number
  readonly finished: boolean
  readonly updatedAt: string
}

/** Every saved chapter, newest first — the activity timeline Statistics reads. */
export function activityFeed(state: ReadingState, limit = 24): ActivityItem[] {
  return Object.entries(state.chapters)
    .map(([key, entry]) => ({
      key,
      sourceId: entry.sourceId,
      mangaId: entry.mangaId,
      chapterId: entry.chapterId,
      chapterNumber: entry.chapterNumber,
      pageIndex: entry.pageIndex,
      totalPages: entry.totalPages,
      finished: entry.finished,
      updatedAt: entry.updatedAt
    }))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, Math.max(0, limit))
}

export interface ActivityDay {
  /** "Today", "Yesterday", or a short date. */
  readonly label: string
  readonly items: readonly ActivityItem[]
}

/**
 * Groups the feed into days, newest first. `now` is injectable so the labels are testable.
 * A date that cannot be parsed lands in its own "Earlier" group rather than being dropped.
 */
export function groupActivity(items: readonly ActivityItem[], now: Date = new Date()): ActivityDay[] {
  const today = dayStamp(now)
  const yesterdayDate = new Date(now)
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = dayStamp(yesterdayDate)

  const groups = new Map<string, ActivityItem[]>()
  for (const item of items) {
    const at = new Date(item.updatedAt)
    const stamp = Number.isNaN(at.getTime()) ? 'earlier' : dayStamp(at)
    const label =
      stamp === today
        ? 'Today'
        : stamp === yesterday
          ? 'Yesterday'
          : stamp === 'earlier'
            ? 'Earlier'
            : at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    const bucket = groups.get(label)
    if (bucket === undefined) groups.set(label, [item])
    else bucket.push(item)
  }

  return [...groups.entries()].map(([label, groupItems]) => ({ label, items: groupItems }))
}

/** A deterministic hue per title, so the letter tile is stable between visits. */
export function titleHue(title: string): number {
  let hash = 0
  for (let index = 0; index < title.length; index += 1) {
    hash = (hash * 31 + title.charCodeAt(index)) | 0
  }
  return Math.abs(hash) % 360
}
