import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import {
  ArrowDownWideNarrow,
  ArrowRightLeft,
  ArrowUpNarrowWide,
  ChevronLeft,
  Download as DownloadIcon,
  ExternalLink,
  Heart,
  LibraryBig,
  Pause,
  Play,
  Star
} from 'lucide-react'

import { ENGINE_BOOT_TIMEOUT_MS, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import {
  CHAPTER_FILTERS,
  chapterFilterLabel,
  filterChapterRows,
  filterCount,
  findChapterByNumber,
  markChaptersRead,
  previousChapters,
  type ChapterFilter
} from '@shared/chapterTools'
import {
  externalSiteUrl,
  formatChapterGap,
  missingChapterRanges,
  needsWarningBadge,
  sortChapters,
  type DiscoveryChapter
} from '@shared/discovery'
import { MAX_CHAPTERS, isChapterFinished, restoreProgress } from '@shared/reading'
import { readButtonState } from '@shared/readButton'
import { favouriteKey } from '@shared/libraryView'
import { isNewChapter, latestChapterOf } from '@shared/updatesFeed'
import { useFavourites } from '@/lib/useFavourites'
import { ErrorState } from '@/components/ErrorState'
import { BackToTop } from '@/components/BackToTop'
import { scrollToTop, useBackToTop } from '@/lib/backToTop'
import { MangaCover } from '@/components/MangaCover'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { TopBar } from '@/components/TopBar'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useSettings } from '@/store/settings'
import { toast } from '@/store/toasts'
import { notifyTourAction, TOUR_ACTION_STEPS } from '@/features/tour/actionBridge'
import {
  chapterDownloadState,
  DOWNLOAD_BATCH_LIMIT,
  downloadsPollInterval,
  nextUnread,
  type DownloadChapterState
} from '@shared/download'
import { batchIds } from '@shared/downloadPick'
import { DownloadStateIcon } from '@/features/downloads/DownloadStateIcon'
import {
  pauseChapter,
  pausedChapters,
  queueChapterFirst,
  resumeChapter
} from '@/features/downloads/downloadScope'
import { retryDownload } from '@/features/downloads/retryDownload'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { RowActionsMenu, type RowActionItem } from '@/components/RowActionsMenu'
import { DownloadPicker } from './DownloadPicker'
import { useViewPref } from '@/lib/useViewPref'
import { backDestination } from '@/lib/nav'
import { parseSourceDescription } from '@/lib/parseSourceDescription'
import { AltTitlesBlock } from './AltTitlesBlock'
import { CoverGlow } from './CoverGlow'
import { DescriptionBlock } from './DescriptionBlock'
import { DetailsSkeleton } from './DetailsSkeleton'
import { CategoryPicker } from './CategoryPicker'
import { LibraryToggle } from './LibraryToggle'
import { MigrateDialog } from './MigrateDialog'

/** "30 Oct 2026" — the meta line reads as a sentence, not a table. */
const UPDATED_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
})

/** Stage 2: one title with its chapters (FR-DET-01..06). */
export function DetailsScreen() {
  const api = window.api
  const navigate = useNavigate()
  const location = useLocation()
  const { id } = useParams()
  const mangaId = Number(id)
  const showAdultContent = useSettings((state) => state.showAdultContent)
  const reading = useSettings((state) => state.reading)
  const incognito = useSettings((state) => state.incognito)
  const refreshReading = useSettings((state) => state.refreshReading)
  const replaceReading = useSettings((state) => state.replaceReading)
  const favourites = useFavourites()
  const [chapterSort, setChapterSort] = useViewPref('detailsChapterSort')
  const [, setBrowseSource] = useViewPref('browseSource')
  /**
   * FR-DET-11. The filter is component state on purpose: `uiPrefs` remembers layout choices and
   * says in its own comment that "a filter form" is transient (FR-UI-04).
   */
  const [chapterFilter, setChapterFilter] = useState<ChapterFilter>('all')
  // Owner ask: a "Download…" chooser (all / unread / pick) beside the next-unread shortcut.
  const [downloadPickerOpen, setDownloadPickerOpen] = useState(false)
  const [queuing, setQueuing] = useState(false)
  const [jumpValue, setJumpValue] = useState('')
  /** The row a jump landed on, flashed for a moment so the eye can find it. */
  const [jumpFlash, setJumpFlash] = useState<number | null>(null)
  /** The chapter whose kebab menu is open; one at a time, and a right-click opens the same one. */
  const [menuChapter, setMenuChapter] = useState<number | null>(null)
  /** Deleting a stored file is permanent, so it asks first (FR-UI-06). */
  const [confirmDelete, setConfirmDelete] = useState<{ id: number; name: string } | null>(null)
  /** FR-DET-12: the migrate-source flow, opened from the header's swap button. */
  const [migrateOpen, setMigrateOpen] = useState(false)

  const details = useQuery({
    queryKey: ['details', mangaId],
    queryFn: () => api.discoveryDetails(mangaId),
    enabled: Number.isFinite(mangaId) && mangaId > 0,
    retry: false
  })

  /**
   * The engine's download facts, under the same keys and on the same poll as the Downloads screen,
   * so both share one cache. Without this the chapter rows only knew the catalogue's
   * `isDownloaded`, which does not change until the list is refetched — queueing a chapter left the
   * row looking untouched.
   */
  const downloads = useQuery({
    queryKey: ['downloads'],
    queryFn: () => api.downloadsStatus(),
    refetchInterval: (query) =>
      downloadsPollInterval(query.state.data?.ok ? query.state.data.data.state : undefined)
  })
  const storedDownloads = useQuery({
    queryKey: ['downloads', 'stored'],
    queryFn: () => api.downloadsDownloaded(),
    refetchInterval: 5000
  })
  /** Chapter id → its live download state, queue first (newest fact), then stored files. */
  const downloadByChapter = useMemo(() => {
    const map = new Map<number, { state: DownloadChapterState; progress: number | null }>()
    for (const chapter of storedDownloads.data?.ok ? storedDownloads.data.data.chapters : []) {
      map.set(chapter.id, { state: 'downloaded', progress: null })
    }
    for (const item of downloads.data?.ok ? downloads.data.data.queue : []) {
      map.set(item.chapter.id, {
        state: chapterDownloadState(item.chapter.isDownloaded, item.state),
        progress: item.state === 'DOWNLOADING' ? Math.round(item.progress) : null
      })
    }
    return map
  }, [downloads.data, storedDownloads.data])

  const view = details.data
  const ok = view?.ok === true
  // D-17: the gate follows the saved setting the setup wizard wrote. NSFW is locked only when
  // adult content is off; MIXED stays visible with its badge.
  const adultLocked =
    ok && view?.data.manga.source?.contentWarning === 'NSFW' && !showAdultContent

  const engine = useEngineStatus()
  const engineReady = engine?.status === 'ready'
  const engineBooting =
    engine !== null && engine.status !== 'ready' && engine.status !== 'failed'
  // Still booting is not a failure: the fetch comes back `engine_unavailable` in milliseconds
  // while the JVM is warming up, and the old screen turned that into an error instantly.
  const warming = !ok && !details.isError && (details.isLoading || engineBooting)
  const waitBudget = engineReady ? SCREEN_LOAD_TIMEOUT_MS : ENGINE_BOOT_TIMEOUT_MS

  const queryClient = useQueryClient()

  /**
   * Retry asks the live list first. The extension behind this title may have been reinstalled —
   * or another one removed — since the failure, and a request for a source the engine no longer
   * has can only answer the same way. A removed source does not get this button at all.
   */
  const retry = useCallback(async () => {
    await queryClient.fetchQuery({
      queryKey: ['browse', 'sources'],
      queryFn: () => api.discoverySources(),
      staleTime: 0
    })
    await details.refetch()
  }, [queryClient, api, details])

  /**
   * The same back affordance on every state of this screen: a title that failed to load, or whose
   * source is gone, must not be a dead end (FR-NAV-04).
   */
  const back = (
    <button
      type="button"
      data-testid="details-back"
      onClick={() => {
        // Owner, 2026-11-15: Back returns to the page this title was opened from — in practice
        // Discover, on the tab it was left on — and never to an entry that walks in a circle
        // (details → reader → details). `navigate(-1)` alone is history roulette.
        const origin = (location.state as { from?: string } | null)?.from
        navigate(backDestination(origin, location.pathname))
      }}
      className="-ml-2 inline-flex cursor-pointer items-center gap-0.5 rounded-pill py-1 pl-1 pr-3 text-sm font-medium text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      Back
    </button>
  )

  const wasReady = useRef(engineReady)
  useEffect(() => {
    if (engineReady && !wasReady.current && !ok) void details.refetch()
    wasReady.current = engineReady
  }, [engineReady, ok, details])

  /**
   * The Reader writes progress outside this screen, so a return visit re-reads it before the
   * button and the chapter rows are painted (FR-RDR-24/25, FR-DET-03). `mergeReading` keeps
   * whatever this session already knows, so a late refresh cannot rewind the page.
   */
  useEffect(() => {
    void refreshReading()
  }, [refreshReading])

  // A title can carry hundreds of chapters, so the way back up sits behind the same 400 px
  // threshold as Browse and the extension catalogue.
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLUListElement | null>(null)
  const { visible: showBackToTop, handleScroll } = useBackToTop()

  /**
   * A jump is a scroll, not a filter: the reader asked to *see* chapter 240, so the full list stays
   * and the row is centred and ringed for a couple of seconds.
   *
   * The scroll is set directly rather than via `scrollIntoView`, for a reason the measurement
   * caught: rows above the target leave `content-visibility` as they come into view, and that
   * relayout cancels a smooth scroll before it starts (the list stayed at scrollTop 0 for half a
   * second and the reader saw nothing move). Assigning `scrollTop` lands immediately, and one
   * animation frame later the position is recomputed, so a row that rendered taller or shorter
   * than its intrinsic size still ends up centred.
   */
  useEffect(() => {
    if (jumpFlash === null) return
    const row = listRef.current?.querySelector<HTMLElement>(`[data-chapter-id="${jumpFlash}"]`)
    if (row === undefined || row === null) return

    let box: HTMLElement | null = row.parentElement
    while (
      box !== null &&
      !(
        /(auto|scroll)/.test(getComputedStyle(box).overflowY) &&
        box.scrollHeight > box.clientHeight
      )
    ) {
      box = box.parentElement
    }

    const place = (): void => {
      if (box === null) return
      const top =
        row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
      box.scrollTop = Math.max(0, top - (box.clientHeight - row.offsetHeight) / 2)
    }

    place()
    const frame = requestAnimationFrame(place)
    const timer = window.setTimeout(() => setJumpFlash(null), 2400)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [jumpFlash])

  if (warming) {
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Manga" leading={back} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-4xl px-6 py-6">
            <TimeoutBoundary
              waiting
              skeleton={<DetailsSkeleton />}
              timeoutMs={waitBudget}
              onRetry={() => void retry()}
              timeoutTitle={
                engineReady ? 'This is taking longer than usual' : 'YomuVerse is still starting up'
              }
              timeoutMessage={
                engineReady
                  ? 'The site didn’t answer in time. Check your connection and try again.'
                  : 'This usually takes a few seconds. Try again.'
              }
            >
              {null}
            </TimeoutBoundary>
          </div>
        </div>
      </div>
    )
  }

  if (details.isError || (!ok && !adultLocked)) {
    // The title is intact; the extension that supplied it is not. That deserves its own sentence
    // instead of "the engine didn't understand that request", and it has two honest exits.
    const removed = view?.ok === false && view.error.kind === 'source_unavailable'
    const missing = view?.ok === false && view.error.kind === 'not_found'
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Manga" leading={back} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {missing ? (
            <ErrorState
              title="This title isn’t available anymore"
              message="The site doesn’t list it now. Try another title or source."
              actionLabel="Open Browse"
              actionTo="/browse"
            />
          ) : removed ? (
            <ErrorState
              title="This title’s source is gone"
              message="Its extension was removed. Reinstall it from Extensions, or open a title from another source."
              actionLabel="Choose another source"
              actionTo="/browse"
              secondaryActionLabel="Open Extensions"
              secondaryActionTo="/extensions"
            />
          ) : (
            <ErrorState
              cause={details.error ?? (view?.ok === false ? view.error.message : undefined)}
              onRetry={() => void retry()}
            />
          )}
        </div>
      </div>
    )
  }

  if (!ok) {
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Manga" leading={back} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <ErrorState
            title="This title isn’t available anymore"
            message="The site doesn’t list it now. Try another title or source."
            actionLabel="Open Browse"
            actionTo="/browse"
          />
        </div>
      </div>
    )
  }

  const manga = view.data.manga
  const chapters = view.data.chapters
  const warning = manga.source?.contentWarning ?? 'SAFE'
  const showBadge = needsWarningBadge(warning)

  const orderedChapters = sortChapters(chapters, chapterSort)

  /**
   * FR-RDR-24/25 + FR-RDR-49: the title-level button follows the saved position — Read /
   * Continue Ch N / Continue Ch N+1 / Read again — through the same shared state the Library
   * continue row and Recent use. Reading order is oldest-first, deliberately independent of the
   * list's sort toggle.
   */
  const sourceId = manga.source?.id ?? ''
  const favouriteKeyForManga = favouriteKey(sourceId, mangaId)
  const isFavourite = favourites.keys.has(favouriteKeyForManga)
  const action = readButtonState(chapters, reading, sourceId, mangaId, incognito)
  function openChapter(chapter: DiscoveryChapter): void {
    navigate(`/read/${mangaId}?chapter=${chapter.id}`, {
      state: {
        mangaTitle: manga.title,
        chapterName: chapter.name,
        sourceId,
        chapterNumber: chapter.chapterNumber,
        // FR-RDR-41: Details carries the genres so the first view can match the title.
        genres: manga.genre,
        // FR-REC: display info saved with the progress so Recent renders rows without a lookup.
        coverPath: manga.thumbnailUrl,
        sourceName: manga.source?.displayName ?? manga.source?.name,
        // FR-RDR-15: the end-of-chapter card names the next chapter without another fetch.
        chapters: chapters.map((entry) => ({
          id: entry.id,
          number: entry.chapterNumber,
          name: entry.name
        }))
      }
    })
  }
  /** Refresh the two download facts so the row flips to Queued without a reload. */
  async function refreshDownloads(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['downloads'] }),
      queryClient.invalidateQueries({ queryKey: ['downloads', 'stored'] })
    ])
  }

  async function queueDownload(chapterId: number, name: string): Promise<void> {
    const result = await window.api.downloadsEnqueue(chapterId)
    if (result.ok) {
      notifyTourAction(TOUR_ACTION_STEPS.chapterDownloaded)
      toast.success('Queued for download', name)
      await refreshDownloads()
    } else toast.error('Could not queue that chapter', result.error.message)
  }

  /**
   * The per-chapter actions behind the row's button and its menu. All of them go through the same
   * helpers the Downloads page uses (`@/features/downloads/downloadScope`), so a pause here and a
   * pause there mean exactly one thing: the chapter leaves the engine's queue and is remembered as
   * paused for this title. The downloader switch is global, so nothing here touches it.
   */
  async function pauseOne(chapterId: number, name: string): Promise<void> {
    const result = await pauseChapter(window.api, mangaId, chapterId)
    if (!result.ok) {
      toast.error('Could not pause that chapter', result.message ?? '')
      return
    }
    toast.info('Paused', `${name} is out of the queue until you resume it.`)
    await refreshDownloads()
  }

  async function resumeOne(chapterId: number, name: string): Promise<void> {
    const result = await resumeChapter(window.api, mangaId, chapterId)
    if (!result.ok) {
      toast.error('Could not resume that chapter', result.message ?? '')
      return
    }
    toast.success('Resumed', `${name} is back in the queue.`)
    await refreshDownloads()
  }

  async function queueFirstOne(chapterId: number, name: string): Promise<void> {
    const result = await queueChapterFirst(window.api, chapterId)
    if (!result.ok) {
      toast.error('Could not move that chapter', result.message ?? '')
      return
    }
    toast.success('Moved to the front', `${name} downloads next.`)
    await refreshDownloads()
  }

  /** Leaving the queue is reversible, so it offers Undo instead of a confirmation. */
  async function removeFromQueue(chapterId: number, name: string): Promise<void> {
    const result = await window.api.downloadsDequeue(chapterId)
    if (!result.ok) {
      toast.error('Could not remove that chapter', result.error.message)
      return
    }
    await refreshDownloads()
    toast.info('Removed from the queue', `${name} will not download.`, {
      label: 'Undo',
      run: () => {
        void (async () => {
          const back = await window.api.downloadsEnqueue(chapterId)
          if (!back.ok) {
            toast.error('Could not put it back', back.error.message)
            return
          }
          await refreshDownloads()
        })()
      }
    })
  }

  async function retryOne(chapterId: number, name: string): Promise<void> {
    const result = await retryDownload(window.api, chapterId)
    if (!result.ok) {
      toast.error('Could not retry that chapter', result.message)
      return
    }
    toast.success('Retrying', name)
    await refreshDownloads()
  }

  /** Permanent: the stored files go, so the caller confirms first. */
  async function deleteDownload(chapterId: number, name: string): Promise<void> {
    const result = await window.api.downloadsDeleteFile(chapterId)
    if (!result.ok) {
      toast.error('Could not delete that chapter', result.error.message)
      return
    }
    toast.success('Download deleted', name)
    await refreshDownloads()
  }

  /** FR-DL-02: the next five unread chapters in reading order, queued as one batch. */
  async function queueNextUnread(): Promise<void> {
    const candidates = sortChapters(chapters, 'asc').map((chapter) => ({
      id: chapter.id,
      isRead: chapter.isRead || isChapterFinished(reading, sourceId, mangaId, chapter.id)
    }))
    const picked = nextUnread(candidates, 5)
    if (picked.length === 0) {
      toast.info('Every chapter here is read', 'There is nothing unread left to queue.')
      return
    }
    const result = await window.api.downloadsEnqueueMany(picked.map((row) => row.id))
    if (result.ok) {
      toast.success(
        `Queued ${result.data.queued} ${result.data.queued === 1 ? 'chapter' : 'chapters'}`,
        'Follow the queue on Downloads.'
      )
      await refreshDownloads()
    } else {
      toast.error('Could not queue those chapters', result.error.message)
    }
  }

  /**
   * Owner ask: queue the chooser's selection. "All" of a long series is several batches of at most
   * DOWNLOAD_BATCH_LIMIT (FR-DL-02), never one giant call; a refusal stops the run and is named.
   */
  async function queuePicked(ids: number[]): Promise<void> {
    if (ids.length === 0 || queuing) return
    setQueuing(true)
    try {
      let queued = 0
      for (const batch of batchIds(ids, DOWNLOAD_BATCH_LIMIT)) {
        const result = await window.api.downloadsEnqueueMany(batch)
        if (result.ok) queued += result.data.queued
        else {
          toast.error('Could not queue those chapters', result.error.message)
          break
        }
      }
      if (queued > 0) {
        toast.success(
          `Queued ${queued} ${queued === 1 ? 'chapter' : 'chapters'}`,
          'Follow the queue on Downloads.'
        )
        await refreshDownloads()
      }
      setDownloadPickerOpen(false)
    } finally {
      setQueuing(false)
    }
  }

  /**
   * FR-DET-11: the rows carry what the filter needs, computed once. `read` is the same answer the
   * dimmed row already used — engine flag or the local finished entry. `download` is the live
   * engine state, so a chapter queued a moment ago reads Queued here, not "untouched".
   */
  const chapterRows = orderedChapters.map((chapter) => {
    const live = downloadByChapter.get(chapter.id)
    const liveState: DownloadChapterState =
      live?.state ?? (chapter.isDownloaded ? 'downloaded' : 'available')
    // A chapter this title paused is out of the engine's queue, so the queue alone would call it
    // "available" and the row would invite a download that is already recorded as paused.
    const download: DownloadChapterState =
      liveState === 'available' && pausedChapters(mangaId).includes(chapter.id)
        ? 'paused'
        : liveState
    return {
      // A chapter the queue has already stored counts as downloaded before the catalogue is
      // refetched, so the Downloaded filter and its count agree with the row's own badge.
      chapter:
        download === 'downloaded' && !chapter.isDownloaded
          ? { ...chapter, isDownloaded: true }
          : chapter,
      read: chapter.isRead || isChapterFinished(reading, sourceId, mangaId, chapter.id),
      download,
      downloadProgress: live?.progress ?? null
    }
  })
  const visibleRows = filterChapterRows(chapterRows, chapterFilter)
  const unreadCount = filterCount(chapterRows, 'unread')
  const downloadedCount = filterCount(chapterRows, 'downloaded')
  const latestChapterId = latestChapterOf(chapters)?.id ?? null
  /**
   * How many chapters precede each row in reading order — computed once for the whole list.
   * Asking `previousChapters` inside the map would re-sort 1,500 chapters per row.
   */
  const previousCountById = new Map<number, number>(
    sortChapters(chapters, 'asc').map((chapter, index) => [chapter.id, index])
  )

  function jumpToChapter(raw: string): void {
    const target = findChapterByNumber(chapters, raw)
    if (target === null) {
      toast.info(
        'No chapter with that number',
        'Type a chapter number — 12, or 12.5 for a bonus chapter.'
      )
      return
    }
    // The jump must land even when the current filter hides the row; showing the list is the
    // honest answer to "where is chapter 240", and the chips make the switch visible.
    if (!visibleRows.some((row) => row.chapter.id === target.id)) setChapterFilter('all')
    setJumpValue('')
    setJumpFlash(target.id)
  }

  /**
   * "Mark previous as read" is one write, not one per chapter: the history is a single value, and
   * an undo has to restore exactly what was there before. Marks are explicit clicks, so a failure
   * to persist is only ever the settings write — the toast is where that would show.
   */
  function markPrevious(target: DiscoveryChapter): void {
    const previous = previousChapters(chapters, target.id)
    const result = markChaptersRead(reading, { sourceId, mangaId, chapters: previous })
    if (result.marked === 0 && result.skipped === 0) {
      toast.info('Nothing to mark', `Every chapter before ${target.name} is already read.`)
      return
    }
    const before = reading
    void replaceReading(result.state)
    toast.success(
      result.marked === 1 ? '1 chapter marked read' : `${result.marked} chapters marked read`,
      result.skipped > 0
        ? `${result.skipped} older chapters stay unread — the history keeps the newest ${MAX_CHAPTERS}.`
        : `Everything before ${target.name}.`,
      { label: 'Undo', run: () => void replaceReading(before) }
    )
  }

  /**
   * The kebab menu's rows, chosen from the chapter's own download state: a menu that offered
   * "Pause" on a chapter nobody queued would be a list of guesses. The mark-previous row is always
   * last because it is about reading, not downloading.
   */
  function chapterMenuItems(
    chapter: DiscoveryChapter,
    download: DownloadChapterState,
    previousCount: number
  ): readonly RowActionItem[] {
    const items: RowActionItem[] = []
    const id = chapter.id
    const name = chapter.name
    if (download === 'available') {
      items.push({ id: 'download', label: 'Download for offline', onSelect: () => void queueDownload(id, name) })
    }
    if (download === 'queued' || download === 'downloading') {
      items.push({
        id: 'pause',
        label: 'Pause this download',
        hint: 'It leaves the queue and keeps a Paused row until you resume it.',
        onSelect: () => void pauseOne(id, name)
      })
    }
    if (download === 'queued') {
      items.push({
        id: 'queue-first',
        label: 'Move to the front',
        hint: 'Downloads next, ahead of the rest of the queue.',
        onSelect: () => void queueFirstOne(id, name)
      })
      items.push({
        id: 'remove',
        label: 'Remove from the queue',
        hint: 'Undo puts it back.',
        onSelect: () => void removeFromQueue(id, name)
      })
    }
    if (download === 'paused') {
      items.push({
        id: 'resume',
        label: 'Resume download',
        hint: 'Back to the end of the queue.',
        onSelect: () => void resumeOne(id, name)
      })
    }
    if (download === 'failed') {
      items.push({
        id: 'retry',
        label: 'Retry download',
        onSelect: () => void retryOne(id, name)
      })
      items.push({
        id: 'remove',
        label: 'Remove from the queue',
        hint: 'Undo puts it back.',
        onSelect: () => void removeFromQueue(id, name)
      })
    }
    if (download === 'downloaded') {
      items.push({
        id: 'delete-download',
        label: 'Delete download',
        hint: 'Removes the stored files from this device. This cannot be undone.',
        danger: true,
        onSelect: () => setConfirmDelete({ id, name })
      })
    }
    items.push({
      id: 'mark-previous',
      label: 'Mark previous as read',
      hint:
        previousCount === 0
          ? 'This is the first chapter.'
          : previousCount === 1
            ? '1 chapter before this one.'
            : `${previousCount} chapters before this one.`,
      unavailable: previousCount === 0,
      onSelect: () => markPrevious(chapter)
    })
    return items
  }

  const gaps = missingChapterRanges(chapters)
  // The engine has no "last update" field, so the newest chapter date is the honest answer.
  const updatedAt = chapters.reduce<number | null>(
    (latest, chapter) =>
      chapter.uploadDate !== null && (latest === null || chapter.uploadDate > latest)
        ? chapter.uploadDate
        : latest,
    null
  )
  const statusLabel =
    manga.status === 'UNKNOWN'
      ? 'Unknown'
      : manga.status
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/^./, (first) => first.toUpperCase())
  const sourceLabel = manga.source
    ? (() => {
        const name = manga.source.displayName || manga.source.name
        const lang = manga.source.lang.toUpperCase()
        // Many sources already carry their language ("Asura Scans (EN)"); repeating it reads like
        // a bug. Only add it when the name says nothing about it.
        return name.toUpperCase().includes(lang) ? name : `${name} · ${lang}`
      })()
    : ''
  // The SOURCE row offers the source's own website when the extension declared one that is safe
  // to open (NFR-07). No usable home page means no link: the row stays text plus Browse.
  const sourceSiteUrl = externalSiteUrl(manga.source?.homeUrl)
  // Asura runs the stat block and the alt-title list into the description; split them out so the
  // synopsis can be read as a synopsis.
  const parsedDescription = parseSourceDescription(manga.description ?? '')


  return (
    <div className="flex h-full flex-col">
      <TopBar title={manga.title} leading={back} />

      <div className="relative min-h-0 flex-1">
        {/* Ambient light from the cover. Skipped while the 18+ gate is covering the title,
            so a hidden cover cannot announce its colours. */}
        {!adultLocked && <CoverGlow src={manga.thumbnailUrl} title={manga.title} />}
        <div ref={scrollRef} onScroll={handleScroll} className="relative h-full overflow-y-auto">
          <div className="mx-auto w-full max-w-4xl px-6 py-6">
            {view?.ok === true && view.data.cached === true && (
              <div
                role="status"
                data-testid="details-offline-notice"
                className="mb-4 rounded-card border border-border/70 bg-surface/70 px-3 py-2 text-xs text-text-muted"
              >
                Offline — showing saved details.
              </div>
            )}
            {adultLocked && (
              <div role="alert" className="mb-6 rounded-card border border-warning/50 bg-warning/10 px-4 py-3 text-sm text-warning">
                <p className="font-medium">18+ content is hidden.</p>
                <p className="mt-1 text-warning/80">
                  Turn on “Show adult content” in Setup or Settings to see this title.
                </p>
              </div>
            )}

            <div className="flex flex-col gap-8 md:flex-row md:gap-10">
              <div className="shrink-0">
                <MangaCover
                  src={manga.thumbnailUrl}
                  title={manga.title}
                  icon
                  className="aspect-[2/3] w-44 rounded-xl bg-surface text-4xl md:w-60"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-semibold tracking-tight text-balance text-text">
                  {manga.title}
                </h1>

                <div className="mt-3 flex flex-wrap gap-2">
                  {showBadge && (
                    <span
                      className="chip border-warning/40 px-2 py-0.5 text-[11px] text-warning"
                      title={warning === 'NSFW' ? '18+' : 'Mixed'}
                    >
                      {warning === 'NSFW' ? '18+' : 'Mixed'}
                    </span>
                  )}
                </div>

                <p
                  className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-muted"
                  data-testid="details-meta"
                >
                  <span data-testid="details-status">{statusLabel}</span>
                  {updatedAt !== null && (
                    <>
                      <span aria-hidden="true" className="text-text-subtle">
                        ·
                      </span>
                      <span data-testid="details-updated">
                        Updated {UPDATED_FORMAT.format(updatedAt)}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-text-subtle">
                    ·
                  </span>
                  <span>{chapters.length} ch</span>
                </p>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {manga.source ? (
                    <>
                      {sourceSiteUrl !== null ? (
                        <a
                          // NFR-07: registered target=_blank passes the window-open handler, which
                          // opens http(s) links in the system browser. rel=noreferrer so the site
                          // does not learn where its visitor came from.
                          href={sourceSiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          data-testid="details-website"
                          className="inline-flex max-w-full cursor-pointer items-center gap-1 truncate text-accent underline-offset-2 hover:underline"
                          title={`Open ${sourceSiteUrl} in your browser`}
                        >
                          {sourceLabel}
                          <ExternalLink
                            size={12}
                            aria-hidden="true"
                            className="shrink-0 text-text-subtle"
                          />
                        </a>
                      ) : (
                        <span className="truncate text-text-muted">{sourceLabel}</span>
                      )}
                      <span aria-hidden="true" className="text-text-subtle">
                        ·
                      </span>
                      <button
                        type="button"
                        data-testid="details-source"
                        // Same source, same list: hand Browse the id it already knows how to
                        // restore, instead of making the reader find it again.
                        onClick={() => {
                          setBrowseSource(manga.source?.id ?? '')
                          navigate('/browse')
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-text-muted underline-offset-2 hover:text-accent hover:underline"
                        title={`Browse ${manga.source.displayName || manga.source.name} in YomuVerse`}
                      >
                        <LibraryBig size={13} aria-hidden="true" />
                        Browse
                      </button>
                    </>
                  ) : (
                    <span className="text-text-muted">Source missing</span>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5" data-testid="details-genres">
                  {manga.genre.length > 0 ? (
                    manga.genre.map((genre) => (
                      <span
                        key={genre}
                        className="chip px-2 py-0.5 text-[11px] text-text-muted/85 transition-colors hover:text-text"
                      >
                        {genre}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-text-muted">No genres listed</span>
                  )}
                </div>

                {/* Only the parts the source actually publishes. A missing rating is not a zero. */}
                {(parsedDescription.rating !== null ||
                  parsedDescription.rank !== null ||
                  parsedDescription.bookmarks !== null) && (
                  <div
                    className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted"
                    data-testid="details-stats"
                  >
                    {parsedDescription.rating !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Star className="size-3 text-accent" aria-hidden="true" />
                        {parsedDescription.rating}
                      </span>
                    )}
                    {parsedDescription.rank !== null && (
                      <span>Rank #{parsedDescription.rank}</span>
                    )}
                    {parsedDescription.bookmarks !== null && (
                      <span>{parsedDescription.bookmarks} bookmarks</span>
                    )}
                  </div>
                )}

                {[manga.author, manga.artist].filter(Boolean).length > 0 && (
                  <p className="mt-2 text-sm text-text-muted" data-testid="details-credits">
                    {[manga.author, manga.artist].filter(Boolean).join(' · ')}
                  </p>
                )}

                <div className="mt-6 space-y-6 border-t border-white/5 pt-6">
                  {parsedDescription.synopsis !== '' && (
                    <DescriptionBlock text={parsedDescription.synopsis} />
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="details-read"
                      onClick={() => {
                        if (action.chapter) openChapter(action.chapter)
                        else navigate(`/read/${mangaId}`)
                      }}
                      className="btn-primary hit-target flex cursor-pointer items-center gap-2 rounded-card px-5 py-2.5 text-sm font-semibold"
                    >
                      <Play className="size-4" aria-hidden="true" /> {action.label}
                    </button>
                    <button
                      type="button"
                      data-testid="details-favourite"
                      aria-pressed={isFavourite}
                      aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                      title={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                      onClick={() => void favourites.toggle(favouriteKeyForManga, manga.title)}
                      className={`hit-target flex size-10 cursor-pointer items-center justify-center rounded-card border transition-colors ${
                        isFavourite
                          ? 'border-accent/60 bg-accent/15 text-accent'
                          : 'border-border text-text-muted hover:text-text'
                      }`}
                    >
                      <Heart
                        className={`size-4 ${isFavourite ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    <LibraryToggle key={manga.id} manga={manga} />
                    {manga.source ? (
                      <button
                        type="button"
                        data-testid="details-migrate"
                        aria-label="Migrate source"
                        title="Migrate to another source"
                        onClick={() => setMigrateOpen(true)}
                        className="hit-target flex size-10 cursor-pointer items-center justify-center rounded-card border border-border text-text-muted transition-colors hover:text-text"
                      >
                        <ArrowRightLeft className="size-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>

                  {/* FR-LIB-14: file the title; the Library's tabs count what this writes. */}
                  <CategoryPicker key={`categories-${manga.id}`} manga={manga} />

                  <AltTitlesBlock titles={parsedDescription.altTitles} />
                </div>
              </div>
            </div>

            {/* Chapters ----------------------------------------------------------------- */}
            <section className="mt-10" aria-label="Chapters">
              <div className="sticky top-0 z-10 -mx-6 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/5 bg-bg/90 px-6 py-3 backdrop-blur">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-semibold">Chapters</h2>
                  <span className="text-xs text-text-subtle" data-testid="details-chapter-count">
                    {visibleRows.length === chapterRows.length
                      ? chapters.length
                      : `${visibleRows.length} of ${chapters.length}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* FR-DET-11: jump by number. Nearest chapter wins, so 240 finds 239.5. */}
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      jumpToChapter(jumpValue)
                    }}
                    className="flex items-center"
                  >
                    <input
                      value={jumpValue}
                      onChange={(event) => setJumpValue(event.target.value)}
                      inputMode="decimal"
                      placeholder="Go to ch."
                      aria-label="Jump to chapter number"
                      data-testid="details-chapter-jump"
                      className="h-7 w-24 rounded-pill border border-border bg-transparent px-3 text-xs text-text placeholder:text-text-subtle focus-visible:border-accent focus-visible:outline-none"
                    />
                  </form>

                  <div
                    role="group"
                    aria-label="Filter chapters"
                    data-testid="details-chapter-filters"
                    className="inline-flex items-center rounded-pill border border-border p-0.5"
                  >
                    {CHAPTER_FILTERS.map((filter) => {
                      const count =
                        filter === 'all'
                          ? chapterRows.length
                          : filter === 'unread'
                            ? unreadCount
                            : downloadedCount
                      return (
                        <button
                          key={filter}
                          type="button"
                          data-testid={`details-chapter-filter-${filter}`}
                          aria-pressed={chapterFilter === filter}
                          onClick={() => setChapterFilter(filter)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs transition-colors ${
                            chapterFilter === filter
                              ? 'bg-accent/15 text-accent'
                              : 'text-text-muted hover:text-text'
                          }`}
                        >
                          {chapterFilterLabel(filter)}
                          <span className="tabular-nums opacity-70">{count}</span>
                        </button>
                      )
                    })}
                  </div>

                  <button
                    type="button"
                    data-testid="details-download-next-unread"
                    onClick={() => void queueNextUnread()}
                    title="Queue the next five unread chapters for offline reading"
                    className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    Next 5 unread
                  </button>

                  <button
                    type="button"
                    data-testid="details-download-all"
                    onClick={() => setDownloadPickerOpen(true)}
                    title="Download all chapters, only unread, or pick which ones"
                    className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
                  >
                    <DownloadIcon className="size-3.5" aria-hidden="true" />
                    Download…
                  </button>

                  <button
                    type="button"
                    data-testid="details-chapter-sort"
                    onClick={() => setChapterSort(chapterSort === 'desc' ? 'asc' : 'desc')}
                    title={
                      chapterSort === 'desc'
                        ? 'Newest chapter first — switch to oldest first'
                        : 'Oldest chapter first — switch to newest first'
                    }
                    aria-label={chapterSort === 'desc' ? 'Sort oldest first' : 'Sort newest first'}
                    className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
                  >
                    {chapterSort === 'desc' ? (
                      <ArrowDownWideNarrow className="size-3.5" aria-hidden="true" />
                    ) : (
                      <ArrowUpNarrowWide className="size-3.5" aria-hidden="true" />
                    )}
                    {chapterSort === 'desc' ? 'Newest' : 'Oldest'}
                  </button>
                </div>
              </div>

              {gaps.length > 0 && (
                <p
                  className="mb-3 rounded-card border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning"
                  data-testid="details-missing-chapters"
                >
                  The source does not list {gaps.length === 1 ? 'chapter' : 'chapters'}{' '}
                  {gaps.map(formatChapterGap).join(', ')}.
                </p>
              )}

              {chapters.length === 0 ? (
                <p className="rounded-card border border-dashed border-border px-4 py-6 text-sm text-text-muted">
                  No chapters available yet.
                </p>
              ) : null}

              {/* A filter that hides everything is not a missing title: say so and offer the way
                  back, instead of a blank gap under a count that still reads "0 of 349". */}
              {chapterRows.length > 0 && visibleRows.length === 0 ? (
                <div
                  data-testid="details-chapter-filter-empty"
                  className="mt-1 flex flex-wrap items-center gap-3 rounded-card border border-dashed border-border px-4 py-6 text-sm text-text-muted"
                >
                  <span>
                    {chapterFilter === 'unread'
                      ? 'Every chapter here is read.'
                      : 'No downloaded chapters yet.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setChapterFilter('all')}
                    className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    Show all chapters
                  </button>
                </div>
              ) : null}

              <ul ref={listRef} className="mt-1 space-y-1">
                {visibleRows.map(({ chapter, download, downloadProgress, read }) => {
                  const progress = restoreProgress(reading, sourceId, mangaId, chapter.id)
                  const previousCount = previousCountById.get(chapter.id) ?? 0
                  return (
                  <li
                    key={chapter.id}
                    data-testid={`details-chapter-${chapter.id}`}
                    data-chapter-id={chapter.id}
                    // FR-DET-04 allows a 1,500-chapter list. The DOM stays (search, selection and
                    // find-in-page still see every row) but offscreen rows skip layout and paint,
                    // which is what makes the scroll smooth.
                    //
                    // 38px is the row's *content* height — title line plus meta line. The hint is a
                    // content-box size and Chromium adds the 12px padding on each side, so anything
                    // larger makes a skipped row taller than a rendered one (68px measured 92px
                    // against 62px, and the list slid under the pointer on every scroll). `auto`
                    // keeps the browser's remembered size once a row has actually been laid out.
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 38px' }}
                    className={`group relative flex items-center justify-between gap-3 rounded-card bg-surface-raised px-3 py-3 transition-colors hover:bg-hover-tint ${jumpFlash === chapter.id ? 'ring-2 ring-accent' : ''}`}
                    // The kebab is the visible affordance; a right-click on the row opens the same
                    // menu, which is what the Library and Downloads rows do. Shift+F10 / the Menu
                    // key do it from the keyboard, on the row button the user already focused.
                    onContextMenu={(event) => {
                      event.preventDefault()
                      setMenuChapter(chapter.id)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
                        event.preventDefault()
                        setMenuChapter(chapter.id)
                      }
                    }}
                  >
                    {/* The whole row reads; the visible button stays as the obvious affordance. */}
                    <button
                      type="button"
                      aria-label={`Read ${chapter.name}`}
                      onClick={() => openChapter(chapter)}
                      className="absolute inset-0 cursor-pointer rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    />
                    <div className="pointer-events-none relative min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium" title={chapter.name}>
                          {chapter.name}
                        </p>
                        {chapter.isBookmarked ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-text-muted">Bookmark</span>
                        ) : null}
                        {latestChapterId === chapter.id &&
                        isNewChapter({ isRead: read, uploadDate: chapter.uploadDate }) ? (
                          <span
                            data-testid={`details-chapter-new-${chapter.id}`}
                            className="chip bg-danger px-2 py-0.5 text-[11px] font-semibold text-white"
                          >
                            New
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {chapter.chapterNumber != null ? `Chapter ${chapter.chapterNumber}` : ''}
                        {progress !== null
                          ? ` · Page ${progress.pageIndex} / ${progress.totalPages}`
                          : ''}
                        {progress === null && chapter.uploadDate != null
                          ? ` · ${UPDATED_FORMAT.format(chapter.uploadDate)}`
                          : ''}
                        {progress === null && chapter.pageCount > 0
                          ? ` · ${chapter.pageCount} pages`
                          : ''}
                      </p>
                    </div>
                    {download === 'available' ? (
                      <button
                        type="button"
                        data-testid={`details-chapter-download-${chapter.id}`}
                        data-tour="chapter-download"
                        aria-label={`Download ${chapter.name}`}
                        title="Download for offline reading"
                        onClick={() => void queueDownload(chapter.id, chapter.name)}
                        className="relative shrink-0 cursor-pointer rounded-pill border border-border p-1.5 text-text-muted transition-colors hover:border-accent hover:text-accent"
                      >
                        <DownloadIcon className="size-4" aria-hidden="true" />
                      </button>
                    ) : download === 'queued' || download === 'downloading' ? (
                      // Owner (2026-12-02): the control follows the state — a queued or in-flight
                      // chapter offers Pause instead of a second download. The engine has one
                      // global switch, so this pauses *this chapter* by taking it out of the queue.
                      <button
                        type="button"
                        data-testid={`details-chapter-pause-${chapter.id}`}
                        aria-label={`Pause ${chapter.name}`}
                        title={
                          download === 'downloading'
                            ? 'Downloading — pause this chapter'
                            : 'Queued — pause this chapter'
                        }
                        onClick={() => void pauseOne(chapter.id, chapter.name)}
                        className="relative shrink-0 cursor-pointer rounded-pill border border-border p-1.5 text-text-muted transition-colors hover:border-accent hover:text-accent"
                      >
                        <Pause className="size-4" aria-hidden="true" />
                      </button>
                    ) : download === 'paused' ? (
                      <button
                        type="button"
                        data-testid={`details-chapter-resume-${chapter.id}`}
                        aria-label={`Resume ${chapter.name}`}
                        title="Paused — resume this download"
                        onClick={() => void resumeOne(chapter.id, chapter.name)}
                        className="relative shrink-0 cursor-pointer rounded-pill border border-accent/60 p-1.5 text-accent transition-colors hover:bg-accent/10"
                      >
                        <Play className="size-4" aria-hidden="true" />
                      </button>
                    ) : (
                      // Stored (check) and failed (warning) are facts, not buttons: the action
                      // lives in the menu, where it can say what it will do.
                      <span
                        data-testid={`details-chapter-state-${chapter.id}`}
                        className="relative shrink-0"
                      >
                        <DownloadStateIcon state={download} percent={downloadProgress} />
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid={`details-chapter-read-${chapter.id}`}
                      onClick={() => openChapter(chapter)}
                      className="relative shrink-0 cursor-pointer rounded-pill border border-accent/60 px-3 py-1 text-xs text-accent transition-colors hover:bg-accent/10"
                    >
                      Read
                    </button>
                    <RowActionsMenu
                      label={chapter.name}
                      items={chapterMenuItems(chapter, download, previousCount)}
                      open={menuChapter === chapter.id}
                      onOpenChange={(open) => setMenuChapter(open ? chapter.id : null)}
                      buttonTestId={`details-chapter-menu-${chapter.id}`}
                      itemTestIdPrefix={`details-chapter-action-${chapter.id}`}
                    />
                  </li>
                  )
                })}
              </ul>
            </section>
          </div>
        </div>

        <BackToTop
          testid="details-back-to-top"
          visible={showBackToTop}
          onBack={() => scrollToTop(scrollRef.current)}
        />

        <DownloadPicker
          rows={chapterRows.map((row) => ({
            id: row.chapter.id,
            name: row.chapter.name,
            isRead: row.read
          }))}
          open={downloadPickerOpen}
          busy={queuing}
          onClose={() => setDownloadPickerOpen(false)}
          onQueue={(ids) => void queuePicked(ids)}
        />

        {migrateOpen ? (
          <MigrateDialog
            open
            onOpenChange={setMigrateOpen}
            details={view.data}
            onMigrated={() => {
              void queryClient.invalidateQueries({ queryKey: ['details'] })
              void queryClient.invalidateQueries({ queryKey: ['library'] })
            }}
          />
        ) : null}

        <ConfirmDialog
          open={confirmDelete !== null}
          title="Delete this downloaded chapter?"
          description={
            confirmDelete === null
              ? undefined
              : `${confirmDelete.name} will be removed from this device. This cannot be undone.`
          }
          confirmLabel="Delete"
          destructive
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const target = confirmDelete
            setConfirmDelete(null)
            if (target !== null) void deleteDownload(target.id, target.name)
          }}
        />
      </div>
    </div>
  )
}