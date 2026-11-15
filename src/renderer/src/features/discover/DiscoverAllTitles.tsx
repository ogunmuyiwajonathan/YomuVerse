import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Skeleton } from '@/components/Skeleton'
import type {
  DiscoverFilters,
  DiscoverOrigin,
  DiscoverTitle,
  DiscoveryProvider
} from '@shared/discover/types'

import { allTargetSubtitle, allTargetTitle, hasMoreTitles, type AllTarget } from './allTitles'
import { TitleCard } from './TitleCard'

/**
 * The `See all` page: every title behind a row, a real page at a time.
 *
 * It lives at `/browse?view=all…` inside the same frame as Discover, so the tab stays highlighted
 * and Back is one step. The rows never expand in place any more, so nothing below them moves.
 *
 * `Load more` asks AniList for the next page and appends; a short page means the end, and the
 * button becomes a plain "That's everything" line instead of asking for an empty page forever.
 */
export function DiscoverAllTitles({
  target,
  origin,
  adult,
  provider
}: {
  target: AllTarget
  origin: DiscoverOrigin | 'ALL'
  adult: boolean
  provider: DiscoveryProvider
}) {
  const host = useRef<HTMLElement | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const genreName = target.kind === 'genre' ? target.genre : null
  const listName = target.kind === 'list' ? target.list : null
  const [titles, setTitles] = useState<readonly DiscoverTitle[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [nextPage, setNextPage] = useState(2)
  const [more, setMore] = useState(false)
  const [ended, setEnded] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const fetchPage = useCallback(
    (page: number): Promise<readonly DiscoverTitle[]> => {
      const filters: DiscoverFilters = { adult, origin, genre: null }
      if (genreName !== null) return provider.byGenre(genreName, filters, page)
      if (listName === 'trending') return provider.trending(filters, page)
      if (listName === 'popular') return provider.popular(filters, page)
      return provider.topRated(filters, page)
    },
    // Primitives, not the `target` object: a fresh object every render would rebuild this
    // callback, re-run the page-1 effect and throw away a loaded `Load more` page.
    [provider, adult, origin, genreName, listName]
  )

  // A new target (or a new country chip) is a new `key` on this component, so the list starts
  // from page 1 without an effect resetting four pieces of state in a row.
  useEffect(() => {
    let cancelled = false
    void fetchPage(1).then(
      (found) => {
        if (cancelled) return
        setTitles(found)
        setEnded(!hasMoreTitles(found.length))
        setStatus('ready')
      },
      () => {
        if (cancelled) return
        setStatus('error')
      }
    )
    return () => {
      cancelled = true
    }
  }, [fetchPage, attempt])

  // The frame's scroller is shared with Discover, so this screen starts at its own top.
  useEffect(() => {
    const scroller = host.current?.closest('[data-browse-scroller]')
    if (scroller instanceof HTMLElement) scroller.scrollTop = 0
  }, [target])

  const loadMore = (): void => {
    if (more || ended) return
    setMore(true)
    void fetchPage(nextPage).then(
      (found) => {
        setTitles((current) => {
          const seen = new Set(current.map((title) => title.id))
          return [...current, ...found.filter((title) => !seen.has(title.id))]
        })
        setEnded(!hasMoreTitles(found.length))
        setNextPage((value) => value + 1)
        setMore(false)
      },
      () => {
        setMore(false)
        setStatus('error')
      }
    )
  }

  return (
    <section ref={host} data-testid="discover-all" className="mx-auto w-full max-w-5xl px-6 py-6">
      <Link
        to="/browse"
        replace
        data-testid="discover-all-back"
        className="hit-target inline-flex items-center gap-1.5 rounded-pill px-2 text-sm text-text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Discover
      </Link>

      <h1 className="mt-3 text-xl font-semibold">{allTargetTitle(target)}</h1>
      <p className="mt-1 text-sm text-text-muted">{allTargetSubtitle(target)}</p>
      {origin !== 'ALL' ? (
        <p className="mt-1 text-xs text-text-subtle">
          Filtered to {origin === 'OTHER' ? 'other origins' : origin} from the Discover chip.
        </p>
      ) : null}

      {status === 'error' ? (
        <div className="mt-6">
          <ErrorState
            title="This list didn't load"
            message="The catalogue didn't answer."
            onRetry={() => {
              setStatus('loading')
              setTitles([])
              setEnded(false)
              setNextPage(2)
              setAttempt((value) => value + 1)
            }}
          />
        </div>
      ) : null}

      {status === 'loading' ? (
        <div
          className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 gap-y-6"
          aria-hidden="true"
        >
          {Array.from({ length: 12 }, (_, index) => (
            <div key={index} className="space-y-2">
              <Skeleton height={210} radius="card" />
              <Skeleton width="80%" height={12} radius="pill" />
              <Skeleton width="50%" height={10} radius="pill" />
            </div>
          ))}
        </div>
      ) : null}

      {status === 'ready' && titles.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="Nothing here yet"
            description="The catalogue has no titles for this list right now. Try another genre or turn 18+ on in Settings → Content."
          />
        </div>
      ) : null}

      {status === 'ready' && titles.length > 0 ? (
        <>
          <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-4 gap-y-6">
            {titles.map((title) => (
              <TitleCard
                key={title.id}
                title={title}
                fill
                onOpen={(picked) =>
                  navigate(`/discover/${encodeURIComponent(picked.id)}`, {
                    state: { title: picked, from: `${location.pathname}${location.search}` }
                  })
                }
              />
            ))}
          </div>

          <div className="mt-8 flex justify-center">
            {ended ? (
              <p className="text-xs text-text-subtle">That's everything.</p>
            ) : (
              <button
                type="button"
                onClick={loadMore}
                disabled={more}
                data-testid="discover-load-more"
                className="hit-target cursor-pointer rounded-pill border border-border px-5 text-sm font-medium text-text hover:border-accent disabled:cursor-wait disabled:opacity-60"
              >
                {more ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        </>
      ) : null}
    </section>
  )
}
