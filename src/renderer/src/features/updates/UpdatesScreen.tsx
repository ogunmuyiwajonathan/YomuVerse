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

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Loader2, RefreshCw, Search } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { Skeleton } from '@/components/Skeleton'
import { ToolbarButton } from '@/components/ToolbarButton'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'
import type { DiscoveryChapter } from '@shared/discovery'
import { chunkIds, groupUpdatesByDay, groupUpdatesByManga, unreadUpdates, type UpdateRow } from '@shared/updatesFeed'

const PAGE_SIZE = 40

/** Four title fetches at a time: the old sequential loop took 4.4 s for 14 titles. */
async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++
        results[index] = await run(items[index]!)
      }
    })
  )
  return results
}

export function UpdatesScreen() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [queued, setQueued] = useState<readonly number[]>([])
  const [marking, setMarking] = useState(false)
  // Real progress from the parallel title fetches, so an empty screen never looks stalled.
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '' })

  const feed = useQuery({
    queryKey: ['updates'],
    staleTime: 60_000,
    queryFn: async (): Promise<readonly UpdateRow[]> => {
      const library = await window.api.libraryList()
      if (!library.ok) throw new Error(library.error.message)
      setProgress({ done: 0, total: library.data.length, current: '' })
      const details = await mapWithLimit(library.data, 4, async (title) => {
        const result = await window.api.discoveryDetails(title.id)
        setProgress((prev) => ({ ...prev, done: prev.done + 1, current: title.title }))
        return result
      })
      const chapters = new Map<number, readonly DiscoveryChapter[]>()
      details.forEach((detail, index) => {
        if (detail.ok) chapters.set(library.data[index]!.id, detail.data.chapters)
      })
      return unreadUpdates(
        library.data.map((entry) => ({
          id: entry.id,
          title: entry.title,
          thumbnailUrl: entry.thumbnailUrl
        })),
        chapters
      )
    }
  })
  const rows = useMemo(() => feed.data ?? [], [feed.data])
  const loading = feed.isPending
  const checking = feed.isFetching && !feed.isPending

  const checkNow = useCallback(async (): Promise<void> => {
    if (checking) return
    // Invalidate refetches in place: the feed stays on screen instead of dropping to skeletons.
    await queryClient.invalidateQueries({ queryKey: ['updates'] })
    toast.success('Update check complete', 'The feed is up to date.')
  }, [checking, queryClient])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q === '' ? rows : rows.filter((row) => row.mangaTitle.toLowerCase().includes(q))
  }, [rows, query])

  /**
   * FR-UI-06: marking read is reversible, so it gets an Undo toast rather than a confirmation.
   * Only the chapters in the current (filtered) list change; 500 ids per engine call.
   */
  const markAll = useCallback(async (): Promise<void> => {
    const ids = filtered.map((row) => row.chapterId)
    if (ids.length === 0 || marking) return
    setMarking(true)
    const refresh = async (): Promise<void> => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['updates'] }),
        queryClient.invalidateQueries({ queryKey: ['library'] })
      ])
    }
    try {
      for (const batch of chunkIds(ids)) {
        const result = await window.api.updatesMarkRead(batch, true)
        if (!result.ok) {
          toast.error('Could not mark those chapters read', result.error.message)
          return
        }
      }
      await refresh()
      toast.info(
        `${ids.length} ${ids.length === 1 ? 'chapter' : 'chapters'} marked read`,
        query.trim() === '' ? 'The whole feed was cleared.' : 'Only the filtered titles changed.',
        {
          label: 'Undo',
          run: () => {
            void (async () => {
              try {
                for (const batch of chunkIds(ids)) {
                  const undo = await window.api.updatesMarkRead(batch, false)
                  if (!undo.ok) {
                    toast.error('Could not undo that', undo.error.message)
                    return
                  }
                }
                await refresh()
                toast.success('Restored', 'Those chapters are unread again.')
              } catch (error) {
                toast.error('Could not undo that', error instanceof Error ? error.message : String(error))
              }
            })()
          }
        }
      )
    } catch (error) {
      toast.error('Could not mark those chapters read', error instanceof Error ? error.message : String(error))
    } finally {
      setMarking(false)
    }
  }, [filtered, marking, query, queryClient])

  const cards = useMemo(() => groupUpdatesByManga(filtered), [filtered])
  const groups = useMemo(
    () =>
      groupUpdatesByDay(cards.map((card) => card.latest)).map((group) => ({
        label: group.label,
        cards: group.rows.map((row) => cards.find((card) => card.mangaId === row.mangaId)!),
        chapters: group.rows.reduce((total, row) => total + (cards.find((c) => c.mangaId === row.mangaId)?.total ?? 0), 0)
      })),
    [cards]
  )
  const shown = groups.map((group) => ({ ...group, cards: group.cards.slice(0, visible) }))
  const remaining = cards.length - shown.reduce((n, group) => n + group.cards.length, 0)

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
          <div
            role="status"
            aria-live="polite"
            data-testid="updates-progress"
            className="rounded-card border border-border/70 bg-surface/90 px-4 py-4 shadow-lg backdrop-blur-xl ring-1 ring-white/5"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-accent/15 text-accent ring-1 ring-accent/30">
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-text">Checking your library…</p>
                <p data-testid="updates-progress-count" className="mt-0.5 truncate text-xs text-text-muted">
                  {progress.current ? `Reading ${progress.current}` : 'Reading your shelf'}
                </p>
              </div>
              <span className="rounded-pill border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-accent">
                {progress.total > 0 ? `${Math.round((progress.done / progress.total) * 100)}%` : '—'}
              </span>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-pill bg-black/30">
              <div
                className="h-full rounded-pill bg-accent shadow-[0_0_12px_var(--color-accent)] transition-[width] duration-200"
                style={{
                  width: progress.total > 0 ? `${(progress.done / progress.total) * 100}%` : '8%'
                }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-text-subtle">
              <span className="tabular-nums">
                {progress.total > 0 ? `${progress.done} of ${progress.total} titles checked` : 'Reading your shelf'}
              </span>
              <span className="tabular-nums">
                {progress.total > 0 ? `${progress.total - progress.done} left` : ''}
              </span>
            </div>
          </div>
          <div className="mt-4 space-y-2" aria-hidden="true">
            <div className="flex items-center gap-3 rounded-card border border-border/50 bg-surface-raised/60 p-3">
              <Skeleton className="size-12 shrink-0" height="auto" radius="card" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-1/3" height="auto" radius="pill" />
                <Skeleton className="h-3 w-1/5" height="auto" radius="pill" />
              </div>
              <Skeleton className="size-8 shrink-0" height="auto" radius="pill" />
            </div>
            <div className="flex items-center gap-3 rounded-card border border-border/50 bg-surface-raised/60 p-3">
              <Skeleton className="size-12 shrink-0" height="auto" radius="card" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-1/4" height="auto" radius="pill" />
                <Skeleton className="h-3 w-1/6" height="auto" radius="pill" />
              </div>
              <Skeleton className="size-8 shrink-0" height="auto" radius="pill" />
            </div>
            <div className="flex items-center gap-3 rounded-card border border-border/50 bg-surface-raised/60 p-3">
              <Skeleton className="size-12 shrink-0" height="auto" radius="card" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-2/5" height="auto" radius="pill" />
                <Skeleton className="h-3 w-1/4" height="auto" radius="pill" />
              </div>
              <Skeleton className="size-8 shrink-0" height="auto" radius="pill" />
            </div>
          </div>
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
                    {cards.length} {cards.length === 1 ? 'title' : 'titles'} · {rows.length} {rows.length === 1 ? 'chapter' : 'chapters'}
                  </span>
                </div>
                <p className="mt-0.5 text-sm text-text-muted">New chapters from the titles you follow.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ToolbarButton
                variant="glass"
                testId="updates-read-all"
                label={`Mark all read (${filtered.length} chapters)`}
                disabled={marking || filtered.length === 0}
                onClick={() => void markAll()}
                className="!px-3 !py-1.5 text-xs"
              >
                {marking ? 'Marking…' : 'Mark all read'}
                <span className="rounded-pill border border-border/70 bg-surface/70 px-1.5 py-0.5 text-[11px] tabular-nums text-text-muted">
                  {filtered.length}
                </span>
              </ToolbarButton>
              <ToolbarButton
                variant="glass-primary"
                testId="updates-check-now"
                label="Check for new chapters"
                disabled={checking}
                onClick={() => void checkNow()}
                className="!px-3 !py-1.5 text-xs"
              >
                <RefreshCw aria-hidden="true" className={`size-3.5 ${checking ? 'animate-spin' : ''}`} />
                {checking ? 'Checking…' : 'Check now'}
              </ToolbarButton>
            </div>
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

          {feed.isError ? (
            <div className="mt-6 rounded-card border border-warning/50 bg-warning/5 p-4" data-testid="updates-error">
              <p className="text-sm text-text">Updates didn’t load.</p>
              <p className="mt-1 text-xs text-text-muted">{String(feed.error)}</p>
              <button
                type="button"
                onClick={() => void queryClient.invalidateQueries({ queryKey: ['updates'] })}
                className="hit-target mt-3 rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text"
              >
                Try again
              </button>
            </div>
          ) : rows.length === 0 ? (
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
                      {group.chapters} {group.chapters === 1 ? 'chapter' : 'chapters'} · {group.cards.length} {group.cards.length === 1 ? 'title' : 'titles'}
                    </span>
                  </div>
                  <ul className="mt-1 divide-y divide-white/5">
                    {group.cards.map((card) => {
                      const row = card.latest
                      const label = row.chapterName ||
                        (row.chapterNumber !== null ? `Chapter ${row.chapterNumber}` : 'Chapter')
                      const isQueued = queued.includes(row.chapterId)
                      return (
                        <li key={card.mangaId}>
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
                                {card.more.length > 0 ? (
                                  <span className="mt-0.5 block text-[11px] text-text-subtle">
                                    ＋{card.more.length} more · {card.more.slice(0, 3).map((extra) => extra.chapterNumber ?? extra.chapterName).join(', ')}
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
