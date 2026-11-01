import { useCallback, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { ChevronLeft, Play } from 'lucide-react'

import { ENGINE_BOOT_TIMEOUT_MS, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import { needsWarningBadge } from '@shared/discovery'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { TopBar } from '@/components/TopBar'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useSettings } from '@/store/settings'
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

  return (
    <div className="flex h-full flex-col">
      <TopBar title={manga.title} leading={back} />

      <div className="relative min-h-0 flex-1">
        {/* Ambient light from the cover. Skipped while the 18+ gate is covering the title,
            so a hidden cover cannot announce its colours. */}
        {!adultLocked && <CoverGlow src={manga.thumbnailUrl} title={manga.title} />}
        <div className="relative h-full overflow-y-auto">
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
                <p className="mt-1 truncate text-sm text-text-muted">
                  {manga.source?.name ?? ''} · {manga.source?.lang.toUpperCase()}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  {showBadge && (
                    <span className={`chip px-2 py-0.5 text-[11px] ${
                      warning === 'NSFW' ? 'border-warning/40 text-warning' : 'border-warning/40 text-warning'
                    }`} title={warning === 'NSFW' ? '18+' : 'Mixed'}>
                      {warning === 'NSFW' ? '18+' : 'Mixed'}
                    </span>
                  )}
                  {manga.status && manga.status !== 'UNKNOWN' ? (
                    <span className="chip px-2 py-0.5 text-[11px] text-text-subtle">
                      {manga.status.replace(/_/g, ' ').toLowerCase()}
                    </span>
                  ) : null}
                  {manga.inLibrary ? (
                    <span className="chip px-2 py-0.5 text-[11px] text-accent">In library</span>
                  ) : null}
                </div>

                <p className="mt-3 text-sm text-text-muted">
                  {[manga.author, manga.artist].filter(Boolean).join(' · ')}
                </p>

                {manga.genre.length > 0 && (
                  <p className="mt-1 text-xs text-text-muted">
                    Genres: {manga.genre.join(', ')}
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
              <div className="flex items-baseline justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold">Chapters</h2>
                <span className="text-xs text-text-subtle" data-testid="details-chapter-count">
                  {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
                </span>
              </div>

              {chapters.length === 0 ? (
                <p className="rounded-card border border-dashed border-border px-4 py-6 text-sm text-text-muted">
                  No chapters available yet.
                </p>
              ) : null}

              <ul className="space-y-1">
                {chapters.map((chapter) => (
                  <li
                    key={chapter.id}
                    data-testid={`details-chapter-${chapter.id}`}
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
      </div>
    </div>
  )
}