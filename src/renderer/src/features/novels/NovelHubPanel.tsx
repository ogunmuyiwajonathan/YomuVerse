/**
 * NovelHub panel (owner handoff, 2026-11-26).
 *
 * One dialog, two ways in: paste a novel ID (or a NovelHub link) and look it up, or pick a book
 * from the catalogue shelves. Nothing is downloaded until the novel is added, and even then only
 * the rows are created — chapter text arrives on first open (see novelHubImport).
 *
 * The catalogue is grouped into shelves with a chip row rather than one long scroll, so only the
 * visible shelf fetches cover art. Covers come through `novelhubCover` because the renderer's CSP
 * does not allow remote images.
 */

import { AlertCircle, Loader2, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { toast } from '@/store/toasts'
import { useSettings } from '@/store/settings'
import type { NovelHubBook, NovelHubCatalog, NovelHubDetail } from '@shared/novel'

import {
  bookCoverUrl,
  buildShelves,
  isMatureBook,
  parseNovelId,
  type NovelHubShelf
} from './novelHubFilters'
import { announceNovelShelfChange } from './novelEvents'

interface NovelHubPanelProps {
  readonly open: boolean
  readonly onClose: () => void
}

/** One data URL per cover URL, shared across mounts so a shelf chip does not refetch. */
const coverCache = new Map<string, Promise<string | null>>()

function useCover(url: string | null): string | null {
  const [resolved, setResolved] = useState<{ url: string; src: string | null } | null>(null)

  useEffect(() => {
    if (url === null) return
    let active = true
    let pending = coverCache.get(url)
    if (pending === undefined) {
      pending = window.api.novelhubCover(url).catch(() => null)
      coverCache.set(url, pending)
    }
    void pending.then((src) => {
      if (active) setResolved({ url, src })
    })
    return () => {
      active = false
    }
  }, [url])

  // A stale answer for the previous URL is ignored rather than cleared, so there is no
  // setState in the effect body and no flash of the wrong cover.
  return url !== null && resolved !== null && resolved.url === url ? resolved.src : null
}

function CoverArt({
  url,
  title,
  className
}: {
  readonly url: string | null
  readonly title: string
  readonly className: string
}): React.JSX.Element {
  const src = useCover(url)
  return (
    <div className={`overflow-hidden bg-surface-raised ring-1 ring-white/10 ${className}`}>
      {src === null ? (
        <span className="grid size-full place-items-center px-2 text-center text-[11px] leading-tight text-text-subtle">
          {title}
        </span>
      ) : (
        <img src={src} alt="" className="size-full object-cover" draggable={false} />
      )}
    </div>
  )
}

export function NovelHubPanel({ open, onClose }: NovelHubPanelProps): React.JSX.Element | null {
  const showAdult = useSettings((state) => state.showAdultContent)
  const inputRef = useRef<HTMLInputElement>(null)

  const [catalog, setCatalog] = useState<NovelHubCatalog | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const catalogLoading = open && catalog === null && catalogError === null

  const [shelfKey, setShelfKey] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState<NovelHubDetail | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)

  // Focus the field whenever the panel opens; the catalogue itself loads in the effect below.
  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  // Fetch the catalogue once per open, and again after "Try again" bumps `attempt`. The promise
  // callbacks are the only place that sets state, so the effect body stays free of sync renders.
  useEffect(() => {
    if (!open || catalog !== null) return
    let active = true
    void window.api
      .novelhubCatalog()
      .then((result) => {
        if (!active) return
        if (result.ok) setCatalog(result.data)
        else setCatalogError(result.error.message)
      })
      .catch((error: unknown) => {
        if (active) setCatalogError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      active = false
    }
  }, [open, catalog, attempt])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const shelves = useMemo(
    () => (catalog === null ? [] : buildShelves(catalog, showAdult)),
    [catalog, showAdult]
  )
  const activeShelf: NovelHubShelf | undefined =
    shelves.find((shelf) => shelf.key === shelfKey) ?? shelves[0]

  const lookup = useCallback(async (raw: string): Promise<void> => {
    const novelId = parseNovelId(raw)
    setImportError(null)
    setPreviewError(null)
    if (novelId === null) {
      setPreview(null)
      setPreviewError('Enter the novel’s ID, or paste its NovelHub link.')
      return
    }
    setPreviewLoading(true)
    try {
      const result = await window.api.novelhubDetail(novelId)
      if (result.ok) setPreview(result.data)
      else {
        setPreview(null)
        setPreviewError(result.error.message)
      }
    } catch (error) {
      setPreview(null)
      setPreviewError(error instanceof Error ? error.message : String(error))
    } finally {
      setPreviewLoading(false)
    }
  }, [])

  const add = useCallback(async (): Promise<void> => {
    if (preview === null || importing) return
    setImporting(true)
    setImportError(null)
    try {
      const result = await window.api.novelhubImport({ novelId: preview.novelId })
      if (!result.ok) {
        setImportError(result.error.message)
        return
      }
      announceNovelShelfChange()
      toast.success(
        result.data.duplicate ? 'Already in your library' : 'Added to your library',
        `${result.data.title} · ${result.data.chapters.toLocaleString()} chapters`
      )
      onClose()
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error))
    } finally {
      setImporting(false)
    }
  }, [preview, importing, onClose])

  if (!open) return null

  const blocked = preview !== null && !showAdult && isMatureBook(preview)
  const meta = preview === null
    ? []
    : [
        preview.author?.trim() ?? '',
        preview.novelStatusDesc?.trim() ?? '',
        typeof preview.totalChapters === 'number'
          ? `${preview.totalChapters.toLocaleString()} chapters`
          : ''
      ].filter((part) => part !== '')

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="novelhub-title"
        data-testid="novelhub-panel"
        className="card flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-white/5 px-5 py-4">
          <div>
            <h2 id="novelhub-title" className="text-base font-semibold text-text">
              Add from NovelHub
            </h2>
            <p className="mt-1 text-sm text-text-subtle">
              Paste a novel ID or link, or pick one from a shelf.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="hit-target -mr-1 cursor-pointer rounded-full p-1.5 text-text-muted transition-colors hover:bg-white/5 hover:text-text"
            data-testid="novelhub-close"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </header>

        <form
          className="flex items-center gap-2 border-b border-white/5 px-5 py-3"
          onSubmit={(event) => {
            event.preventDefault()
            void lookup(query)
          }}
        >
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Novel ID or NovelHub link"
            aria-label="NovelHub novel ID or link"
            data-testid="novelhub-id-input"
            className="hit-target min-w-0 flex-1 rounded-md bg-bg px-3 py-2 text-sm text-text ring-1 ring-white/10 placeholder:text-text-subtle focus:outline-none focus:ring-accent/60"
          />
          <button
            type="submit"
            disabled={previewLoading}
            data-testid="novelhub-lookup"
            className="hit-target shrink-0 cursor-pointer rounded-pill border border-border px-4 text-sm font-medium text-text transition-colors hover:border-accent disabled:cursor-default disabled:opacity-60"
          >
            {previewLoading ? 'Looking…' : 'Look up'}
          </button>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {previewError !== null ? (
            <p
              role="alert"
              data-testid="novelhub-preview-error"
              className="mb-4 flex items-start gap-2 rounded-card border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              {previewError}
            </p>
          ) : null}

          {preview !== null ? (
            <section
              aria-label="NovelHub preview"
              data-testid="novelhub-preview"
              className="mb-5 flex gap-4 rounded-card border border-white/5 bg-surface-raised p-3"
            >
              <CoverArt
                url={bookCoverUrl(preview)}
                title={preview.title}
                className="h-[132px] w-[88px] shrink-0 rounded-md"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <h3 className="truncate text-sm font-semibold text-text">{preview.title}</h3>
                {meta.length > 0 ? (
                  <p className="mt-1 text-xs text-text-subtle">{meta.join(' · ')}</p>
                ) : null}
                {preview.summary !== null && preview.summary !== undefined ? (
                  <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-text-muted">
                    {preview.summary}
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center gap-3 pt-3">
                  {blocked ? (
                    <p className="text-xs text-warning" data-testid="novelhub-preview-mature">
                      Marked 18+. Turn on adult content in Settings to add it.
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void add()}
                      disabled={importing}
                      data-testid="novelhub-add"
                      className="hit-target flex cursor-pointer items-center gap-1.5 rounded-pill btn-primary px-4 text-sm font-semibold disabled:cursor-default disabled:opacity-60"
                    >
                      {importing ? (
                        <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                      ) : (
                        <Plus aria-hidden="true" className="size-3.5" />
                      )}
                      {importing ? 'Adding…' : 'Add to library'}
                    </button>
                  )}
                  {importError !== null ? (
                    <p role="alert" className="text-xs text-danger" data-testid="novelhub-import-error">
                      {importError}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}

          <section aria-label="NovelHub catalogue">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-semibold text-text">Browse NovelHub</h3>
              {catalogLoading ? (
                <span className="flex items-center gap-1.5 text-xs text-text-subtle">
                  <Loader2 aria-hidden="true" className="size-3 animate-spin" />
                  Loading shelves…
                </span>
              ) : null}
            </div>

            {catalogError !== null ? (
              <div className="mt-3 flex items-center gap-3 rounded-card border border-white/5 bg-surface-raised px-3 py-2">
                <p className="min-w-0 flex-1 text-xs text-text-muted" data-testid="novelhub-catalog-error">
                  {catalogError}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCatalogError(null)
                    setAttempt((value) => value + 1)
                  }}
                  className="shrink-0 cursor-pointer text-xs font-medium text-accent hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : null}

            {shelves.length > 0 ? (
              <>
                <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="NovelHub shelves">
                  {shelves.map((shelf) => {
                    const selected = shelf.key === activeShelf?.key
                    return (
                      <button
                        key={shelf.key}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setShelfKey(shelf.key)}
                        data-testid={`novelhub-shelf-${shelf.key}`}
                        className={`cursor-pointer rounded-pill px-3 py-1 text-xs transition-colors ${
                          selected
                            ? 'bg-accent/15 font-medium text-accent ring-1 ring-accent/40'
                            : 'text-text-muted hover:bg-white/5 hover:text-text'
                        }`}
                      >
                        {shelf.title}
                      </button>
                    )
                  })}
                </div>

                {activeShelf !== undefined ? (
                  <ul
                    className="mt-4 flex gap-3 overflow-x-auto pb-2"
                    aria-label={activeShelf.title}
                    data-testid="novelhub-shelf-books"
                  >
                    {activeShelf.books.map((book) => (
                      <li key={book.novelId} className="shrink-0">
                        <BookCard
                          book={book}
                          onSelect={() => {
                            setQuery(book.novelId)
                            void lookup(book.novelId)
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}

            {!catalogLoading && catalogError === null && shelves.length === 0 ? (
              <p className="mt-3 text-xs text-text-subtle" data-testid="novelhub-catalog-empty">
                NovelHub returned no shelves right now. A novel ID still works.
              </p>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  )
}

function BookCard({
  book,
  onSelect
}: {
  readonly book: NovelHubBook
  readonly onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onSelect}
      data-testid={`novelhub-book-${book.novelId}`}
      className="group w-[96px] cursor-pointer text-left"
    >
      <CoverArt
        url={bookCoverUrl(book)}
        title={book.title}
        className="aspect-[2/3] w-full rounded-md transition-colors group-hover:ring-accent/60"
      />
      <span className="mt-2 line-clamp-2 text-[11px] leading-tight text-text-muted transition-colors group-hover:text-text">
        {book.title}
      </span>
    </button>
  )
}
