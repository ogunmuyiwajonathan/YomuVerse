import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ExternalLink, Loader2, Search, Star } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { ErrorState } from '@/components/ErrorState'
import { Skeleton } from '@/components/Skeleton'
import { TopBar } from '@/components/TopBar'
import type { DiscoveryChapter } from '@shared/discovery'
import { suggestExtensions, type ExtensionSummary } from '@shared/extensions'
import { checkOutcome, foundCandidates, isLocalSourcePackage, withoutEmptyLocalRows } from '@shared/discover/panel'
import { hiddenTagCount, visibleTags } from '@shared/discover/tags'
import { ORIGIN_LABELS, type DiscoverTitle, type SourceCandidate } from '@shared/discover/types'
import { useSettings } from '@/store/settings'
import { backDestination } from '@/lib/nav'
import { usePopover } from '@/lib/popover'
import { scoreOutOfTen } from '@/lib/score'

import { createCatalogueProvider } from './catalogueProvider'
import { GeneratedCover } from './GeneratedCover'
import { SourceBookmark } from './SourceBookmark'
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
  /** The tag list keeps its first eight until asked; forty chips would bury the synopsis. */
  const [allTags, setAllTags] = useState(false)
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

  // A card opened from the `See all` page records that page (with its sort and filters), so Back
  // returns to the exact list; a card opened from Discover itself returns to the Discover tab.
  const from = (location.state as { from?: string } | null)?.from
  const back = useCallback(
    () => navigate(backDestination(from, location.pathname)),
    [from, navigate, location.pathname]
  )

  /**
   * Item 1 (shared top bar): the same 64 px bar and caption reserve Details uses, so the native
   * window buttons sit on the bar instead of over an unpainted gap. The title is the one line the
   * page is about; the back button returns to the Discover tab, which remembers its search text
   * and chips.
   */
  const topBar = (barTitle: string) => (
    <TopBar
      title={barTitle}
      leading={
        <button
          type="button"
          data-testid="title-page-back"
          aria-label="Back to Discover"
          title="Back to Discover"
          onClick={back}
          className="-ml-2 inline-flex cursor-pointer items-center gap-0.5 rounded-pill py-1 pl-1 pr-3 text-sm font-medium text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Back
        </button>
      }
    />
  )

  if (failure !== null) {
    return (
      <div className="flex h-full flex-col">
        {topBar('Title')}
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
        {topBar('Title')}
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
      {topBar(title.title)}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
          <header className="flex flex-wrap gap-6">
            <GeneratedCover
              cover={title.cover}
              url={title.coverUrl ?? null}
              width={440}
              emphasis="hero"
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
                    {scoreOutOfTen(title.rating)}
                    <span className="font-normal text-text-muted">/ 10 via AniList</span>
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
                {visibleTags(title.tags, allTags).map((tag) => (
                  <span key={tag} className="rounded-pill px-2 py-1 text-text-subtle">
                    #{tag}
                  </span>
                ))}
                {hiddenTagCount(title.tags) > 0 ? (
                  <button
                    type="button"
                    data-testid="title-tags-more"
                    aria-expanded={allTags}
                    onClick={() => setAllTags((value) => !value)}
                    className="cursor-pointer rounded-pill border border-border px-2 py-1 font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
                  >
                    {allTags ? 'Show fewer' : `+${hiddenTagCount(title.tags)} more`}
                  </button>
                ) : null}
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

function WhereToRead({
  title,
  adult,
  onAddSource
}: {
  title: DiscoverTitle
  adult: boolean
  onAddSource: () => void
}) {
  const { state, sources, sourcesState, retry } = useWhereToRead(title, adult)
  const outcome = checkOutcome(state)
  const candidates = foundCandidates(state)
  const pending = state.pending
  /**
   * The local library answers every catalogue check with "not in this source", which is true and
   * useless; a row that offers nothing is left out (owner, 2026-11-15). A title the user filed
   * locally still shows its Read button, because that row has a candidate.
   */
  const localIds = useMemo(
    () =>
      new Set(
        sources
          .filter((source) => isLocalSourcePackage(source.extension.pkgName))
          .map((source) => source.id)
      ),
    [sources]
  )
  const rows = withoutEmptyLocalRows(state.results, localIds)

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
          {rows.map((result) => (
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
                    <ReadAction key={candidate.sourceMangaKey} candidate={candidate} />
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
            <div data-testid="where-to-read-not-found">
              <p className="text-sm text-text-muted">
                None of your installed sources has this title yet. It may be licensed, or available
                in a source you have not installed.
              </p>
              <SuggestedExtensions adult={adult} onOpenExtensions={onAddSource} />
            </div>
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
          Add more extensions to check more sources
        </button>
      </div>
    </section>
  )
}

/**
 * The read button and the chapter list behind it (D-72 follow-up).
 *
 * The primary button keeps its single meaning — "Continue Ch N", or "Read on …" when nothing was
 * read. The chevron opens every chapter the source lists, so a later chapter is two clicks away
 * instead of a trip through the details page. The list is fetched the first time it is opened and
 * stays for the life of the page; a failed fetch says so and can be retried by reopening.
 */
function ReadAction({ candidate }: { candidate: SourceCandidate }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [chapters, setChapters] = useState<readonly DiscoveryChapter[] | null>(null)
  const [failed, setFailed] = useState(false)
  const mangaId = candidate.mangaId
  const toggleRef = useRef<HTMLButtonElement>(null)
  const menuRef = usePopover({
    open,
    onDismiss: () => setOpen(false),
    returnFocusTo: toggleRef
  })

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (!next || chapters !== null || failed || mangaId === undefined) return
    void window.api
      .discoveryDetails(mangaId)
      .then((result) => {
        if (!result.ok) {
          setFailed(true)
          return
        }
        setChapters(result.data.chapters)
      })
      .catch(() => setFailed(true))
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="read-on-source"
          onClick={() => {
            if (mangaId !== undefined) {
              // Back on that details page must return here, not to whatever history holds.
              navigate(`/manga/${mangaId}`, {
                state: { from: `${location.pathname}${location.search}` }
              })
            }
          }}
          disabled={mangaId === undefined}
          className="hit-target btn-primary cursor-pointer rounded-pill px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
        >
          {candidate.progressChapter === null
            ? `Read on ${candidate.sourceName}`
            : `Continue Ch ${candidate.progressChapter}`}
        </button>

        <div ref={menuRef} className="relative">
          <button
            ref={toggleRef}
            type="button"
            data-testid="chapter-menu-toggle"
            aria-expanded={open}
            aria-haspopup="menu"
            onClick={toggle}
            disabled={mangaId === undefined}
            className="hit-target inline-flex cursor-pointer items-center gap-1 rounded-pill border border-border px-2.5 text-xs text-text-muted hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-60"
          >
            Chapters
            <ChevronDown
              className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {open ? (
            <div
              role="menu"
              data-testid="chapter-menu"
              className="absolute left-0 z-30 mt-1 max-h-72 w-64 animate-[menu-in_120ms_ease-out] overflow-y-auto rounded-card border border-border bg-surface-raised p-1 shadow-xl [scrollbar-width:thin]"
            >
              {chapters === null ? (
                <p className="px-2 py-1.5 text-xs text-text-subtle">
                  {failed ? 'Chapters did not load.' : 'Loading chapters…'}
                </p>
              ) : chapters.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-text-subtle">This source lists no chapters.</p>
              ) : (
                chapters.map((chapter) => (
                  <button
                    key={chapter.id}
                    type="button"
                    role="menuitem"
                    data-testid="chapter-row"
                    onClick={() => navigate(`/read/${chapter.id}`)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-card px-2 py-1.5 text-left text-xs hover:bg-surface-hover"
                  >
                    <span className={`truncate ${chapter.isRead ? 'text-text-subtle' : 'text-text'}`}>
                      {chapter.name}
                    </span>
                    <span className="shrink-0 text-[0.6875rem] text-text-subtle">
                      {chapter.pageCount > 0 ? `${chapter.pageCount} p` : ''}
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>

        {mangaId !== undefined ? (
          <SourceBookmark mangaId={mangaId} title={candidate.title} />
        ) : null}

        <span className="truncate text-xs text-text-subtle">{candidate.title}</span>
      </div>
    </div>
  )
}

/**
 * FR-DSC-19's "nothing found" help: extensions that could add a source, named plainly but never
 * installed from here. The strip is a doorway to Extensions, not an installer.
 */
function SuggestedExtensions({
  adult,
  onOpenExtensions
}: {
  adult: boolean
  onOpenExtensions: () => void
}) {
  const [items, setItems] = useState<readonly ExtensionSummary[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void window.api
      .extensionsList()
      .then((view) => {
        if (!cancelled) setItems(suggestExtensions(view.extensions, { adult }))
      })
      .catch(() => {
        if (!cancelled) setItems([])
      })
    return () => {
      cancelled = true
    }
  }, [adult])

  if (items === null || items.length === 0) return null

  return (
    <div className="mt-2" data-testid="suggested-extensions">
      <p className="text-xs text-text-subtle">Extensions that may add a source for this title:</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((extension) => (
          <button
            key={extension.pkgName}
            type="button"
            onClick={onOpenExtensions}
            className="hit-target cursor-pointer rounded-pill border border-border bg-surface-raised px-2.5 text-xs text-text-muted hover:border-accent hover:text-text"
          >
            {extension.name}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-text-subtle">
        Install stays in Extensions — nothing is installed for you.
      </p>
    </div>
  )
}
