/**
 * Stage 6 (FR-UPD-03/09): the Updates feed.
 *
 * Each library title's chapter list comes from `discoveryDetails` (the same call Details uses,
 * which asks the engine for fresh chapters). Unread, not-downloaded chapters are grouped under
 * Today / Yesterday / Earlier by their upload date. Each row shows the cover, title and chapter
 * label with a Read action and a one-click queue-for-download action.
 *
 * The feed can be large on an old shelf (2816 chapters is not unusual), so only the first page of
 * rows renders; "Show more" reveals the rest. Renders under the shared app shell.
 */

import { Download, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { Skeleton } from '@/components/Skeleton'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'
import type { DiscoveryChapter } from '@shared/discovery'
import { groupUpdatesByDay, unreadUpdates, type UpdateRow } from '@shared/updatesFeed'

const PAGE_SIZE = 40

export function UpdatesScreen() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<readonly UpdateRow[]>([])
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [queued, setQueued] = useState<readonly number[]>([])

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      const library = await window.api.libraryList()
      if (!library.ok) {
        toast.error('Your library didn’t load', library.error.message)
        return
      }
      const chapters = new Map<number, readonly DiscoveryChapter[]>()
      for (const title of library.data) {
        const details = await window.api.discoveryDetails(title.id)
        if (details.ok) chapters.set(title.id, details.data.chapters)
      }
      const next = unreadUpdates(
        library.data.map((entry) => ({
          id: entry.id,
          title: entry.title,
          thumbnailUrl: entry.thumbnailUrl
        })),
        chapters
      )
      setRows(next)
      setVisible(PAGE_SIZE)
    } catch (error) {
      toast.error('Updates didn’t load', error instanceof Error ? error.message : String(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // An initial data load is an explicit mount action, not a render-driven reaction.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  const checkNow = useCallback(async (): Promise<void> => {
    if (checking) return
    setChecking(true)
    try {
      await load()
      toast.success('Update check complete', 'The feed is up to date.')
    } finally {
      setChecking(false)
    }
  }, [checking, load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q === '' ? rows : rows.filter((row) => row.mangaTitle.toLowerCase().includes(q))
  }, [rows, query])

  const groups = useMemo(() => groupUpdatesByDay(filtered), [filtered])
  const shown = groups.map((group) => ({ ...group, rows: group.rows.slice(0, visible) }))
  const remaining = filtered.length - shown.reduce((n, group) => n + group.rows.length, 0)

  const queue = useCallback(
    async (row: UpdateRow): Promise<void> => {
      if (queued.includes(row.chapterId)) return
      setQueued((ids) => [...ids, row.chapterId])
      try {
        const result = await window.api.downloadsEnqueue(row.chapterId)
        if (result.ok) toast.success('Queued for download', `${row.mangaTitle} · ${row.chapterName}`)
        else toast.error('Could not queue that chapter', result.error.message)
      } catch (error) {
        toast.error('Could not queue that chapter', error instanceof Error ? error.message : String(error))
      } finally {
        setQueued((ids) => ids.filter((id) => id !== row.chapterId))
      }
    },
    [queued]
  )

  if (loading) {
    return (
      <div className="relative h-full" data-testid="updates-loading">
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar testid="updates-drag-bar" className="absolute inset-x-0 top-0 border-0 bg-transparent">
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-[960px] px-6 pt-5 pb-10">
          <Skeleton className="h-16 w-full" height="auto" radius="card" />
          <Skeleton className="mt-3 h-24 w-full" height="auto" radius="card" />
          <Skeleton className="mt-2 h-24 w-full" height="auto" radius="card" />
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar
          testid="updates-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-[960px] px-6 pt-5 pb-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-1 grid size-11 shrink-0 place-items-center rounded-card border border-border bg-surface-raised text-accent">
                <RefreshCw aria-hidden="true" className="size-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl leading-8 font-semibold tracking-tight">Updates</h1>
                  <span
                    data-testid="updates-count"
                    className="rounded-pill border border-border/70 bg-surface/70 px-2.5 py-0.5 text-xs font-medium text-text-muted tabular-nums"
                  >
                    {rows.length} {rows.length === 1 ? 'chapter' : 'chapters'}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-text-muted">New chapters from the titles you follow.</p>
              </div>
            </div>
            <button
              type="button"
              data-testid="updates-check-now"
              disabled={checking}
              onClick={() => void checkNow()}
              className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-wait"
            >
              <RefreshCw aria-hidden="true" className={`size-3.5 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Checking…' : 'Check now'}
            </button>
          </div>

          {rows.length > 0 ? (
            <label className="relative mt-4 block">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setVisible(PAGE_SIZE)
                }}
                placeholder="Filter by title"
                aria-label="Filter updates by title"
                data-testid="updates-filter"
                className="hit-target w-64 rounded-pill border border-border bg-surface pr-8 pl-9 text-sm text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
              />
            </label>
          ) : null}

          {rows.length === 0 ? (
            <EmptyState
              title="You're all caught up"
              description="New chapters from your library will appear here."
              glyph={<RefreshCw aria-hidden="true" className="size-7" />}
            />
          ) : filtered.length === 0 ? (
            <div className="mt-6 rounded-card border border-border/60" data-testid="updates-filter-empty">
              <EmptyState
                title="No matching titles"
                description="No unread chapters belong to a title with that name."
                glyph={<Search aria-hidden="true" className="size-7" />}
              />
            </div>
          ) : (
            <>
              {shown.map((group) => (
                <section key={group.label} className="mt-6" data-testid="updates-group">
                  <div className="flex items-baseline gap-2 border-b border-border/60 pb-1.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
                      {group.label}
                    </h2>
                    <span className="text-[11px] text-text-subtle tabular-nums">
                      {group.rows.length} {group.rows.length === 1 ? 'chapter' : 'chapters'}
                    </span>
                  </div>
                  <ul className="mt-1 divide-y divide-white/5">
                    {group.rows.map((row) => {
                      const label = row.chapterName ||
                        (row.chapterNumber !== null ? `Chapter ${row.chapterNumber}` : 'Chapter')
                      const isQueued = queued.includes(row.chapterId)
                      return (
                        <li key={row.chapterId}>
                          <div
                            className="group flex items-center gap-3 px-1 py-2.5 transition-colors hover:bg-white/5"
                            data-testid={`updates-row-${row.chapterId}`}
                          >
                            <button
                              type="button"
                              data-testid={`updates-open-${row.chapterId}`}
                              onClick={() => navigate(`/manga/${row.mangaId}?chapter=${row.chapterId}`)}
                              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                            >
                              <span className="w-11 shrink-0 overflow-hidden rounded-sm bg-surface-raised ring-1 ring-white/5">
                                <MangaCover
                                  src={row.thumbnailUrl}
                                  title={row.mangaTitle}
                                  width={80}
                                  className="aspect-[2/3] w-full"
                                />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-text">
                                  {row.mangaTitle}
                                </span>
                                <span className="mt-0.5 block truncate text-xs text-text-subtle">
                                  {label}
                                </span>
                                {row.uploadDate !== null ? (
                                  <span className="mt-0.5 block text-[11px] text-text-subtle">
                                    {new Date(row.uploadDate).toLocaleDateString(undefined, {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric'
                                    })}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                            <button
                              type="button"
                              data-testid={`updates-download-${row.chapterId}`}
                              disabled={isQueued}
                              onClick={() => void queue(row)}
                              title="Download for offline reading"
                              aria-label={`Download ${row.mangaTitle} ${label}`}
                              className="hit-target grid size-9 shrink-0 cursor-pointer place-items-center rounded-pill border border-border text-text-subtle transition-colors hover:border-accent hover:text-text disabled:cursor-wait disabled:opacity-40"
                            >
                              <Download aria-hidden="true" className="size-4" />
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))}
              {remaining > 0 ? (
                <button
                  type="button"
                  data-testid="updates-show-more"
                  onClick={() => setVisible((count) => count + PAGE_SIZE)}
                  className="hit-target mt-5 w-full cursor-pointer rounded-pill border border-border py-2 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
                >
                  Show more · {remaining} remaining
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
