import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ExternalLink, Loader2, Search, Star } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/components/ErrorState'
import { Skeleton } from '@/components/Skeleton'
import { checkOutcome, foundCandidates } from '@shared/discover/panel'
import { ORIGIN_LABELS, type DiscoverTitle } from '@shared/discover/types'
import { useSettings } from '@/store/settings'

import { createCatalogueProvider } from './catalogueProvider'
import { GeneratedCover } from './GeneratedCover'
import { useFindInSources } from './useFindInSources'
import { useWhereToRead } from './useWhereToRead'

/**
 * The Discover title page (FR-DSC-16, D-72) — a route, not an overlay, so the check and every
 * source state have room at any zoom and Back / reload behave like a page.
 *
 * The catalogue half is AniList's; the reading half is the user's own installed sources (the
 * "Where to read it" panel, FR-DSC-19). An uninstalled extension is never named: the only path to
 * sources outside the install is "Check more sources", which is Phase 2b (FR-DSC-22).
 */
export function TitlePage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const handedOver = (location.state as { title?: DiscoverTitle } | null)?.title
  const adult = useSettings((state) => state.showAdultContent)
  const findInSources = useFindInSources()

  const provider = useMemo(() => createCatalogueProvider(), [])
  const [title, setTitle] = useState<DiscoverTitle | null>(
    handedOver && handedOver.id === id ? handedOver : null
  )
  const [failure, setFailure] = useState<unknown>(null)
  const [expanded, setExpanded] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (title !== null && title.id === id) return
    let cancelled = false
    void provider
      .title(id)
      .then((found) => {
        if (!cancelled) {
          setFailure(null)
          setTitle(found)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setFailure(error)
      })
    return () => {
      cancelled = true
    }
  }, [id, provider, title, attempt])

  const back = useCallback(() => navigate('/browse'), [navigate])

  if (failure !== null) {
    return (
      <div className="flex h-full flex-col">
        <PageBar onBack={back} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <ErrorState
            title="This title didn't load"
            message="The catalogue didn't answer. Your sources and library still work."
            cause={failure}
            onRetry={() => {
              setFailure(null)
              setAttempt((value) => value + 1)
            }}
          />
        </div>
      </div>
    )
  }

  if (title === null) {
    return (
      <div className="flex h-full flex-col" data-testid="title-page-loading">
        <PageBar onBack={back} />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="flex gap-6">
            <Skeleton width={220} height={330} radius="card" />
            <div className="flex-1 space-y-3">
              <Skeleton width="60%" height={26} radius="pill" />
              <Skeleton width="35%" height={14} radius="pill" />
              <Skeleton height={80} radius="card" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col" data-testid="title-page">
      <PageBar onBack={back} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
          <header className="flex flex-wrap gap-6">
            <GeneratedCover
              cover={title.cover}
              url={title.coverUrl ?? null}
              width={440}
              className="aspect-[2/3] w-48 shrink-0"
            />
            <div className="min-w-64 flex-1 space-y-3">
              <div>
                <h1 className="text-2xl font-semibold">{title.title}</h1>
                {title.altTitles.length > 0 ? (
                  <p className="mt-1 text-xs text-text-subtle">
                    Also known as {title.altTitles.join(' · ')}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {title.rating === null ? (
                  <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                    No score on AniList
                  </span>
                ) : (
                  <span
                    data-testid="title-rating"
                    className="inline-flex items-center gap-1 rounded-pill bg-accent/15 px-2 py-1 font-semibold text-accent"
                  >
                    <Star className="size-3" aria-hidden="true" />
                    {title.rating}/100
                    <span className="font-normal text-text-muted">via AniList</span>
                  </span>
                )}
                <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                  {title.format}
                </span>
                <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                  {title.status}
                </span>
                <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                  {ORIGIN_LABELS[title.origin]}
                </span>
                {title.adult ? (
                  <span className="rounded-pill bg-danger/15 px-2 py-1 font-semibold text-danger">
                    18+
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                {title.genres.map((genre) => (
                  <span key={genre} className="rounded-pill bg-surface-raised px-2 py-1 text-text-muted">
                    {genre}
                  </span>
                ))}
                {title.tags.map((tag) => (
                  <span key={tag} className="rounded-pill px-2 py-1 text-text-subtle">
                    #{tag}
                  </span>
                ))}
              </div>

              {title.synopsis !== '' ? (
                <div>
                  <p
                    data-testid="title-synopsis"
                    className={`text-sm leading-6 text-text-muted ${expanded ? '' : 'line-clamp-5'}`}
                  >
                    {title.synopsis}
                  </p>
                  <button
                    type="button"
                    onClick={() => setExpanded((value) => !value)}
                    className="cursor-pointer text-xs font-semibold text-accent hover:underline"
                  >
                    {expanded ? 'Read less' : 'Read more'}
                  </button>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="search-manually"
                  onClick={() => findInSources(title)}
                  className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-4 text-sm text-text-muted hover:border-accent hover:text-text"
                >
                  <Search className="size-3.5" aria-hidden="true" />
                  Search manually
                </button>
              </div>
            </div>
          </header>

          <WhereToRead
            title={title}
            adult={adult}
            onAddSource={() => navigate('/extensions')}
          />

          {title.links.length > 0 ? (
            <section className="border-t border-border pt-4">
              <h2 className="text-xs font-semibold tracking-wide text-text-subtle uppercase">
                Official links
              </h2>
              <ul className="mt-2 space-y-1">
                {title.links.map((link) => (
                  <li key={link.url}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
                    >
                      {link.label}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                      <span className="text-xs font-normal text-text-subtle">
                        (opens in your browser)
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="text-xs text-text-subtle">
            Ratings and links come from AniList. Some titles are licensed and absent from most
            sources.
          </p>
        </div>
      </div>
    </div>
  )
}

function PageBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-4">
      <button
        type="button"
        onClick={onBack}
        data-testid="title-page-back"
        className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-2 text-sm text-text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Discover
      </button>
    </div>
  )
}

function WhereToRead({
  title,
  adult,
  onAddSource
}: {
  title: DiscoverTitle
  adult: boolean
  onAddSource: () => void
}) {
  const navigate = useNavigate()
  const { state, sourcesState, retry } = useWhereToRead(title, adult)
  const outcome = checkOutcome(state)
  const candidates = foundCandidates(state)
  const pending = state.pending

  return (
    <section
      data-testid="where-to-read"
      className="rounded-card border border-border bg-surface p-4"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Where to read it</h2>
        {sourcesState === 'ready' && pending > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-text-subtle">
            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
            Checking {pending} source{pending === 1 ? '' : 's'}…
          </span>
        ) : null}
      </div>

      {sourcesState === 'loading' ? (
        <p className="mt-2 text-sm text-text-muted">Checking your sources…</p>
      ) : sourcesState === 'failed' ? (
        <p className="mt-2 text-sm text-text-muted">
          Your sources couldn't be listed right now.{' '}
          <button type="button" onClick={retry} className="cursor-pointer font-semibold text-accent hover:underline">
            Try again
          </button>
        </p>
      ) : sourcesState === 'none' ? (
        <div className="mt-2" data-testid="where-to-read-no-sources">
          <p className="text-sm text-text-muted">
            No sources installed yet. Discover lists titles; reading needs a source.
          </p>
          <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
            <li>1. Open Extensions</li>
            <li>2. Open Repos</li>
            <li>3. Add a repo, then install a source</li>
          </ol>
          <p className="mt-2 text-xs text-text-subtle">
            Some titles are licensed and absent from most sources.
          </p>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {state.results.map((result) => (
            <div
              key={result.sourceId}
              data-testid="source-result"
              className="rounded-card border border-border bg-surface-raised p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">{result.sourceName}</span>
                <span className="text-xs text-text-subtle">
                  {result.status === 'found'
                    ? 'Found'
                    : result.status === 'error'
                      ? (result.message ?? 'Could not check')
                      : 'Not in this source'}
                </span>
              </div>
              {result.status === 'found'
                ? result.candidates.map((candidate) => (
                    <div key={candidate.sourceMangaKey} className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="read-on-source"
                        onClick={() => {
                          if (candidate.mangaId !== undefined) navigate(`/manga/${candidate.mangaId}`)
                        }}
                        disabled={candidate.mangaId === undefined}
                        className="hit-target btn-primary cursor-pointer rounded-pill px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {candidate.progressChapter === null
                          ? `Read on ${candidate.sourceName}`
                          : `Continue Ch ${candidate.progressChapter}`}
                      </button>
                      <span className="truncate text-xs text-text-subtle">{candidate.title}</span>
                    </div>
                  ))
                : null}
            </div>
          ))}
          {outcome === 'checking' ? (
            <p className="text-xs text-text-subtle">
              {state.results.length === 0
                ? 'Checking your sources…'
                : `${pending} source${pending === 1 ? '' : 's'} still checking…`}
            </p>
          ) : null}
          {outcome === 'not-found' ? (
            <p className="text-sm text-text-muted" data-testid="where-to-read-not-found">
              None of your installed sources has this title yet. It may be licensed, or available in
              a source you have not installed.
            </p>
          ) : null}
          {candidates.length === 0 && outcome === 'error' ? (
            <button
              type="button"
              onClick={retry}
              className="cursor-pointer text-xs font-semibold text-accent hover:underline"
            >
              Try the failed sources again
            </button>
          ) : null}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onAddSource}
          data-testid="add-a-source"
          className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:border-accent hover:text-text"
        >
          Add a source to check more
        </button>
      </div>
    </section>
  )
}
