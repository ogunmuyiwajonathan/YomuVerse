import { useQuery } from '@tanstack/react-query'
import { LibraryBig } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Skeleton } from '@/components/Skeleton'
import { WindowBar } from '@/components/WindowBar'
import { LIBRARY_EMPTY_STATE } from '@/features/empty-states'
import { ContinueRow } from '@/features/library/ContinueRow'
import { libraryCountLabel, type LibraryEntry } from '@shared/library'

/**
 * One shelf grid at every width: two columns on a narrow pane, five on a wide one. The card
 * widths that produces (≈150–180 px) are the same family as Discover's posters, so the shelf
 * reads as part of the app rather than a second, denser list.
 */
const SHELF_GRID =
  'grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5'

/**
 * Stage 4: the shelf (FR-LIB-01, FR-LIB-10).
 *
 * The rows are the engine's own `inLibrary` titles, so the screen has nothing to keep in sync:
 * adding from Details, reading a chapter or removing a title all change the same rows the next
 * visit asks for. Loading, failure and empty are three different screens — an empty shelf is
 * never an error, and an error never pretends the shelf is empty.
 *
 * The arrangement follows Recent: a banner header with the count beside the title, one named
 * section, and cards big enough to read a title and its source at a glance.
 */
export function LibraryScreen() {
  const api = window.api
  const navigate = useNavigate()
  const library = useQuery({
    queryKey: ['library'],
    queryFn: () => api.libraryList(),
    // The shelf is a snapshot of engine rows that change elsewhere (Details, the reader), so a
    // visit always asks again rather than trusting the global 30 s window.
    staleTime: 0,
    retry: false
  })

  const result = library.data
  const entries = result?.ok ? result.data : []
  const failed = library.isError || (result !== undefined && !result.ok)

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="library-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5 pb-12">
          <ScreenHeader
            icon={<LibraryBig aria-hidden="true" className="size-5" />}
            title="Library"
            titleAccessory={
              entries.length > 0 ? (
                <span className="rounded-pill border border-border/70 bg-surface/70 px-2.5 py-0.5 text-xs font-medium text-text-muted tabular-nums">
                  {libraryCountLabel(entries.length)}
                </span>
              ) : undefined
            }
            subtitle={
              entries.length > 0 ? 'Newest additions first.' : 'Your shelf, ready when you are.'
            }
          />

          {library.isPending ? (
            <LibrarySkeleton />
          ) : failed ? (
            <div className="mt-8">
              {result !== undefined && !result.ok ? (
                <ErrorState
                  title="Your library didn’t load"
                  message={result.error.message}
                  onRetry={() => void library.refetch()}
                />
              ) : (
                <ErrorState
                  title="Your library didn’t load"
                  cause={library.error}
                  onRetry={() => void library.refetch()}
                />
              )}
            </div>
          ) : entries.length === 0 ? (
            <div className="mt-6">
              <EmptyState
                title={LIBRARY_EMPTY_STATE.title}
                description={LIBRARY_EMPTY_STATE.description}
                glyph={<LibraryBig aria-hidden="true" className="size-7" />}
                action={
                  <button
                    type="button"
                    onClick={() => navigate(LIBRARY_EMPTY_STATE.actionTo)}
                    className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  >
                    {LIBRARY_EMPTY_STATE.actionLabel}
                  </button>
                }
              />
            </div>
          ) : (
            <>
              <ContinueRow shelf={entries} />
              <section aria-label="All titles" className="mt-8">
                <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
                  <h2 className="text-sm font-semibold text-text">All titles</h2>
                </div>
                <div className={`mt-5 ${SHELF_GRID}`} data-testid="library-grid">
                  {entries.map((entry) => (
                    <LibraryCard
                      key={entry.id}
                      entry={entry}
                      onOpen={() =>
                        navigate(`/manga/${entry.id}`, { state: { from: '/library' } })
                      }
                    />
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * One shelf card. The art lifts and picks up an accent edge on hover, the way Discover's
 * posters do; the unread count sits on the art where it is read at a glance, never in the
 * title line where it would be mistaken for part of the name.
 */
function LibraryCard({ entry, onOpen }: { entry: LibraryEntry; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-testid={`library-open-${entry.id}`}
      onClick={onOpen}
      className="group block w-full cursor-pointer text-left"
    >
      <span className="relative block overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5 transition duration-200 group-hover:-translate-y-1 group-hover:shadow-lg group-hover:ring-accent/40 motion-reduce:group-hover:translate-y-0">
        <MangaCover
          src={entry.thumbnailUrl}
          title={entry.title}
          width={360}
          className="aspect-[2/3] w-full"
        />
        {/* A faint foot shadow keeps the art readable against the card's own dark edge. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        />
        {entry.unreadCount > 0 ? (
          <span
            data-testid={`library-unread-${entry.id}`}
            className="absolute right-2 top-2 inline-flex min-w-7 items-center justify-center rounded-pill bg-accent px-2 py-0.5 text-[11px] font-semibold leading-tight text-bg shadow-[0_1px_5px_rgba(0,0,0,0.4)]"
            title={`${entry.unreadCount} unread ${entry.unreadCount === 1 ? 'chapter' : 'chapters'}`}
          >
            {entry.unreadCount > 99 ? '99+' : entry.unreadCount}
          </span>
        ) : null}
      </span>
      <span className="mt-3 block">
        <span className="line-clamp-2 min-h-[38.5px] text-sm font-medium leading-snug text-text">
          {entry.title}
        </span>
        {entry.sourceName !== null ? (
          <span className="mt-1 flex items-center gap-1.5 text-xs text-text-subtle">
            <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-accent/70" />
            <span className="truncate">{entry.sourceName}</span>
          </span>
        ) : null}
      </span>
    </button>
  )
}

/** The same card geometry, so the shelf does not jump when the rows arrive. */
function LibrarySkeleton() {
  return (
    <section aria-label="All titles" className="mt-8" data-testid="library-loading">
      <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text">All titles</h2>
      </div>
      <div className={`mt-5 ${SHELF_GRID}`}>
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index}>
            <Skeleton className="aspect-[2/3] w-full" height="auto" radius="card" />
            <Skeleton className="mt-3 w-4/5" height={14} />
            <Skeleton className="mt-2 w-2/5" height={10} />
          </div>
        ))}
      </div>
    </section>
  )
}
