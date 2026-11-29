/**
 * Novels Browse.
 *
 * One installed source at a time: its popular list, or the answer to a search. Picking a novel
 * opens a preview, and "Add to library" is the only control here that writes anything — browsing
 * can never fill the library by accident, and a novel only becomes a row when its chapter list has
 * already been read once.
 *
 * Covers come from the source's site, which the renderer's CSP does not allow: each one is fetched
 * through main as a data URL and cached per URL for the session, so scrolling back up a grid never
 * re-downloads anything.
 */

import { AlertCircle, BookPlus, Compass, Loader2, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { SelectMenu } from '@/components/SelectMenu'
import { toast } from '@/store/toasts'
import type {
  NovelPluginDetail,
  NovelSearchResult,
  NovelSource,
  NovelStatus
} from '@shared/novel'

import { NovelCover } from './NovelCover'

const NOVEL_SOURCE_LOCAL = 'local'

const STATUS_LABEL: Record<NovelStatus, string> = {
  UNKNOWN: 'Unknown',
  ONGOING: 'Ongoing',
  COMPLETED: 'Completed',
  LICENSED: 'Licensed',
  PUBLISHING_FINISHED: 'Finished',
  CANCELLED: 'Cancelled',
  ON_HIATUS: 'On hiatus'
}

// --- remote covers ---------------------------------------------------------
// One fetch per URL per session. A failed fetch is cached as null too: a broken cover must not
// re-request on every render, and the generated cover is a fine stand-in.

const coverCache = new Map<string, string | null>()
const coverPending = new Map<string, Promise<string | null>>()

function loadCover(url: string): Promise<string | null> {
  const cached = coverCache.get(url)
  if (cached !== undefined) return Promise.resolve(cached)
  const pending = coverPending.get(url)
  if (pending !== undefined) return pending
  const request = window.api
    .novelCover(url)
    .then((result) => (result.ok ? result.data : null))
    .catch(() => null)
    .then((data) => {
      coverCache.set(url, data)
      coverPending.delete(url)
      return data
    })
  coverPending.set(url, request)
  return request
}

function RemoteCover({
  url,
  title,
  author
}: {
  readonly url: string | null
  readonly title: string
  readonly author: string | null
}) {
  const [src, setSrc] = useState<string | null>(() =>
    url === null ? null : (coverCache.get(url) ?? null)
  )

  useEffect(() => {
    if (url === null) return
    let active = true
    ;(async () => {
      const data = await loadCover(url)
      if (active) setSrc(data)
    })()
    return () => {
      active = false
    }
  }, [url])

  return <NovelCover title={title} author={author} src={src} />
}

// --- screen ----------------------------------------------------------------

interface Preview {
  readonly pluginId: string
  readonly path: string
  readonly name: string
  readonly cover: string | null
}

export function NovelBrowseScreen() {
  const { source } = useParams<{ source: string }>()
  const navigate = useNavigate()

  const [sources, setSources] = useState<NovelSource[]>([])
  const [sourcesLoaded, setSourcesLoaded] = useState(false)

  const [query, setQuery] = useState('')
  /** The query the current results answer; null means the popular list. */
  const [searched, setSearched] = useState<string | null>(null)
  const [results, setResults] = useState<NovelSearchResult[]>([])
  const [page, setPage] = useState(1)
  const [exhausted, setExhausted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [preview, setPreview] = useState<Preview | null>(null)
  const [detail, setDetail] = useState<NovelPluginDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [adding, setAdding] = useState(false)
  const previewRequest = useRef(0)

  const enabledSources = useMemo(
    () => sources.filter((item) => item.id !== NOVEL_SOURCE_LOCAL && item.enabled),
    [sources]
  )
  const activeSource = useMemo(() => {
    // The tab links to `/novels/browse/local`, which means "whichever source is available": the
    // route only exists to keep the chosen source in the URL once the user picks one.
    const chosen = enabledSources.find((item) => item.id === source)
    return chosen ?? enabledSources[0] ?? null
  }, [enabledSources, source])
  const pluginId = activeSource?.id ?? null

  const sourceOptions = useMemo(
    () => enabledSources.map((item) => ({ value: item.id, label: item.name })),
    [enabledSources]
  )

  useEffect(() => {
    let active = true
    ;(async () => {
      const result = await window.api.novelsSources()
      if (!active) return
      if (result.ok) setSources([...result.data])
      else toast.error('Sources didn’t load', result.error.message)
      setSourcesLoaded(true)
    })()
    return () => {
      active = false
    }
  }, [])

  // First page: the popular list, or the search the user asked for. Both reset the grid, so a
  // stale page from the previous source can never sit under a new heading.
  useEffect(() => {
    if (pluginId === null) return
    let active = true
    ;(async () => {
      setLoading(true)
      setError(null)
      const result =
        searched === null
          ? await window.api.novelPluginPopular({ pluginId, page: 1 })
          : await window.api.novelPluginSearch({ pluginId, query: searched, page: 1 })
      if (!active) return
      if (result.ok) {
        setResults([...result.data])
        setPage(1)
        setExhausted(result.data.length === 0)
      } else {
        setResults([])
        setError(result.error.message)
      }
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [pluginId, searched])

  const submitSearch = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const next = query.trim()
    setSearched(next === '' ? null : next)
  }

  const loadMore = useCallback(async (): Promise<void> => {
    if (pluginId === null || loading) return
    const next = page + 1
    setLoading(true)
    const result =
      searched === null
        ? await window.api.novelPluginPopular({ pluginId, page: next })
        : await window.api.novelPluginSearch({ pluginId, query: searched, page: next })
    setLoading(false)
    if (!result.ok) {
      toast.error('That page didn’t load', result.error.message)
      return
    }
    setPage(next)
    if (result.data.length === 0) {
      setExhausted(true)
      return
    }
    setResults((previous) => [...previous, ...result.data])
  }, [loading, page, pluginId, searched])

  const openPreview = useCallback(
    (item: NovelSearchResult): void => {
      if (pluginId === null) return
      const token = ++previewRequest.current
      setPreview({ pluginId, path: item.path, name: item.name, cover: item.cover })
      setDetail(null)
      setDetailLoading(true)
      void (async () => {
        const result = await window.api.novelPluginDetail({ pluginId, path: item.path })
        if (token !== previewRequest.current) return
        if (!result.ok) {
          toast.error('That novel didn’t load', result.error.message)
          setPreview(null)
          setDetailLoading(false)
          return
        }
        setDetail(result.data)
        setDetailLoading(false)
      })()
    },
    [pluginId]
  )

  const closePreview = useCallback((): void => {
    previewRequest.current++
    setPreview(null)
    setDetail(null)
    setDetailLoading(false)
  }, [])

  const addToLibrary = async (): Promise<void> => {
    if (preview === null || adding) return
    setAdding(true)
    try {
      const result = await window.api.novelPluginAddNovel({
        pluginId: preview.pluginId,
        path: preview.path
      })
      if (!result.ok) {
        toast.error('That novel wasn’t added', result.error.message)
        return
      }
      toast.success(`${result.data.title} added`, 'It is in your library now.')
      closePreview()
      navigate(`/novels/novel/${result.data.id}`)
    } finally {
      setAdding(false)
    }
  }

  if (!sourcesLoaded) {
    return (
      <div
        className="flex items-center justify-center py-24 text-sm text-text-subtle"
        data-testid="novels-browse-loading"
      >
        Loading…
      </div>
    )
  }

  if (enabledSources.length === 0) {
    return (
      <div className="pb-10" data-testid="novels-browse">
        <EmptyState
          title="No sources yet"
          description="Browse reads from the sources you install. Add a plugin repo in Sources, then install one."
          glyph={<Compass aria-hidden="true" className="size-7" />}
          action={
            <Link
              to="/novels/sources"
              data-testid="novels-browse-to-sources"
              className="hit-target btn-primary mt-1 inline-flex cursor-pointer items-center rounded-pill px-4 text-sm font-semibold"
            >
              Open Sources
            </Link>
          }
        />
      </div>
    )
  }

  const heading = searched === null ? 'Popular' : `Results for “${searched}”`

  return (
    <div className="pb-10" data-testid="novels-browse">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SelectMenu
          value={pluginId ?? ''}
          options={sourceOptions}
          onChange={(next) => {
            setQuery('')
            setSearched(null)
            navigate(`/novels/browse/${next}`)
          }}
          label="Source"
          testId="novels-browse-source"
          align="left"
          triggerClassName="max-w-[16rem]"
        />

        <form onSubmit={submitSearch} className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-sm">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle"
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={`Search ${activeSource?.name ?? 'this source'}`}
              aria-label="Search this source"
              data-testid="novels-browse-search"
              className="hit-target w-full rounded-pill bg-bg py-2 pl-9 pr-8 text-sm text-text ring-1 ring-white/10 placeholder:text-text-subtle focus:outline-none focus:ring-accent/60"
            />
            {query !== '' ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setSearched(null)
                }}
                aria-label="Clear search"
                data-testid="novels-browse-search-clear"
                className="hit-target absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1.5 text-text-subtle hover:bg-white/5 hover:text-text"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            data-testid="novels-browse-search-submit"
            className="hit-target shrink-0 cursor-pointer rounded-pill border border-border px-3 text-sm font-medium text-text transition-colors hover:border-accent"
          >
            Search
          </button>
        </form>
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-3 border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text" data-testid="novels-browse-heading">
          {heading}
        </h2>
        {loading ? (
          <span className="flex items-center gap-1.5 text-xs text-text-subtle">
            <Loader2 aria-hidden="true" className="size-3 animate-spin" />
            Loading
          </span>
        ) : null}
      </div>

      {error !== null ? (
        <div
          className="mt-4 flex items-start gap-2 rounded-card border border-white/5 bg-surface-raised px-4 py-3"
          data-testid="novels-browse-error"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
          <p className="text-sm text-text-muted">{error}</p>
        </div>
      ) : null}

      {error === null && results.length === 0 && !loading ? (
        <EmptyState
          title={searched === null ? 'Nothing popular right now' : 'No results'}
          description={
            searched === null
              ? 'This source returned an empty list. Try a search instead.'
              : 'Try a shorter title, or the author’s name.'
          }
          glyph={<Search aria-hidden="true" className="size-6" />}
        />
      ) : null}

      {results.length > 0 ? (
        <ul
          className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          data-testid="novels-browse-grid"
        >
          {results.map((item, index) => (
            <li key={`${item.path}-${index}`}>
              <button
                type="button"
                onClick={() => openPreview(item)}
                data-testid={`novels-browse-item-${index}`}
                className="group w-full cursor-pointer text-left"
              >
                <div className="aspect-[2/3] w-full overflow-hidden rounded-card ring-1 ring-white/5 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
                  <RemoteCover url={item.cover} title={item.name} author={item.author} />
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-medium text-text">{item.name}</p>
                {item.author !== null ? (
                  <p className="mt-0.5 truncate text-xs text-text-subtle">{item.author}</p>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {results.length > 0 && !exhausted ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loading}
            data-testid="novels-browse-more"
            className="hit-target cursor-pointer rounded-pill border border-border px-5 text-sm font-medium text-text transition-colors hover:border-accent disabled:cursor-default disabled:opacity-60"
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      ) : null}

      {preview !== null ? (
        <NovelPreview
          preview={preview}
          detail={detail}
          loading={detailLoading}
          adding={adding}
          onClose={closePreview}
          onAdd={() => void addToLibrary()}
        />
      ) : null}
    </div>
  )
}

// --- preview ---------------------------------------------------------------

function NovelPreview({
  preview,
  detail,
  loading,
  adding,
  onClose,
  onAdd
}: {
  readonly preview: Preview
  readonly detail: NovelPluginDetail | null
  readonly loading: boolean
  readonly adding: boolean
  readonly onClose: () => void
  readonly onAdd: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  // Escape closes, focus starts on Close and returns to whatever opened the preview.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      previous?.focus()
    }
  }, [onClose])

  const title = detail?.name ?? preview.name
  const author = detail?.author ?? null
  const cover = detail?.cover ?? preview.cover

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[8vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="novels-preview"
        className="w-[min(46rem,calc(100vw-2rem))] rounded-card border border-border bg-surface p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 gap-4">
            <div className="aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-card ring-1 ring-white/5">
              <RemoteCover url={cover} title={title} author={author} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-text" data-testid="novels-preview-title">
                {title}
              </h2>
              {author !== null ? <p className="mt-1 text-sm text-text-muted">{author}</p> : null}
              {detail !== null ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-subtle">
                  <span className="rounded-full bg-surface-raised px-2 py-0.5">
                    {STATUS_LABEL[detail.status]}
                  </span>
                  <span>
                    {detail.chapters.length.toLocaleString()}{' '}
                    {detail.chapters.length === 1 ? 'chapter' : 'chapters'}
                  </span>
                </div>
              ) : null}
              {detail !== null && detail.genres.length > 0 ? (
                <p className="mt-2 line-clamp-2 text-xs text-text-subtle">
                  {detail.genres.join(' · ')}
                </p>
              ) : null}
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            data-testid="novels-preview-close"
            className="hit-target shrink-0 cursor-pointer rounded-full p-1.5 text-text-subtle transition-colors hover:bg-white/5 hover:text-text"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-text-subtle">
            <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
            Reading the novel’s page…
          </p>
        ) : null}

        {detail?.summary !== null && detail?.summary !== undefined ? (
          <p
            className="mt-4 max-h-40 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-text-muted"
            data-testid="novels-preview-summary"
          >
            {detail.summary}
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onAdd}
            disabled={detail === null || adding}
            data-testid="novels-preview-add"
            className="hit-target flex cursor-pointer items-center gap-1.5 rounded-pill btn-primary px-4 text-sm font-semibold disabled:cursor-default disabled:opacity-60"
          >
            {adding ? (
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
            ) : (
              <BookPlus aria-hidden="true" className="size-3.5" />
            )}
            {adding ? 'Adding…' : 'Add to library'}
          </button>
        </div>
      </div>
    </div>
  )
}
