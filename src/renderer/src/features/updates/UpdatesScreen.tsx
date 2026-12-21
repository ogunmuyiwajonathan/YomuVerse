/**
 * Stage 6 (FR-UPD-03/09, owner 2026-12-21): the Updates feed and the library update check.
 *
 * The feed now comes from main (`updates:feed`), which reads the engine's local chapter table
 * instead of re-fetching every title's source page. The check itself is the engine's own library
 * update job, driven by `updatesService`: "Update library" shows real progress and can be
 * cancelled, and runs on launch when overdue and every 12 hours while the app or tray runs.
 *
 * Unread chapters are grouped under Today / Yesterday / Earlier by upload date, one card per
 * title, headed by its latest chapter. Each card has Read, Download and Mark read actions.
 * Only the first page of rows renders; "Show more" reveals the rest.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCheck, Download, Loader2, RefreshCw, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { Skeleton } from '@/components/Skeleton'
import { ToolbarButton } from '@/components/ToolbarButton'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'
import type { UpdatesStatus } from '@shared/updates'
import { progressFraction, progressLabel } from '@shared/updates'
import { chunkIds, groupUpdatesByDay, groupUpdatesByManga, type UpdateRow } from '@shared/updatesFeed'

const PAGE_SIZE = 40

export function UpdatesScreen() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [queued, setQueued] = useState<readonly number[]>([])
  const [marking, setMarking] = useState(false)
  const [markingTitle, setMarkingTitle] = useState<number | null>(null)
  const [status, setStatus] = useState<UpdatesStatus | null>(null)
  const wasRunning = useRef(false)

  const feed = useQuery({
    queryKey: ['updates'],
    staleTime: 60_000,
    queryFn: async (): Promise<readonly UpdateRow[]> => {
      const result = await window.api.updatesFeed()
      if (!result.ok) throw new Error(result.error.message)
      return result.data
    }
  })
  const rows = useMemo(() => feed.data ?? [], [feed.data])
  const loading = feed.isPending
  const running = status?.running === true
  const progress = running ? (status?.progress ?? null) : null
  const fraction = progressFraction(progress)

  const refresh = useCallback(async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['updates'] }),
      queryClient.invalidateQueries({ queryKey: ['library'] })
    ])
  }, [queryClient])

  // Status snapshots arrive from main while a check runs (and on start/launch).
  useEffect(() => {
    let alive = true
    void window.api.updatesStatus().then((snapshot) => {
      if (alive) setStatus(snapshot)
    })
    const off = window.api.onUpdatesStatus((snapshot) => setStatus(snapshot))
    return () => {
      alive = false
      off()
    }
  }, [])

  // When a run ends (finished, cancelled, offline), refresh the feed so the new list shows.
  useEffect(() => {
    if (wasRunning.current && !running) void refresh()
    wasRunning.current = running
  }, [running, refresh])

  const updateLibrary = useCallback(async (): Promise<void> => {
    if (running) return
    try {
      const outcome = await window.api.updatesCheckNow()
      await refresh()
      if (outcome === 'ok') {
        toast.success('Library updated', 'Your library is up to date.')
      } else if (outcome === 'cancelled') {
        toast.info('Update cancelled', 'Your previous list was kept.')
      } else if (outcome === 'offline') {
        toast.info('You’re offline', 'Skipped the update check and kept your list.')
      } else {
        toast.error('Could not update your library', 'The check did not finish. Try again.')
      }
    } catch (error) {
      toast.error('Could not update your library', error instanceof Error ? error.message : String(error))
    }
  }, [refresh, running])

  const cancelUpdate = useCallback((): void => {
    void window.api.updatesCancel()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q === '' ? rows : rows.filter((row) => row.mangaTitle.toLowerCase().includes(q))
  }, [rows, query])

  /** Mark a set of chapters read, with an Undo toast that puts them back to unread. */
  const markRead = useCallback(
    async (ids: readonly number[], heading: string, detail: string): Promise<void> => {
      if (ids.length === 0) return
      try {
        for (const batch of chunkIds(ids)) {
          const result = await window.api.updatesMarkRead(batch, true)
          if (!result.ok) {
            toast.error('Could not mark those chapters read', result.error.message)
            return
          }
        }
        await refresh()
        toast.info(heading, detail, {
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
        })
      } catch (error) {
        toast.error('Could not mark those chapters read', error instanceof Error ? error.message : String(error))
      }
    },
    [refresh]
  )

  /**
   * FR-UI-06: marking read is reversible, so it gets an Undo toast rather than a confirmation.
   * Only the chapters in the current (filtered) list change; 500 ids per engine call.
   */
  const markAll = useCallback(async (): Promise<void> => {
    const ids = filtered.map((row) => row.chapterId)
    if (ids.length === 0 || marking) return
    setMarking(true)
    try {
      await markRead(
        ids,
        `${ids.length} ${ids.length === 1 ? 'chapter' : 'chapters'} marked read`,
        query.trim() === '' ? 'The whole feed was cleared.' : 'Only the filtered titles changed.'
      )
    } finally {
      setMarking(false)
    }
  }, [filtered, marking, markRead, query])

  /** Per-manga Mark read: every unread chapter of that title (owner 2026-12-21). */
  const markCard = useCallback(
    async (row: UpdateRow): Promise<void> => {
      if (markingTitle !== null) return
      const ids = row.unreadChapterIds.length > 0 ? row.unreadChapterIds : [row.chapterId]
      setMarkingTitle(row.mangaId)
      try {
        await markRead(
          ids,
          `${row.mangaTitle} marked read`,
          `${ids.length} ${ids.length === 1 ? 'chapter' : 'chapters'} marked read.`
        )
      } finally {
        setMarkingTitle(null)
      }
    },
    [markRead, markingTitle]
  )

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

  const progressCard = running ? (
    <div
      role="status"
      aria-live="polite"
      data-testid="updates-progress"
      className="mt-4 rounded-card border border-border/70 bg-surface/90 px-4 py-4 shadow-lg backdrop-blur-xl ring-1 ring-white/5"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-accent/15 text-accent ring-1 ring-accent/30">
          <Loader2 aria-hidden="true" className="size-4 animate-spin" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text">Updating your library…</p>
          <p data-testid="updates-progress-count" className="mt-0.5 truncate text-xs text-text-muted">
            {progressLabel(progress)}
            {progress?.currentTitle ? ` · ${progress.currentTitle}` : ''}
          </p>
        </div>
        <span className="rounded-pill border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-accent">
          {fraction !== null ? `${Math.round(fraction * 100)}%` : '—'}
        </span>
        <button
          type="button"
          data-testid="updates-cancel"
          onClick={cancelUpdate}
          className="hit-target flex shrink-0 cursor-pointer items-center gap-1 rounded-pill border border-border px-2.5 py-1.5 text-xs font-medium text-text-muted transition-colors hover:border-danger hover:text-text"
        >
          <X aria-hidden="true" className="size-3.5" />
          Cancel
        </button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-pill bg-black/30">
        <div
          className="h-full rounded-pill bg-accent shadow-[0_0_12px_var(--color-accent)] transition-[width] duration-200"
          style={{ width: fraction !== null ? `${fraction * 100}%` : '8%' }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-text-subtle">
        <span className="tabular-nums">
          {progress !== null && progress.total > 0
            ? `${Math.min(progress.total, progress.finished + progress.skipped)} of ${progress.total} titles checked`
            : 'Reading your shelf'}
        </span>
        <span className="tabular-nums">
          {progress !== null && progress.total > 0 ? `${Math.max(0, progress.total - progress.finished - progress.skipped)} left` : ''}
        </span>
      </div>
    </div>
  ) : null

  if (loading) {
    return (
      <div className="relative h-full" data-testid="updates-loading">
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar testid="updates-drag-bar" className="absolute inset-x-0 top-0 border-0 bg-transparent">
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-[960px] px-6 pt-5 pb-10">
          {progressCard}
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
                label="Update library"
                disabled={running}
                onClick={() => void updateLibrary()}
                className="!px-3 !py-1.5 text-xs"
              >
                {running ? (
                  <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                ) : (
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                )}
                {running ? 'Updating…' : 'Update library'}
              </ToolbarButton>
            </div>
          </div>

          {progressCard}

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
              <p className="mt-1 text-xs text-text-muted">
                {feed.error instanceof Error ? feed.error.message : String(feed.error)}
              </p>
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
                      const isMarking = markingTitle === card.mangaId
                      return (
                        <li key={card.mangaId}>
                          <div
                            className="group flex items-center gap-2 px-1 py-2.5 transition-colors hover:bg-white/5"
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
                                {row.unreadTotal > 1 ? (
                                  <span className="mt-0.5 block text-[11px] text-text-subtle">
                                    ＋{row.unreadTotal - 1} more unread
                                  </span>
                                ) : null}
                              </span>
                            </button>
                            <button
                              type="button"
                              data-testid={`updates-mark-read-${row.chapterId}`}
                              disabled={markingTitle !== null}
                              onClick={() => void markCard(row)}
                              title="Mark this manga's unread chapters read"
                              aria-label={`Mark ${row.mangaTitle} read`}
                              className="hit-target grid size-9 shrink-0 cursor-pointer place-items-center rounded-pill border border-border text-text-subtle transition-colors hover:border-accent hover:text-text disabled:cursor-wait disabled:opacity-40"
                            >
                              {isMarking ? (
                                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                              ) : (
                                <CheckCheck aria-hidden="true" className="size-4" />
                              )}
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
