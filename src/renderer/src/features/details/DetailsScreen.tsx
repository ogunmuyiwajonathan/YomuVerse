import { useCallback, useEffect, useRef, useState } from 'react'
import type { UIEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { ArrowDownWideNarrow, ArrowUp, ArrowUpNarrowWide, ChevronLeft, ExternalLink, LibraryBig, Play, Star } from 'lucide-react'

import { ENGINE_BOOT_TIMEOUT_MS, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import {
  externalSiteUrl,
  formatChapterGap,
  missingChapterRanges,
  needsWarningBadge,
  sortChapters,
  type DiscoveryChapter
} from '@shared/discovery'
import { isChapterFinished, restoreProgress } from '@shared/reading'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { TopBar } from '@/components/TopBar'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useSettings } from '@/store/settings'
import { useViewPref } from '@/lib/useViewPref'
import { shouldShowBackToTop } from '@/lib/backToTop'
import { backTarget } from '@/lib/nav'
import { parseSourceDescription } from '@/lib/parseSourceDescription'
import { AltTitlesBlock } from './AltTitlesBlock'
import { CoverGlow } from './CoverGlow'
import { DescriptionBlock } from './DescriptionBlock'
import { DetailsSkeleton } from './DetailsSkeleton'
import { readButtonState } from '@shared/readButton'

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
  const [chapterSort, setChapterSort] = useViewPref('detailsChapterSort')
  const [, setBrowseSource] = useViewPref('browseSource')

  const details = useQuery({
    queryKey: ['details', mangaId],
    queryFn: () => api.discoveryDetails(mangaId),
    enabled: Number.isFinite(mangaId) && mangaId > 0,
    retry: false
  })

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
        navigate(backTarget(origin, location.pathname))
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
  const [showBackToTop, setShowBackToTop] = useState(false)
  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const next = shouldShowBackToTop(event.currentTarget.scrollTop)
    setShowBackToTop((current) => (current === next ? current : next))
  }, [])
  function backToTop(): void {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scrollRef.current?.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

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
                  {manga.inLibrary ? (
                    <span className="chip px-2 py-0.5 text-[11px] text-accent">In library</span>
                  ) : null}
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

                  <div>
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
                  </div>

                  <AltTitlesBlock titles={parsedDescription.altTitles} />
                </div>
              </div>
            </div>

            {/* Chapters ----------------------------------------------------------------- */}
            <section className="mt-10" aria-label="Chapters">
              <div className="sticky top-0 z-10 -mx-6 flex items-center justify-between gap-2 border-b border-white/5 bg-bg/90 px-6 py-3 backdrop-blur">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-semibold">Chapters</h2>
                  <span className="text-xs text-text-subtle" data-testid="details-chapter-count">
                    {chapters.length}
                  </span>
                </div>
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

              <ul className="mt-1 space-y-1">
                {orderedChapters.map((chapter) => {
                  const progress = restoreProgress(reading, sourceId, mangaId, chapter.id)
                  const read =
                    chapter.isRead || isChapterFinished(reading, sourceId, mangaId, chapter.id)
                  return (
                  <li
                    key={chapter.id}
                    data-testid={`details-chapter-${chapter.id}`}
                    // FR-DET-04 allows a 1,500-chapter list. The DOM stays (search, selection and
                    // find-in-page still see every row) but offscreen rows skip layout and paint,
                    // which is what makes the scroll smooth; 68px is the row's steady height.
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 68px' }}
                    className={`group relative flex items-center justify-between gap-3 rounded-card bg-surface-raised px-3 py-3 transition-colors hover:bg-hover-tint ${read ? 'opacity-60' : ''}`}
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
                        {read ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-accent">Read</span>
                        ) : null}
                        {chapter.isBookmarked ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-text-muted">Bookmark</span>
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
                    <button
                      type="button"
                      data-testid={`details-chapter-read-${chapter.id}`}
                      onClick={() => openChapter(chapter)}
                      className="relative shrink-0 cursor-pointer rounded-pill border border-accent/60 px-3 py-1 text-xs text-accent transition-colors hover:bg-accent/10"
                    >
                      Read
                    </button>
                  </li>
                  )
                })}
              </ul>
            </section>
          </div>
        </div>

        <button
          type="button"
          data-testid="details-back-to-top"
          aria-label="Back to top"
          title="Back to top"
          aria-hidden={!showBackToTop}
          tabIndex={showBackToTop ? 0 : -1}
          onClick={backToTop}
          className={`absolute bottom-6 right-6 z-10 grid size-10 cursor-pointer place-items-center rounded-pill border border-border bg-surface-raised text-text-muted shadow-lg transition-all duration-200 hover:border-accent hover:text-text motion-reduce:transition-none ${
            showBackToTop ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
          }`}
        >
          <ArrowUp className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}