import { useCallback, useEffect, useRef, useState } from 'react'
import type { UIEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { ArrowDownWideNarrow, ArrowUp, ArrowUpNarrowWide, ChevronLeft, ExternalLink, LibraryBig, Play } from 'lucide-react'

import { ENGINE_BOOT_TIMEOUT_MS, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import {
  externalSiteUrl,
  formatChapterGap,
  missingChapterRanges,
  needsWarningBadge,
  sortChapters
} from '@shared/discovery'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { TopBar } from '@/components/TopBar'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useSettings } from '@/store/settings'
import { useViewPref } from '@/lib/useViewPref'
import { shouldShowBackToTop } from '@/lib/backToTop'
import { CoverGlow } from './CoverGlow'
import { DetailsSkeleton } from './DetailsSkeleton'

/** Stage 2: one title with its chapters (FR-DET-01..06). */
export function DetailsScreen() {
  const api = window.api
  const navigate = useNavigate()
  const location = useLocation()
  const { id } = useParams()
  const mangaId = Number(id)
  const showAdultContent = useSettings((state) => state.showAdultContent)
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
        // Return to where the reader came from. `navigate(-1)` alone loses the origin when
        // the entry was replaced (e.g. a sidebar jump in between).
        const origin = (location.state as { from?: string } | null)?.from
        if (origin) navigate(origin)
        else navigate(-1)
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
              timeoutTitle={engineReady ? 'This title didn’t load' : 'The engine is still starting'}
              timeoutMessage={
                engineReady
                  ? 'The source has not answered yet. Retry to ask again.'
                  : 'A cold start takes a while on this machine. Retry if it looks stuck.'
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
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Manga" leading={back} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {removed ? (
            <ErrorState
              title="This source is no longer installed"
              message="Reinstall its extension, or pick a title from another source."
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
            title="Title not found"
            message="That title is no longer available in the engine."
            onRetry={() => void retry()}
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

            <div className="flex flex-col md:flex-row gap-6">
              <div className="shrink-0">
                <MangaCover
                  src={manga.thumbnailUrl}
                  title={manga.title}
                  icon
                  className="aspect-[2/3] w-44 md:w-56 rounded-xl bg-surface text-4xl"
                />
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-xl font-semibold text-text">{manga.title}</h1>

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

                <dl className="mt-4 space-y-1.5 text-sm">
                  <div className="flex gap-3">
                    <dt className="w-20 shrink-0 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                      Status
                    </dt>
                    <dd className="min-w-0 text-text" data-testid="details-status">
                      {statusLabel}
                    </dd>
                  </div>
                  <div className="flex gap-3">
                    <dt className="w-20 shrink-0 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                      Updated
                    </dt>
                    <dd className="min-w-0 text-text-muted" data-testid="details-updated">
                      {updatedAt !== null ? new Date(updatedAt).toLocaleDateString() : 'No chapters yet'}
                    </dd>
                  </div>
                  <div className="flex gap-3">
                    <dt className="w-20 shrink-0 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                      Source
                    </dt>
                    <dd className="min-w-0">
                      {manga.source ? (
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {sourceSiteUrl !== null ? (
                            <a
                              // NFR-07: registered target=_blank passes the window-open handler,
                              // which opens http(s) links in the system browser. rel=noreferrer so
                              // the site does not learn where its visitor came from.
                              href={sourceSiteUrl}
                              target="_blank"
                              rel="noreferrer"
                              data-testid="details-website"
                              className="inline-flex cursor-pointer items-center gap-1 truncate text-accent underline-offset-2 hover:underline"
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
                        </span>
                      ) : (
                        <span className="text-text-muted">Source removed</span>
                      )}
                    </dd>
                  </div>
                  <div className="flex gap-3">
                    <dt className="w-20 shrink-0 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                      Genres
                    </dt>
                    <dd className="min-w-0" data-testid="details-genres">
                      {manga.genre.length > 0 ? (
                        <span className="flex flex-wrap gap-1.5">
                          {manga.genre.map((genre) => (
                            <span key={genre} className="chip px-2 py-0.5 text-[11px] text-text-muted">
                              {genre}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="text-text-muted">None listed</span>
                      )}
                    </dd>
                  </div>
                </dl>

                {[manga.author, manga.artist].filter(Boolean).length > 0 && (
                  <p className="mt-3 text-sm text-text-muted" data-testid="details-credits">
                    {[manga.author, manga.artist].filter(Boolean).join(' · ')}
                  </p>
                )}

                {manga.description && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-text-subtle">Description</p>
                    <p className="text-sm text-text">{manga.description}</p>
                  </div>
                )}

                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    data-testid="details-read"
                    onClick={() => navigate(`/read/${mangaId}`)}
                    className="btn-primary hit-target cursor-pointer flex items-center gap-2 rounded-px-4 px-5 py-2 text-sm font-semibold"
                  >
                    <Play className="size-4" aria-hidden="true" /> Read
                  </button>
                </div>
              </div>
            </div>

            {/* Chapters ----------------------------------------------------------------- */}
            <section className="mt-8" aria-label="Chapters">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <h2 className="text-sm font-semibold">Chapters</h2>
                  <span className="text-xs text-text-subtle" data-testid="details-chapter-count">
                    {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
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

              <ul className="space-y-1">
                {orderedChapters.map((chapter) => (
                  <li
                    key={chapter.id}
                    data-testid={`details-chapter-${chapter.id}`}
                    // FR-DET-04 allows a 1,500-chapter list. The DOM stays (search, selection and
                    // find-in-page still see every row) but offscreen rows skip layout and paint,
                    // which is what makes the scroll smooth; 68px is the row's steady height.
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 68px' }}
                    className="flex items-center justify-between gap-3 rounded-card bg-surface-raised p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium" title={chapter.name}>
                          {chapter.name}
                        </p>
                        {chapter.isRead ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-accent">Read</span>
                        ) : null}
                        {chapter.isBookmarked ? (
                          <span className="chip px-2 py-0.5 text-[11px] text-text-muted">Bookmark</span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {chapter.chapterNumber != null ? `Chapter ${chapter.chapterNumber}` : ''}
                        {chapter.uploadDate != null ? ` · ${new Date(chapter.uploadDate).toLocaleDateString()}` : ''}
                        {chapter.pageCount > 0 ? ` · ${chapter.pageCount} pages` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/read/${mangaId}`)}
                      className="hit-target shrink-0 cursor-pointer rounded-pill border border-accent/60 px-3 py-1 text-xs text-accent transition-colors hover:bg-accent/10"
                    >
                      Read
                    </button>
                  </li>
                ))}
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