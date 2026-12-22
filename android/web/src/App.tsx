import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  YomuSource,
  fileSrc,
  friendlyError,
  hashKey,
  isNative,
  type AppSettings,
  type Chapter,
  type DownloadEntry,
  type InstalledExtension,
  type Manga,
  type NotificationPermission,
  type RepoExtension,
  type SourceInfo,
  type UpdateGroup,
} from './plugin'
import { formatDate, statusLabel, useRemoteImage } from './lib'
import {
  addHistory,
  addToLibrary,
  libraryEntryFromManga,
  loadHistory,
  loadLibrary,
  loadSourceId,
  removeFromLibrary,
  saveSourceId,
  type HistoryEntry,
  type LibraryEntry,
} from './store'

interface MangaRef {
  sourceId: string
  url: string
  title: string
  thumbnailUrl: string
}

interface ReaderArgs {
  sourceId: string
  mangaUrl: string
  mangaTitle: string
  chapterUrl: string
  chapterTitle: string
  thumbnailUrl: string
  images: string[]
  local: boolean
}

type View =
  | { kind: 'details'; sourceId: string; manga: MangaRef }
  | ({ kind: 'reader' } & ReaderArgs)
  | null

type Tab = 'browse' | 'library' | 'updates' | 'downloads' | 'more'

export default function App() {
  const [tab, setTab] = useState<Tab>('browse')
  const [view, setView] = useState<View>(null)
  const [sources, setSources] = useState<SourceInfo[]>([])
  const [sourcesState, setSourcesState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [sourcesError, setSourcesError] = useState('')
  const [revision, setRevision] = useState(0)
  const [updates, setUpdates] = useState<UpdateGroup[]>([])

  const refreshSources = useCallback(() => {
    setSourcesState('loading')
    setSourcesError('')
    YomuSource.sources()
      .then((r) => {
        setSources(r.data)
        setSourcesState('ready')
      })
      .catch((e) => {
        setSourcesError(friendlyError(e))
        setSourcesState('error')
      })
  }, [])

  useEffect(() => {
    refreshSources()
  }, [refreshSources])

  const bump = useCallback(() => setRevision((n) => n + 1), [])

  const refreshUpdates = useCallback(() => {
    YomuSource.updates()
      .then((r) => setUpdates(r.data))
      .catch(() => {
        // The Updates tab shows its own error state; the badge just stays as it was.
      })
  }, [])

  useEffect(() => {
    refreshUpdates()
  }, [refreshUpdates, revision])

  const unseen = updates.reduce(
    (total, group) => total + group.chapters.filter((c) => !c.seen).length,
    0,
  )

  const openDetails = useCallback((sourceId: string, manga: MangaRef) => {
    setView({ kind: 'details', sourceId, manga })
  }, [])

  const openReader = useCallback((args: ReaderArgs) => {
    void addHistory({
      sourceId: args.sourceId,
      mangaUrl: args.mangaUrl,
      mangaTitle: args.mangaTitle,
      chapterUrl: args.chapterUrl,
      chapterName: args.chapterTitle,
      thumbnailUrl: args.thumbnailUrl,
    }).catch(() => {
      // History is a convenience; reading still works if it could not be saved.
    })
    setView({ kind: 'reader', ...args })
    bump()
  }, [bump])

  const closeView = useCallback(() => setView(null), [])

  /** Widget and notification taps arrive as yomuverse:// links (see DeepLinks.kt). */
  const handleLink = useCallback(
    async (url: string) => {
      try {
        const rest = url.replace(/^yomuverse:\/\//, '').split(/[?#]/)[0]
        const parts = rest.split('/').filter(Boolean)
        if (parts[0] === 'updates') {
          setView(null)
          setTab('updates')
          return
        }
        if (parts[0] === 'manga' && parts[1]) {
          const m = await YomuSource.manga({ id: parts[1] })
          if (m.data) {
            openDetails(m.data.sourceId, {
              sourceId: m.data.sourceId,
              url: m.data.url,
              title: m.data.title,
              thumbnailUrl: m.data.thumbnailUrl,
            })
          } else {
            setView(null)
            setTab('library')
          }
          return
        }
        if (parts[0] === 'read' && parts[1] && parts[2]) {
          const [m, c] = await Promise.all([
            YomuSource.manga({ id: parts[1] }),
            YomuSource.chapter({ id: parts[2] }),
          ])
          if (!m.data || !c.data) {
            setView(null)
            setTab('library')
            return
          }
          const pages = await YomuSource.pages({ sourceId: m.data.sourceId, url: c.data.url })
          const images = pages.data.map((p) => p.imageUrl).filter((u) => Boolean(u))
          if (images.length === 0) {
            openDetails(m.data.sourceId, {
              sourceId: m.data.sourceId,
              url: m.data.url,
              title: m.data.title,
              thumbnailUrl: m.data.thumbnailUrl,
            })
            return
          }
          openReader({
            sourceId: m.data.sourceId,
            mangaUrl: m.data.url,
            mangaTitle: m.data.title,
            chapterUrl: c.data.url,
            chapterTitle: c.data.name,
            thumbnailUrl: m.data.thumbnailUrl,
            images,
            local: false,
          })
        }
      } catch {
        // A link that no longer resolves leaves the app where it was.
      }
    },
    [openDetails, openReader],
  )

  useEffect(() => {
    let alive = true
    const handles: Array<{ remove: () => Promise<void> }> = []
    const keep = (h: { remove: () => Promise<void> }) => {
      if (alive) handles.push(h)
      else void h.remove()
    }
    YomuSource.addListener('storeChanged', () => bump())
      .then(keep)
      .catch(() => {})
    YomuSource.addListener('deepLink', (e) => void handleLink(e.url))
      .then(keep)
      .catch(() => {})
    YomuSource.takeDeepLink()
      .then((r) => {
        if (alive && r.data) void handleLink(r.data)
      })
      .catch(() => {})
    return () => {
      alive = false
      handles.forEach((h) => void h.remove())
    }
  }, [bump, handleLink])

  return (
    <div className="app">
      <header className="topbar">
        {view ? (
          <button className="topbar-back" onClick={closeView}>
            ‹ Back
          </button>
        ) : (
          <span className="brand">YomuVerse</span>
        )}
        {view && (
          <span className="topbar-title">
            {view.kind === 'details' ? view.manga.title : view.chapterTitle}
          </span>
        )}
      </header>

      {!isNative() && (
        <div className="banner">This build runs inside the YomuVerse Android app.</div>
      )}

      <main className="content">
        {view?.kind === 'details' && (
          <DetailsScreen
            key={`${view.sourceId}:${view.manga.url}`}
            sourceId={view.sourceId}
            manga={view.manga}
            onRead={openReader}
            onChanged={bump}
          />
        )}
        {view?.kind === 'reader' && (
          <ReaderScreen
            images={view.images}
            local={view.local}
            mangaTitle={view.mangaTitle}
            chapterTitle={view.chapterTitle}
          />
        )}
        {!view && tab === 'browse' && (
          <BrowseScreen
            sources={sources}
            state={sourcesState}
            error={sourcesError}
            onRetry={refreshSources}
            onOpen={openDetails}
          />
        )}
        {!view && tab === 'library' && (
          <LibraryScreen revision={revision} onOpen={openDetails} onChange={bump} />
        )}
        {!view && tab === 'updates' && (
          <UpdatesScreen revision={revision} onOpen={openDetails} onChanged={bump} />
        )}
        {!view && tab === 'downloads' && (
          <DownloadsScreen revision={revision} onRead={openReader} onChange={bump} />
        )}
        {!view && tab === 'more' && <MoreScreen sources={sources} onChanged={refreshSources} />}
      </main>

      {!view && (
        <nav className="bottom-nav">
          <NavButton active={tab === 'browse'} label="Browse" onClick={() => setTab('browse')} />
          <NavButton active={tab === 'library'} label="Library" onClick={() => setTab('library')} />
          <NavButton
            active={tab === 'updates'}
            label={unseen > 0 ? `Updates · ${unseen}` : 'Updates'}
            onClick={() => setTab('updates')}
          />
          <NavButton active={tab === 'downloads'} label="Downloads" onClick={() => setTab('downloads')} />
          <NavButton active={tab === 'more'} label="More" onClick={() => setTab('more')} />
        </nav>
      )}
    </div>
  )
}

function NavButton({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button className={active ? 'nav-btn active' : 'nav-btn'} aria-current={active ? 'page' : undefined} onClick={onClick}>
      {label}
    </button>
  )
}

function Cover({ url, title }: { url: string; title: string }) {
  const src = useRemoteImage(url)
  return (
    <div className="cover">
      {src ? (
        <img src={src} alt={title} loading="lazy" />
      ) : (
        <span className="cover-fallback">{title.slice(0, 1).toUpperCase()}</span>
      )}
    </div>
  )
}

function MangaCard({ title, thumbnailUrl, onOpen }: { title: string; thumbnailUrl: string; onOpen: () => void }) {
  return (
    <button className="card" onClick={onOpen}>
      <Cover url={thumbnailUrl} title={title} />
      <span className="card-title">{title}</span>
    </button>
  )
}

function BrowseScreen({
  sources,
  state,
  error,
  onRetry,
  onOpen,
}: {
  sources: SourceInfo[]
  state: 'loading' | 'ready' | 'error'
  error: string
  onRetry: () => void
  onOpen: (sourceId: string, manga: MangaRef) => void
}) {
  const [sourceId, setSourceId] = useState(loadSourceId())
  const [mode, setMode] = useState<'popular' | 'latest' | 'search'>('popular')
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [nonce, setNonce] = useState(0)
  const [items, setItems] = useState<Manga[]>([])
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [listError, setListError] = useState('')

  useEffect(() => {
    if (sources.length === 0) return
    if (!sources.some((s) => s.id === sourceId)) {
      setSourceId(sources[0].id)
      saveSourceId(sources[0].id)
    }
  }, [sources, sourceId])

  const request = useCallback(
    async (nextPage: number, replace: boolean) => {
      if (!sourceId || state !== 'ready') return
      setBusy(true)
      setListError('')
      try {
        const result =
          mode === 'search'
            ? await YomuSource.search({ sourceId, query: submitted, page: nextPage })
            : mode === 'latest'
              ? await YomuSource.latest({ sourceId, page: nextPage })
              : await YomuSource.popular({ sourceId, page: nextPage })
        const list = result.data.mangas
        setItems((prev) => (replace ? list : [...prev, ...list]))
        setHasMore(result.data.hasNextPage)
        setPage(nextPage)
      } catch (e) {
        setListError(friendlyError(e))
      } finally {
        setBusy(false)
      }
    },
    [sourceId, state, mode, submitted],
  )

  useEffect(() => {
    setItems([])
    setHasMore(false)
    setPage(1)
    void request(1, true)
  }, [request, nonce])

  const submitSearch = (e: FormEvent) => {
    e.preventDefault()
    setMode('search')
    setSubmitted(query.trim())
    setNonce((n) => n + 1)
  }

  if (state === 'loading') {
    return (
      <div className="state">
        <p className="muted">Loading sources…</p>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="state">
        <p className="error-text">{error}</p>
        <button className="btn" onClick={onRetry}>
          Retry
        </button>
      </div>
    )
  }

  if (sources.length === 0) {
    return (
      <div className="state">
        <p className="muted">No sources yet.</p>
        <p className="muted small">Install a source extension on the More tab, then come back.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="browse-controls">
        <label className="field">
          <span className="field-label">Source</span>
          <select
            value={sourceId}
            onChange={(e) => {
              setSourceId(e.target.value)
              saveSourceId(e.target.value)
            }}
          >
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.lang}
              </option>
            ))}
          </select>
        </label>
        <div className="segmented">
          <button
            className={mode === 'popular' ? 'seg active' : 'seg'}
            onClick={() => {
              setMode('popular')
              setSubmitted('')
            }}
          >
            Popular
          </button>
          <button
            className={mode === 'latest' ? 'seg active' : 'seg'}
            onClick={() => {
              setMode('latest')
              setSubmitted('')
            }}
          >
            Latest
          </button>
        </div>
        <form className="search-row" onSubmit={submitSearch}>
          <input
            type="search"
            value={query}
            placeholder="Search titles…"
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="btn primary" type="submit" disabled={busy}>
            Search
          </button>
        </form>
      </div>

      {listError && (
        <div className="inline-error">
          <span className="error-text">{listError}</span>
          <button
            className="link"
            onClick={() => void request(items.length === 0 ? 1 : page + 1, items.length === 0)}
          >
            Retry
          </button>
        </div>
      )}

      {busy && items.length === 0 ? (
        <div className="state">
          <p className="muted">Loading titles…</p>
        </div>
      ) : items.length === 0 ? (
        <div className="state">
          <p className="muted">{mode === 'search' ? 'No titles matched that search.' : 'No titles found.'}</p>
        </div>
      ) : (
        <>
          <div className="grid">
            {items.map((m) => (
              <MangaCard
                key={`${m.sourceId}:${m.url}`}
                title={m.title}
                thumbnailUrl={m.thumbnailUrl}
                onOpen={() =>
                  onOpen(m.sourceId, {
                    sourceId: m.sourceId,
                    url: m.url,
                    title: m.title,
                    thumbnailUrl: m.thumbnailUrl,
                  })
                }
              />
            ))}
          </div>
          {hasMore && (
            <button className="btn load-more" disabled={busy} onClick={() => void request(page + 1, false)}>
              {busy ? 'Loading…' : 'Load more'}
            </button>
          )}
        </>
      )}
    </div>
  )
}

function DetailsScreen({
  sourceId,
  manga,
  onRead,
  onChanged,
}: {
  sourceId: string
  manga: MangaRef
  onRead: (args: ReaderArgs) => void
  onChanged: () => void
}) {
  const [info, setInfo] = useState<Manga | null>(null)
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [note, setNote] = useState('')
  const [opening, setOpening] = useState('')
  const [downloading, setDownloading] = useState('')
  const [inLibrary, setInLibrary] = useState(false)

  const load = useCallback(() => {
    let alive = true
    setBusy(true)
    setError('')
    loadLibrary()
      .then((lib) => {
        if (alive) setInLibrary(lib.some((e) => e.sourceId === sourceId && e.url === manga.url))
      })
      .catch(() => {
        // The library check is best-effort; the details still load.
      })
    Promise.all([
      YomuSource.details({ sourceId, url: manga.url }),
      YomuSource.chapters({ sourceId, url: manga.url }),
    ])
      .then(([detail, chapterResult]) => {
        if (!alive) return
        setInfo(detail.data)
        setChapters(
          [...chapterResult.data].sort((a, b) =>
            a.number === b.number ? a.name.localeCompare(b.name) : a.number - b.number,
          ),
        )
        setBusy(false)
      })
      .catch((e) => {
        if (!alive) return
        setError(friendlyError(e))
        setBusy(false)
      })
    return () => {
      alive = false
    }
  }, [sourceId, manga.url])

  useEffect(() => load(), [load])

  const toggleLibrary = async () => {
    setActionError('')
    try {
      if (inLibrary) {
        await removeFromLibrary(manga)
        setInLibrary(false)
      } else {
        await addToLibrary(
          info
            ? libraryEntryFromManga(info)
            : libraryEntryFromManga({
                sourceId,
                url: manga.url,
                title: manga.title,
                author: '',
                artist: '',
                description: '',
                genres: [],
                status: 0,
                thumbnailUrl: manga.thumbnailUrl,
                initialized: false,
              }),
        )
        setInLibrary(true)
      }
      onChanged()
    } catch (e) {
      setActionError(friendlyError(e))
    }
  }

  const openChapter = async (chapter: Chapter) => {
    setOpening(chapter.url)
    setActionError('')
    setNote('')
    try {
      const r = await YomuSource.pages({ sourceId, url: chapter.url })
      const images = r.data.map((p) => p.imageUrl).filter((u) => Boolean(u))
      if (images.length === 0) throw new Error('This chapter returned no pages.')
      const title = info?.title ?? manga.title
      onRead({
        sourceId,
        mangaUrl: manga.url,
        mangaTitle: title,
        chapterUrl: chapter.url,
        chapterTitle: chapter.name,
        thumbnailUrl: info?.thumbnailUrl ?? manga.thumbnailUrl,
        images,
        local: false,
      })
    } catch (e) {
      setActionError(friendlyError(e))
    } finally {
      setOpening('')
    }
  }

  const downloadChapter = async (chapter: Chapter) => {
    setDownloading(chapter.url)
    setActionError('')
    setNote('')
    try {
      const r = await YomuSource.pages({ sourceId, url: chapter.url })
      const urls = r.data.map((p) => p.imageUrl).filter((u) => Boolean(u))
      if (urls.length === 0) throw new Error('This chapter returned no pages.')
      const title = info?.title ?? manga.title
      await YomuSource.downloadChapter({
        key: hashKey(`${sourceId}:${chapter.url}`),
        mangaTitle: title,
        chapterTitle: chapter.name,
        sourceId,
        mangaUrl: manga.url,
        chapterUrl: chapter.url,
        pages: urls,
      })
      setNote(`Saved "${chapter.name}" for offline reading.`)
      onChanged()
    } catch (e) {
      setActionError(friendlyError(e))
    } finally {
      setDownloading('')
    }
  }

  if (busy) {
    return (
      <div className="state">
        <p className="muted">Loading title…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="state">
        <p className="error-text">{error}</p>
        <button className="btn" onClick={load}>
          Retry
        </button>
      </div>
    )
  }

  const title = info?.title ?? manga.title
  const authorLine = [info?.author, info?.artist].filter((v) => v && v.length > 0).join(' · ')

  return (
    <div className="details">
      <div className="details-head">
        <div className="details-cover">
          <Cover url={info?.thumbnailUrl ?? manga.thumbnailUrl} title={title} />
        </div>
        <div className="details-meta">
          <h1>{title}</h1>
          {authorLine && <p className="muted small">{authorLine}</p>}
          <p className="muted small">
            {statusLabel(info?.status ?? 0)} · {chapters.length} chapters
          </p>
          <button className={inLibrary ? 'btn' : 'btn primary'} onClick={() => void toggleLibrary()}>
            {inLibrary ? 'Remove from library' : 'Add to library'}
          </button>
        </div>
      </div>

      {info?.description ? <p className="description">{info.description}</p> : null}
      {info && info.genres.length > 0 && (
        <div className="chips">
          {info.genres.map((g) => (
            <span className="chip" key={g}>
              {g}
            </span>
          ))}
        </div>
      )}

      {actionError && <p className="error-text">{actionError}</p>}
      {note && <p className="note-text">{note}</p>}

      <h2 className="section-title">Chapters</h2>
      {chapters.length === 0 ? (
        <p className="muted">This title has no chapters.</p>
      ) : (
        <ul className="chapter-list">
          {chapters.map((c) => (
            <li key={c.url} className="chapter-row">
              <button
                className="chapter-open"
                disabled={opening !== '' || downloading !== ''}
                onClick={() => void openChapter(c)}
              >
                <span className="chapter-name">{c.name}</span>
                <span className="muted small">{opening === c.url ? 'Opening…' : formatDate(c.dateUpload)}</span>
              </button>
              <button
                className="chapter-download"
                disabled={opening !== '' || downloading !== ''}
                onClick={() => void downloadChapter(c)}
              >
                {downloading === c.url ? 'Saving…' : 'Download'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ReaderImage({ src, local, index }: { src: string; local: boolean; index: number }) {
  const remote = useRemoteImage(local ? undefined : src)
  const [failed, setFailed] = useState(false)
  const resolved = local ? fileSrc(src) : remote

  if (failed) {
    return (
      <div className="page-error">
        Page {index + 1} could not be shown.{' '}
        <button className="link" onClick={() => setFailed(false)}>
          Retry
        </button>
      </div>
    )
  }

  if (!resolved) {
    return <div className="page-loading">Loading page {index + 1}…</div>
  }

  return (
    <div className="page">
      <img src={resolved} alt={`Page ${index + 1}`} onError={() => setFailed(true)} />
    </div>
  )
}

function ReaderScreen({
  images,
  local,
  mangaTitle,
  chapterTitle,
}: {
  images: string[]
  local: boolean
  mangaTitle: string
  chapterTitle: string
}) {
  return (
    <div className="reader">
      <div className="reader-head">
        <p className="muted small">{mangaTitle}</p>
        <p className="reader-chapter">{chapterTitle}</p>
      </div>
      {images.map((src, index) => (
        <ReaderImage key={`${index}:${src}`} src={src} local={local} index={index} />
      ))}
    </div>
  )
}

function LibraryScreen({
  revision,
  onOpen,
  onChange,
}: {
  revision: number
  onOpen: (sourceId: string, manga: MangaRef) => void
  onChange: () => void
}) {
  const [library, setLibrary] = useState<LibraryEntry[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [removeError, setRemoveError] = useState('')
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let alive = true
    setError('')
    Promise.all([loadLibrary(), loadHistory()])
      .then(([lib, hist]) => {
        if (!alive) return
        setLibrary(lib)
        setHistory(hist)
        setState('ready')
      })
      .catch((e) => {
        if (!alive) return
        setError(friendlyError(e))
        setState('error')
      })
    return () => {
      alive = false
    }
  }, [revision, nonce])

  if (state === 'loading') {
    return (
      <div className="state">
        <p className="muted">Loading your library…</p>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="state">
        <p className="error-text">{error}</p>
        <button
          className="btn"
          onClick={() => {
            setState('loading')
            setNonce((n) => n + 1)
          }}
        >
          Retry
        </button>
      </div>
    )
  }

  if (library.length === 0 && history.length === 0) {
    return (
      <div className="state">
        <p className="muted">Your library is empty.</p>
        <p className="muted small">Add a title from Browse and it will be saved here.</p>
      </div>
    )
  }

  const remove = (entry: LibraryEntry) => {
    setRemoveError('')
    removeFromLibrary(entry)
      .then(() => onChange())
      .catch((e) => setRemoveError(friendlyError(e)))
  }

  return (
    <div>
      {removeError && <p className="error-text">{removeError}</p>}
      {history.length > 0 && (
        <>
          <h2 className="section-title">Continue reading</h2>
          <ul className="plain-list">
            {history.slice(0, 5).map((h) => (
              <li key={`${h.sourceId}:${h.chapterUrl}`}>
                <button
                  className="list-row"
                  onClick={() =>
                    onOpen(h.sourceId, {
                      sourceId: h.sourceId,
                      url: h.mangaUrl,
                      title: h.mangaTitle,
                      thumbnailUrl: h.thumbnailUrl,
                    })
                  }
                >
                  <span>{h.mangaTitle}</span>
                  <span className="muted small">{h.chapterName}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {library.length > 0 && (
        <>
          <h2 className="section-title">Saved · {library.length}</h2>
          <div className="grid">
            {library.map((entry) => (
              <div className="grid-item" key={`${entry.sourceId}:${entry.url}`}>
                <MangaCard
                  title={entry.title}
                  thumbnailUrl={entry.thumbnailUrl}
                  onOpen={() => onOpen(entry.sourceId, entry)}
                />
                <button className="link" onClick={() => remove(entry)}>
                  Remove
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

const INTERVAL_CHOICES = [6, 12, 24]

function UpdatesScreen({
  revision,
  onOpen,
  onChanged,
}: {
  revision: number
  onOpen: (sourceId: string, manga: MangaRef) => void
  onChanged: () => void
}) {
  const [groups, setGroups] = useState<UpdateGroup[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [permission, setPermission] = useState<NotificationPermission>('prompt')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [actionError, setActionError] = useState('')
  const [nonce, setNonce] = useState(0)

  const load = useCallback(() => {
    setError('')
    Promise.all([
      YomuSource.updates(),
      YomuSource.getSettings(),
      YomuSource.notificationPermission(),
    ])
      .then(([u, s, p]) => {
        setGroups(u.data)
        setSettings(s.data)
        setPermission(p.data)
        setState('ready')
      })
      .catch((e) => {
        setError(friendlyError(e))
        setState('error')
      })
  }, [])

  useEffect(() => {
    load()
  }, [load, revision, nonce])

  // Opening the list is reading the updates: clear the badge and the notifications once.
  useEffect(() => {
    if (state !== 'ready') return
    if (!groups.some((g) => g.chapters.some((c) => !c.seen))) return
    YomuSource.markUpdatesSeen()
      .then((r) => {
        setGroups(r.data)
        onChanged()
      })
      .catch(() => {
        // The list is still readable; the badge clears on the next open.
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, groups])

  const turnOnNotifications = async () => {
    setActionError('')
    try {
      const r = await YomuSource.requestNotifications()
      setPermission(r.data)
    } catch (e) {
      setActionError(friendlyError(e))
    }
  }

  const saveSettings = async (next: AppSettings) => {
    setActionError('')
    setNote('')
    setSettings(next)
    try {
      const r = await YomuSource.saveSettings({
        backgroundChecks: next.backgroundChecks,
        intervalHours: next.intervalHours,
        wifiOnly: next.wifiOnly,
      })
      setSettings(r.data)
    } catch (e) {
      setActionError(friendlyError(e))
      load()
    }
  }

  const toggleChecks = async (on: boolean) => {
    if (!settings) return
    if (on && permission !== 'granted') await turnOnNotifications()
    await saveSettings({ ...settings, backgroundChecks: on })
  }

  const checkNow = async () => {
    setBusy(true)
    setNote('')
    setActionError('')
    try {
      const r = await YomuSource.checkUpdates()
      const o = r.data
      if (o.error && o.checked === 0) {
        setActionError(o.error)
      } else {
        const parts = [`Checked ${o.checked} ${o.checked === 1 ? 'title' : 'titles'}`]
        parts.push(
          o.newChapters > 0
            ? `${o.newChapters} new ${o.newChapters === 1 ? 'chapter' : 'chapters'}`
            : 'no new chapters',
        )
        if (o.failed > 0) parts.push(`${o.failed} could not be checked`)
        setNote(parts.join(' · '))
      }
      load()
    } catch (e) {
      setActionError(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  const lastCheckText = settings?.lastCheckAt
    ? `Last checked ${new Date(settings.lastCheckAt).toLocaleString()}`
    : 'Never checked yet'

  return (
    <div>
      <h2 className="section-title">New chapters</h2>
      {actionError && <p className="error-text">{actionError}</p>}
      {note && <p className="note-text">{note}</p>}

      <div className="panel">
        {permission !== 'granted' && (
          <div className="permission-box">
            <p className="small">
              {permission === 'denied'
                ? 'Notifications are turned off for YomuVerse in Android settings. Turn them on there to get chapter alerts.'
                : 'Turn on notifications so YomuVerse can tell you when a title in your library has new chapters.'}
            </p>
            {permission !== 'denied' && (
              <button className="btn primary" onClick={() => void turnOnNotifications()}>
                Turn on notifications
              </button>
            )}
          </div>
        )}

        {settings && (
          <>
            <label className="check-row">
              <input
                type="checkbox"
                checked={settings.backgroundChecks}
                onChange={(e) => void toggleChecks(e.target.checked)}
              />
              <span>
                <span className="check-title">Check for new chapters in the background</span>
                <span className="muted small">Runs only when this option is on.</span>
              </span>
            </label>

            {settings.backgroundChecks && (
              <>
                <label className="field">
                  <span className="field-label">Check every</span>
                  <select
                    value={settings.intervalHours}
                    onChange={(e) =>
                      void saveSettings({ ...settings, intervalHours: Number(e.target.value) })
                    }
                  >
                    {INTERVAL_CHOICES.map((h) => (
                      <option key={h} value={h}>
                        {h} hours
                      </option>
                    ))}
                  </select>
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={settings.wifiOnly}
                    onChange={(e) => void saveSettings({ ...settings, wifiOnly: e.target.checked })}
                  />
                  <span>
                    <span className="check-title">Only on Wi-Fi</span>
                    <span className="muted small">Skip checks on mobile data.</span>
                  </span>
                </label>
              </>
            )}

            <div className="panel-footer">
              <span className="muted small">{lastCheckText}</span>
              <button className="btn" disabled={busy} onClick={() => void checkNow()}>
                {busy ? 'Checking…' : 'Check now'}
              </button>
            </div>
          </>
        )}
      </div>

      {state === 'loading' ? (
        <div className="state">
          <p className="muted">Loading updates…</p>
        </div>
      ) : state === 'error' ? (
        <div className="state">
          <p className="error-text">{error}</p>
          <button
            className="btn"
            onClick={() => {
              setState('loading')
              setNonce((n) => n + 1)
            }}
          >
            Retry
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className="state">
          <p className="muted">No new chapters yet.</p>
          <p className="muted small">
            Add titles to your library, then tap Check now. YomuVerse will list new chapters here.
          </p>
        </div>
      ) : (
        <ul className="plain-list">
          {groups.map((g) => (
            <li key={g.mangaId}>
              <button
                className="update-row"
                onClick={() =>
                  onOpen(g.sourceId, {
                    sourceId: g.sourceId,
                    url: g.url,
                    title: g.title,
                    thumbnailUrl: g.thumbnailUrl,
                  })
                }
              >
                <Cover url={g.thumbnailUrl} title={g.title} />
                <span className="update-text">
                  <span className="chapter-name">{g.title}</span>
                  {g.chapters.slice(0, 3).map((c) => (
                    <span className="muted small" key={c.chapterId}>
                      {c.seen ? '' : 'New · '}
                      {c.name}
                    </span>
                  ))}
                  {g.chapters.length > 3 && (
                    <span className="muted small">+{g.chapters.length - 3} more</span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function DownloadsScreen({
  revision,
  onRead,
  onChange,
}: {
  revision: number
  onRead: (args: ReaderArgs) => void
  onChange: () => void
}) {
  const [items, setItems] = useState<DownloadEntry[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [busyKey, setBusyKey] = useState('')

  const refresh = useCallback(() => {
    setState('loading')
    setError('')
    YomuSource.listDownloads()
      .then((r) => {
        setItems([...r.data].sort((a, b) => b.savedAt - a.savedAt))
        setState('ready')
      })
      .catch((e) => {
        setError(friendlyError(e))
        setState('error')
      })
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh, revision])

  const open = (entry: DownloadEntry) => {
    onRead({
      sourceId: entry.sourceId,
      mangaUrl: entry.mangaUrl,
      mangaTitle: entry.mangaTitle,
      chapterUrl: entry.chapterUrl,
      chapterTitle: entry.chapterTitle,
      thumbnailUrl: '',
      images: entry.files,
      local: true,
    })
  }

  const remove = async (entry: DownloadEntry) => {
    setBusyKey(entry.key)
    setError('')
    try {
      const r = await YomuSource.deleteDownload({ key: entry.key })
      setItems([...r.data].sort((a, b) => b.savedAt - a.savedAt))
      onChange()
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusyKey('')
    }
  }

  if (state === 'loading') {
    return (
      <div className="state">
        <p className="muted">Loading downloads…</p>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="state">
        <p className="error-text">{error}</p>
        <button className="btn" onClick={refresh}>
          Retry
        </button>
      </div>
    )
  }

  if (items.length === 0) {
    return (
      <div className="state">
        <p className="muted">No downloaded chapters yet.</p>
        <p className="muted small">Download a chapter from a title's chapter list to read it offline.</p>
      </div>
    )
  }

  return (
    <ul className="plain-list">
      {items.map((entry) => (
        <li key={entry.key} className="chapter-row">
          <button className="chapter-open" onClick={() => open(entry)}>
            <span className="chapter-name">{entry.mangaTitle}</span>
            <span className="muted small">
              {entry.chapterTitle} · {entry.files.length} pages
            </span>
          </button>
          <button
            className="chapter-download"
            disabled={busyKey !== ''}
            onClick={() => void remove(entry)}
          >
            {busyKey === entry.key ? 'Removing…' : 'Delete'}
          </button>
        </li>
      ))}
    </ul>
  )
}

const REPO_PAGE_SIZE = 30

function ReposPanel({
  installed,
  onInstalled,
}: {
  installed: InstalledExtension[]
  onInstalled: () => void
}) {
  const [repos, setRepos] = useState<string[]>([])
  const [reposState, setReposState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [reposError, setReposError] = useState('')
  const [repoUrl, setRepoUrl] = useState('')
  const [repoBusy, setRepoBusy] = useState(false)
  const [note, setNote] = useState('')

  const [items, setItems] = useState<RepoExtension[]>([])
  const [browseState, setBrowseState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [browseError, setBrowseError] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(REPO_PAGE_SIZE)
  const [installing, setInstalling] = useState('')
  const [installError, setInstallError] = useState('')

  const loadRepos = useCallback(() => {
    setReposState('loading')
    setReposError('')
    YomuSource.repos()
      .then((r) => {
        setRepos(r.data)
        setReposState('ready')
      })
      .catch((e) => {
        setReposError(friendlyError(e))
        setReposState('error')
      })
  }, [])

  const browse = useCallback(() => {
    setBrowseState('loading')
    setBrowseError('')
    YomuSource.repoExtensions()
      .then((r) => {
        const sorted = [...r.data].sort((a, b) => a.name.localeCompare(b.name))
        setItems(sorted)
        setLimit(REPO_PAGE_SIZE)
        setBrowseState('ready')
      })
      .catch((e) => {
        setBrowseError(friendlyError(e))
        setBrowseState('error')
      })
  }, [])

  useEffect(() => {
    loadRepos()
    browse()
  }, [loadRepos, browse])

  const addRepo = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = repoUrl.trim()
    if (!trimmed) return
    setRepoBusy(true)
    setReposError('')
    setNote('')
    try {
      const r = await YomuSource.addRepo({ url: trimmed })
      setRepos(r.data)
      setRepoUrl('')
      setReposState('ready')
      browse()
    } catch (err) {
      setReposError(friendlyError(err))
    } finally {
      setRepoBusy(false)
    }
  }

  const removeRepo = async (url: string) => {
    setRepoBusy(true)
    setReposError('')
    setNote('')
    try {
      const r = await YomuSource.removeRepo({ url })
      setRepos(r.data)
      setReposState('ready')
      browse()
    } catch (err) {
      setReposError(friendlyError(err))
    } finally {
      setRepoBusy(false)
    }
  }

  const installItem = async (item: RepoExtension) => {
    if (!item.apkUrl) return
    setInstalling(item.packageName)
    setInstallError('')
    setNote('')
    try {
      const r = await YomuSource.installExtension({ url: item.apkUrl })
      setNote(`Installed ${item.name} (${r.data}).`)
      onInstalled()
    } catch (err) {
      setInstallError(friendlyError(err))
    } finally {
      setInstalling('')
    }
  }

  const needle = query.trim().toLowerCase()
  const filtered =
    needle === ''
      ? items
      : items.filter(
          (i) =>
            i.name.toLowerCase().includes(needle) ||
            i.lang.toLowerCase().includes(needle) ||
            i.sourceNames.some((n) => n.toLowerCase().includes(needle)),
        )
  const installedPkgs = new Set(installed.map((i) => i.packageName))
  const shown = filtered.slice(0, limit)

  return (
    <div>
      <h2 className="section-title">Extension repositories</h2>
      {reposState === 'loading' ? (
        <p className="muted">Loading repositories…</p>
      ) : reposState === 'error' ? (
        <button className="btn" onClick={loadRepos}>
          Retry
        </button>
      ) : (
        <ul className="plain-list">
          {repos.map((r) => (
            <li key={r} className="list-row static">
              <span className="repo-url">{r}</span>
              <button className="chapter-download" disabled={repoBusy} onClick={() => void removeRepo(r)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="install-form" onSubmit={addRepo}>
        <input
          type="url"
          value={repoUrl}
          placeholder="Repository index.json link"
          onChange={(e) => setRepoUrl(e.target.value)}
        />
        <button className="btn" type="submit" disabled={repoBusy || repoUrl.trim() === ''}>
          Add
        </button>
      </form>
      {reposError && <p className="error-text">{reposError}</p>}

      <h3 className="section-subtitle">Browse extensions</h3>
      <div className="search-row">
        <input
          type="search"
          value={query}
          placeholder="Filter by name or language"
          onChange={(e) => {
            setQuery(e.target.value)
            setLimit(REPO_PAGE_SIZE)
          }}
        />
      </div>
      {note && <p className="note-text">{note}</p>}
      {installError && <p className="error-text">{installError}</p>}
      {browseState === 'loading' || browseState === 'idle' ? (
        <p className="muted">Loading extensions from repositories…</p>
      ) : browseState === 'error' ? (
        <>
          <p className="error-text">{browseError}</p>
          <button className="btn" onClick={browse}>
            Retry
          </button>
        </>
      ) : items.length === 0 ? (
        <p className="muted small">No extensions found in the repositories.</p>
      ) : filtered.length === 0 ? (
        <p className="muted small">No extension matches “{query.trim()}”.</p>
      ) : (
        <>
          <p className="muted small">
            {filtered.length} extension{filtered.length === 1 ? '' : 's'}
            {needle === '' ? '' : ` matching “${query.trim()}”`}
          </p>
          <ul className="plain-list">
            {shown.map((item) => {
              const isInstalled = installedPkgs.has(item.packageName)
              const busy = installing === item.packageName
              return (
                <li key={item.packageName} className="chapter-row">
                  <div className="chapter-open static">
                    <span className="chapter-name">
                      {item.name}
                      {item.nsfw && <span className="nsfw-badge">18+</span>}
                    </span>
                    <span className="muted small">
                      {item.lang} · v{item.versionName} · {item.sourceCount} source
                      {item.sourceCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  {isInstalled ? (
                    <span className="muted small">Installed</span>
                  ) : (
                    <button
                      className="chapter-download"
                      disabled={busy || installing !== '' || !item.apkUrl}
                      onClick={() => void installItem(item)}
                    >
                      {busy ? 'Installing…' : 'Install'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          {filtered.length > shown.length && (
            <div className="load-more">
              <button className="btn" onClick={() => setLimit((n) => n + REPO_PAGE_SIZE)}>
                Show more ({filtered.length - shown.length} left)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function MoreScreen({ sources, onChanged }: { sources: SourceInfo[]; onChanged: () => void }) {
  const [installed, setInstalled] = useState<InstalledExtension[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const refresh = useCallback(() => {
    setState('loading')
    setError('')
    YomuSource.installed()
      .then((r) => {
        setInstalled(r.data)
        setState('ready')
      })
      .catch((e) => {
        setError(friendlyError(e))
        setState('error')
      })
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const install = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      const r = await YomuSource.installExtension({ url: trimmed })
      setNote(`Installed ${r.data}.`)
      setUrl('')
      refresh()
      onChanged()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (packageName: string) => {
    setBusy(true)
    setError('')
    setNote('')
    try {
      const r = await YomuSource.removeExtension({ packageName })
      setInstalled(r.data)
      onChanged()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h2 className="section-title">Source extensions</h2>
      <form className="install-form" onSubmit={install}>
        <input
          type="url"
          value={url}
          placeholder="Extension APK link"
          onChange={(e) => setUrl(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={busy || url.trim() === ''}>
          {busy ? 'Working…' : 'Install'}
        </button>
      </form>
      {error && <p className="error-text">{error}</p>}
      {note && <p className="note-text">{note}</p>}

      {state === 'loading' ? (
        <p className="muted">Loading extensions…</p>
      ) : state === 'error' ? (
        <button className="btn" onClick={refresh}>
          Retry
        </button>
      ) : installed.length === 0 ? (
        <p className="muted small">No extensions installed yet.</p>
      ) : (
        <ul className="plain-list">
          {installed.map((ext) => (
            <li key={ext.packageName} className="chapter-row">
              <div className="chapter-open static">
                <span className="chapter-name">{ext.name}</span>
                <span className="muted small">{ext.versionName}</span>
              </div>
              <button className="chapter-download" disabled={busy} onClick={() => void remove(ext.packageName)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <h2 className="section-title">Sources · {sources.length}</h2>
      {sources.length === 0 ? (
        <p className="muted small">Install an extension above to see its sources here.</p>
      ) : (
        <ul className="plain-list">
          {sources.slice(0, 30).map((s) => (
            <li key={s.id} className="list-row static">
              <span>{s.name}</span>
              <span className="muted small">{s.lang}</span>
            </li>
          ))}
        </ul>
      )}

      <ReposPanel
        installed={installed}
        onInstalled={() => {
          refresh()
          onChanged()
        }}
      />

      <h2 className="section-title">Home-screen widgets</h2>
      <p className="muted small">
        YomuVerse has three widgets you can add from your launcher's widget picker: Latest updates,
        Continue reading and New chapters. Tapping an item opens it in the app.
      </p>

      <h2 className="section-title">About</h2>
      <p className="muted small">
        YomuVerse for Android · standalone app. Library, reading history and downloads stay on this
        phone.
      </p>
    </div>
  )
}
