import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Clock3, History, MoreVertical, Search, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ItemContextMenu } from '@/components/ItemContextMenu'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { Skeleton } from '@/components/Skeleton'
import { WindowBar } from '@/components/WindowBar'
import { RECENT_EMPTY_STATE } from '@/features/empty-states'
import { recentMenuItems } from '@/features/recent/recentMenu'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useResetScroll } from '@/lib/useResetScroll'
import { toast } from '@/store/toasts'
import { useSettings } from '@/store/settings'
import { EMPTY_READING, removeMangaProgress, withDisplayInfo, type DisplayInfo } from '@shared/reading'
import {
  RECENT_PAGE,
  chapterPercent,
  continueState,
  displayTitle,
  exactTime,
  filterRows,
  groupByDay,
  liveEngineUrl,
  metaLine,
  recentEntries,
  relativeTime,
  titleHue,
  type ContinueTarget,
  type RecentEntry
} from '@shared/recent'

/** Rows fade in only on first paint, and only for the first screenful. */
const FADE_ROWS = 12

/** "Continue reading {title}, Chapter 12, page 3 of 31" — the button's full accessible name. */
function continueAria(entry: RecentEntry, target: ContinueTarget, incognito: boolean): string {
  const title = displayTitle(entry)
  if (incognito) return `Continue reading ${title}`
  const rawChapter =
    entry.chapterId === target.chapterId
      ? entry.chapterNumber !== null
        ? `Chapter ${entry.chapterNumber}`
        : entry.chapterName
      : target.chapterLabel
  // Stored labels read "Ch 13"; the spoken sentence says the word.
  const chapter = rawChapter?.replace(/^Ch /, 'Chapter ')
  const page =
    target.pageIndex > 1 && entry.totalPages !== null && entry.totalPages > 0
      ? `, page ${target.pageIndex} of ${entry.totalPages}`
      : ''
  return `Continue reading ${title}${chapter ? `, ${chapter}` : ''}${page}`
}

interface RowProps {
  readonly entry: RecentEntry
  readonly index: number
  readonly removed: boolean
  readonly loading: boolean
  readonly incognito: boolean
  readonly reduceMotion: boolean
  /** The saved cover, already re-pointed at the live engine port. */
  readonly coverSrc: string | null
  readonly onOpen: (entry: RecentEntry, target: ContinueTarget) => void
  readonly onDetails: (entry: RecentEntry) => void
  readonly onRemove: (entry: RecentEntry) => void
}

/** One title: cover, progress and a Continue button built from the saved position. */
function RecentRow({
  entry,
  index,
  removed,
  loading,
  incognito,
  reduceMotion,
  coverSrc,
  onOpen,
  onDetails,
  onRemove
}: RowProps) {
  const target = continueState(entry, incognito)
  const title = displayTitle(entry)
  const percent = chapterPercent(entry)
  const meta = metaLine(entry)
  const when = relativeTime(entry.updatedAt)
  const exact = exactTime(entry.updatedAt)
  const hue = titleHue(title)

  const [menu, setMenu] = useState<{
    point: { x: number; y: number }
    trigger: HTMLElement
  } | null>(null)

  const openMenu = (point: { x: number; y: number }, trigger: HTMLElement): void => {
    setMenu({ point, trigger })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(entry, target)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onRemove(entry)
    } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      // Same keyboard trigger Library and Downloads use for their menus.
      event.preventDefault()
      const rect = event.currentTarget.getBoundingClientRect()
      openMenu({ x: rect.left + 24, y: rect.top + 24 }, event.currentTarget)
    }
  }

  return (
    <motion.li
      initial={reduceMotion ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.12, delay: Math.min(index, FADE_ROWS) * 0.02, ease: 'easeOut' }}
      className="group relative scroll-mt-12"
      data-testid={`recent-row-${entry.mangaId}`}
    >
      <div
        role="button"
        tabIndex={0}
        data-entry-key={entry.key}
        aria-label={continueAria(entry, target, incognito)}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onClick={() => onOpen(entry, target)}
        onKeyDown={onKeyDown}
        onContextMenu={(event) => {
          event.preventDefault()
          openMenu({ x: event.clientX, y: event.clientY }, event.currentTarget)
        }}
        className="relative aspect-[2/3] w-full cursor-pointer overflow-hidden rounded-card border border-border/60 bg-surface-raised transition duration-[140ms] hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-lg focus-visible:border-accent focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <MangaCover
          src={coverSrc}
          title={title}
          icon
          width={260}
          className="absolute inset-0 size-full"
          radiusClassName="rounded-none"
          fallbackStyle={{
            backgroundColor: `hsl(${hue} 38% 24%)`,
            color: `hsl(${hue} 70% 82%)`
          }}
        />

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-bg via-bg/45 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-bg/70 to-transparent"
        />

        <span
          className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-pill bg-bg/65 px-2 py-0.5 text-[11px] font-medium text-text/90 backdrop-blur-sm"
          title={exact ?? undefined}
        >
          <Clock3 aria-hidden="true" className="size-3" />
          {when}
        </span>

        <div className="absolute top-1.5 right-1.5">
          <button
            type="button"
            aria-label={`Actions for ${title}`}
            aria-haspopup="menu"
            aria-expanded={menu !== null}
            onClick={(event) => {
              event.stopPropagation()
              if (menu !== null) {
                setMenu(null)
                return
              }
              const rect = event.currentTarget.getBoundingClientRect()
              openMenu({ x: rect.left, y: rect.bottom + 4 }, event.currentTarget)
            }}
            className="grid size-7 cursor-pointer place-items-center rounded-pill bg-bg/55 text-text/80 backdrop-blur-sm transition-colors hover:bg-bg/80 hover:text-text focus-visible:bg-bg/80 focus-visible:text-text focus-visible:outline-none"
          >
            <MoreVertical aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-3">
          {loading && entry.title === undefined ? (
            <div className="space-y-2" aria-hidden="true">
              <Skeleton width="72%" height={13} />
              <Skeleton width="46%" height={10} />
            </div>
          ) : (
            <>
              <p className="truncate text-sm leading-5 font-semibold text-text" title={title}>
                {title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-text-muted">{meta}</p>
              {removed ? (
                <span className="chip mt-1.5 bg-danger/15 px-2 py-0.5 text-[10px] text-danger">
                  Source removed
                </span>
              ) : null}

              <div className="mt-2 flex items-center gap-2">
                <div
                  className="h-1 min-w-0 flex-1 overflow-hidden rounded-pill bg-text/15"
                  role="img"
                  aria-label={
                    entry.finished
                      ? 'Chapter finished'
                      : entry.totalPages !== null && entry.totalPages > 0
                        ? `${percent}% of this chapter read`
                        : 'No saved page'
                  }
                >
                  <div
                    className="h-full rounded-pill"
                    style={{
                      width: `${entry.finished ? 100 : percent}%`,
                      backgroundImage:
                        'linear-gradient(90deg, var(--color-active-bar-from), var(--color-active-bar-to))'
                    }}
                  />
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium tabular-nums text-text/80">
                  {entry.finished ? (
                    <>
                      <Check aria-hidden="true" className="size-3 text-success" />
                      Finished
                    </>
                  ) : entry.totalPages !== null && entry.totalPages > 0 ? (
                    `${percent}%`
                  ) : null}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
      {menu ? (
        <ItemContextMenu
          title={title}
          point={menu.point}
          trigger={menu.trigger}
          items={recentMenuItems(entry, target, {
            open: onOpen,
            openDetails: onDetails,
            remove: onRemove
          })}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </motion.li>
  )
}

/**
 * FR-REC / FR-RDR-49: the titles the reader has opened, newest first — one row per manga.
 *
 * The history already exists in `settings.json`; the reader writes it for the resume position and
 * Details reads the same entries for its Read button. Recent is a view over that data, not a
 * second store. Rows render their title, cover and source from what the reader saved, so opening
 * Recent never fetches a chapter list; a one-time backfill fills display info on records written
 * before those fields existed (one settings write for the whole pass).
 */
export function RecentScreen() {
  const api = window.api
  const navigate = useNavigate()
  const reading = useSettings((state) => state.reading)
  const incognito = useSettings((state) => state.incognito)
  const replaceReading = useSettings((state) => state.replaceReading)
  const scrollRef = useResetScroll<HTMLDivElement>()
  const reduceMotion = useReducedMotion() === true

  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(RECENT_PAGE)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [backfilling, setBackfilling] = useState<ReadonlySet<string>>(new Set())
  const attempted = useRef<Set<string>>(new Set())

  const entries = useMemo(() => recentEntries(reading), [reading])
  const filtered = useMemo(() => filterRows(entries, query), [entries, query])
  const shown = useMemo(() => filtered.slice(0, visible), [filtered, visible])
  const days = useMemo(() => groupByDay(shown), [shown])

  const engine = useEngineStatus()
  const engineReady = engine?.status === 'ready'

  /**
   * Display info on old records. The engine has no cheap by-id read (`discoveryDetails` is the
   * full `fetchMangaAndChapters`), so this runs once, three at a time, only for rows that are
   * actually missing a field, and lands as a single settings write.
   */
  useEffect(() => {
    if (!engineReady) return undefined
    const missing = entries.filter(
      (entry) =>
        !attempted.current.has(entry.key) &&
        (entry.title === undefined ||
          entry.coverPath === undefined ||
          entry.sourceName === undefined)
    )
    if (missing.length === 0) return undefined

    let cancelled = false
    const queue = [...missing]
    const patches: Record<string, DisplayInfo> = {}

    const worker = async (): Promise<void> => {
      for (;;) {
        const entry = queue.shift()
        if (entry === undefined || cancelled) return
        attempted.current.add(entry.key)
        setBackfilling((current) => new Set(current).add(entry.key))
        try {
          const result = await api.discoveryDetails(entry.mangaId)
          if (result.ok) {
            const manga = result.data.manga
            patches[entry.key] = {
              title: manga.title,
              ...(manga.thumbnailUrl !== null ? { coverPath: manga.thumbnailUrl } : {}),
              ...(manga.source !== null
                ? { sourceName: manga.source.displayName || manga.source.name }
                : {})
            }
          }
        } catch {
          // A source that cannot answer keeps the row it has; it is not worth retrying here.
        } finally {
          if (!cancelled) {
            setBackfilling((current) => {
              const next = new Set(current)
              next.delete(entry.key)
              return next
            })
          }
        }
      }
    }

    void Promise.all(Array.from({ length: Math.min(3, missing.length) }, () => worker())).then(
      () => {
        if (cancelled) return
        const keys = Object.keys(patches)
        if (keys.length === 0) return
        // One write for the whole pass: settings.json is rewritten as a file, not patched.
        void replaceReading(withDisplayInfo(useSettings.getState().reading, patches))
      }
    )

    return () => {
      cancelled = true
    }
  }, [api, engineReady, entries, replaceReading])

  /** The loaded sources answer "is this row's source still installed?". Unknown means not removed. */
  const sources = useQuery({
    queryKey: ['browse', 'sources'],
    queryFn: () => api.discoverySources(),
    enabled: entries.length > 0,
    staleTime: 60_000,
    retry: false
  })
  const sourceIds = useMemo(() => {
    const view = sources.data
    if (view?.ok !== true) return null
    return new Set(view.data.map((source) => source.id))
  }, [sources.data])
  const isRemoved = (entry: RecentEntry): boolean =>
    entry.sourceId !== '' && sourceIds !== null && !sourceIds.has(entry.sourceId)

  const enginePort = engine?.port ?? null

  const open = (entry: RecentEntry, target: ContinueTarget): void => {
    // A removed source has nowhere to read, so the row opens Details' source-removed screen.
    if (isRemoved(entry)) {
      // Back on that page returns to Recent, where it was opened from.
      navigate(`/manga/${entry.mangaId}`, { state: { from: '/recent' } })
      return
    }
    const sameChapter = entry.chapterId === target.chapterId
    navigate(`/read/${entry.mangaId}?chapter=${target.chapterId}`, {
      state: {
        sourceId: entry.sourceId,
        chapterNumber: target.chapterNumber,
        chapterName: (sameChapter ? entry.chapterName : undefined) ?? target.chapterLabel ?? undefined,
        mangaTitle: entry.title,
        // Saved with the launch's port otherwise, and the next launch cannot paint it.
        coverPath: liveEngineUrl(entry.coverPath, enginePort) ?? undefined,
        sourceName: entry.sourceName
      }
    })
  }

  const openDetails = (entry: RecentEntry): void => {
    navigate(`/manga/${entry.mangaId}`, { state: { from: '/recent' } })
  }

  const remove = (entry: RecentEntry): void => {
    const snapshot = useSettings.getState().reading
    const next = removeMangaProgress(snapshot, entry.sourceId, entry.mangaId)
    if (next === snapshot) return
    void replaceReading(next)
    toast.info(`Removed ${displayTitle(entry)} from Recent`, undefined, {
      label: 'Undo',
      run: () => void replaceReading(snapshot)
    })
  }

  const clearAll = (): void => {
    setConfirmOpen(false)
    if (entries.length === 0) return
    void replaceReading(EMPTY_READING)
    toast.success('Reading history cleared')
  }

  const empty = entries.length === 0
  const noMatches = !empty && filtered.length === 0
  const finishedCount = useMemo(() => entries.filter((entry) => entry.finished).length, [entries])

  return (
    <div className="relative h-full">
      <div ref={scrollRef} className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* The bar is gone (experiment), but a frameless window still needs its drag strip. */}
        <WindowBar
          testid="recent-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-[960px] px-6 pt-5 pb-10">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-1 grid size-11 shrink-0 place-items-center rounded-card border border-border bg-surface-raised text-accent">
                  <History aria-hidden="true" className="size-5" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl leading-8 font-semibold tracking-tight">Recent</h1>
                    <span
                      data-testid="recent-count"
                      className="rounded-pill border border-border/70 bg-surface/70 px-2.5 py-0.5 text-xs font-medium text-text-muted tabular-nums"
                    >
                      {entries.length} {entries.length === 1 ? 'title' : 'titles'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-text-muted">Continue where you left off.</p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    Titles you have opened, newest first
                    {finishedCount > 0 ? ` · ${finishedCount} finished` : ''} · progress stays on
                    this device
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="relative block">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value)
                      setVisible(RECENT_PAGE)
                    }}
                    placeholder="Filter by title"
                    aria-label="Filter by title"
                    data-testid="recent-filter"
                    className="hit-target w-56 rounded-pill border border-border bg-surface pr-8 pl-9 text-sm text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
                  />
                  {query ? (
                    <button
                      type="button"
                      aria-label="Clear filter"
                      onClick={() => {
                        setQuery('')
                        setVisible(RECENT_PAGE)
                      }}
                      className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 cursor-pointer place-items-center rounded-pill text-text-subtle hover:bg-hover-tint hover:text-text"
                    >
                      <X aria-hidden="true" className="size-3.5" />
                    </button>
                  ) : null}
                </label>
              </div>
            </div>

            {empty ? (
              <EmptyState
                title={RECENT_EMPTY_STATE.title}
                description={RECENT_EMPTY_STATE.description}
                glyph={<History aria-hidden="true" className="size-7" />}
                action={
                  <button
                    type="button"
                    onClick={() => navigate(RECENT_EMPTY_STATE.actionTo)}
                    className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  >
                    {RECENT_EMPTY_STATE.actionLabel}
                  </button>
                }
              />
            ) : noMatches ? (
              <div role="status" className="mt-16 text-center">
                <p className="text-sm text-text-muted">No titles match “{query.trim()}”.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('')
                    setVisible(RECENT_PAGE)
                  }}
                  className="mt-2 cursor-pointer text-sm font-medium text-accent hover:underline"
                >
                  Clear filter
                </button>
              </div>
            ) : (
              <div data-testid="recent-list" className="mt-4">
                {days.map((day) => (
                  <section key={day.label} aria-label={day.label} className="mt-2 first:mt-0">
                    <div className="sticky top-0 z-10 -mx-6 flex items-center gap-3 bg-bg/90 px-6 py-2 backdrop-blur-md">
                      <h2 className="text-[11px] font-semibold tracking-[0.14em] text-text-subtle uppercase">
                        {day.label}
                      </h2>
                      <span aria-hidden="true" className="h-px flex-1 bg-border" />
                      <span className="text-[11px] text-text-subtle tabular-nums">
                        {day.items.length}
                      </span>
                    </div>
                    <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {day.items.map((entry) => (
                        <RecentRow
                          key={entry.key}
                          entry={entry}
                          index={shown.indexOf(entry)}
                          removed={isRemoved(entry)}
                          loading={backfilling.has(entry.key)}
                          incognito={incognito}
                          reduceMotion={reduceMotion}
                          coverSrc={liveEngineUrl(entry.coverPath, enginePort)}
                          onOpen={open}
                          onDetails={openDetails}
                          onRemove={remove}
                        />
                      ))}
                    </ul>
                  </section>
                ))}

                {filtered.length > visible ? (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisible((current) => current + RECENT_PAGE)}
                      className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors duration-[120ms] hover:border-accent hover:text-text"
                    >
                      Show more ({filtered.length - visible} left)
                    </button>
                  </div>
                ) : null}

                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(true)}
                    className="hit-target inline-flex cursor-pointer items-center gap-2 rounded-pill border border-border px-5 text-sm font-medium text-text-muted transition-colors duration-[120ms] hover:border-danger/60 hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    Clear history
                  </button>
                </div>
              </div>
            )}
          </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Clear all reading history?"
        description="This removes every title from Recent and forgets the saved page for each one. It cannot be undone."
        confirmLabel="Clear history"
        destructive
        onConfirm={clearAll}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
