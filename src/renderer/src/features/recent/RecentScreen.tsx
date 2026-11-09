import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, History, Search, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { Skeleton } from '@/components/Skeleton'
import { TopBar } from '@/components/TopBar'
import { RECENT_EMPTY_STATE } from '@/features/empty-states'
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
  metaLine,
  pageCounter,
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
  readonly onOpen: (entry: RecentEntry, target: ContinueTarget) => void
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
  onOpen,
  onRemove
}: RowProps) {
  const target = continueState(entry, incognito)
  const title = displayTitle(entry)
  const percent = chapterPercent(entry)
  const meta = metaLine(entry)
  const when = relativeTime(entry.updatedAt)
  const exact = exactTime(entry.updatedAt)
  const hue = titleHue(title)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onOpen(entry, target)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      onRemove(entry)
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
        aria-label={`Open ${title}`}
        onClick={() => onOpen(entry, target)}
        onKeyDown={onKeyDown}
        className="flex min-h-[84px] cursor-pointer items-center gap-3.5 rounded-card border border-transparent px-3 py-1.5 transition-colors duration-[120ms] hover:border-border hover:bg-hover-tint focus-visible:border-accent focus-visible:bg-hover-tint focus-visible:outline-none"
      >
        <MangaCover
          src={entry.coverPath ?? null}
          title={title}
          width={104}
          className="h-[74px] w-[52px] ring-1 ring-white/10"
          radiusClassName="rounded-[8px]"
          fallbackStyle={{
            backgroundColor: `hsl(${hue} 38% 24%)`,
            color: `hsl(${hue} 70% 82%)`
          }}
        />

        <div className="min-w-0 flex-1">
          {loading && entry.title === undefined ? (
            <div className="space-y-2" aria-hidden="true">
              <Skeleton width="42%" height={14} />
              <Skeleton width="28%" height={11} />
            </div>
          ) : (
            <>
              <p className="truncate text-[15px] leading-5 font-semibold" title={title}>
                {title}
              </p>
              <p className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-text-muted">
                <span className="truncate">{meta}</span>
                <span
                  className={`chip shrink-0 px-2 py-0.5 text-[11px] ${
                    removed ? 'bg-danger/10 text-danger' : 'bg-surface-raised text-text-subtle'
                  }`}
                >
                  {removed ? 'Source removed' : (entry.sourceName ?? 'Source unknown')}
                </span>
              </p>
            </>
          )}

          <div className="mt-2 flex items-center gap-2.5">
            <div
              className="h-[3px] min-w-0 flex-1 overflow-hidden rounded-pill bg-border"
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
                  width: `${percent}%`,
                  backgroundImage:
                    'linear-gradient(90deg, var(--color-active-bar-from), var(--color-active-bar-to))'
                }}
              />
            </div>
            {entry.finished ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-success/10 px-1.5 py-0.5 text-[11px] font-medium text-success">
                <Check aria-hidden="true" className="size-3" />
                Finished
              </span>
            ) : (
              <span className="shrink-0 text-[11px] tabular-nums text-text-subtle">
                {pageCounter(entry)}
              </span>
            )}
          </div>
        </div>

        <div className="ml-1 flex shrink-0 items-center gap-3">
          <span
            className="hidden text-xs text-text-subtle tabular-nums sm:block"
            title={exact ?? undefined}
          >
            {when}
          </span>
          <button
            type="button"
            disabled={removed}
            aria-label={removed ? `Source removed for ${title}` : continueAria(entry, target, incognito)}
            onClick={(event) => {
              event.stopPropagation()
              onOpen(entry, target)
            }}
            onKeyDown={(event) => event.stopPropagation()}
            className={`hit-target shrink-0 rounded-pill border border-border px-4 text-sm font-semibold ${
              removed
                ? 'cursor-not-allowed text-text-muted opacity-40'
                : 'cursor-pointer text-text-muted transition-colors duration-[120ms] group-hover:border-transparent group-hover:text-white group-hover:[background-image:linear-gradient(135deg,var(--color-primary-from),var(--color-primary-to))] group-focus-within:border-transparent group-focus-within:text-white group-focus-within:[background-image:linear-gradient(135deg,var(--color-primary-from),var(--color-primary-to))] hover:brightness-110'
            }`}
          >
            {removed ? 'Unavailable' : target.label}
          </button>
          <button
            type="button"
            aria-label={`Remove ${title} from Recent`}
            onClick={(event) => {
              event.stopPropagation()
              onRemove(entry)
            }}
            onKeyDown={(event) => event.stopPropagation()}
            className="hit-target grid w-8 cursor-pointer place-items-center rounded-md text-text-subtle opacity-0 transition-opacity duration-[120ms] hover:bg-hover-tint hover:text-text focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>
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

  const open = (entry: RecentEntry, target: ContinueTarget): void => {
    // A removed source has nowhere to read, so the row opens Details' source-removed screen.
    if (isRemoved(entry)) {
      navigate(`/manga/${entry.mangaId}`)
      return
    }
    const sameChapter = entry.chapterId === target.chapterId
    navigate(`/read/${entry.mangaId}?chapter=${target.chapterId}`, {
      state: {
        sourceId: entry.sourceId,
        chapterNumber: target.chapterNumber,
        chapterName: (sameChapter ? entry.chapterName : undefined) ?? target.chapterLabel ?? undefined,
        mangaTitle: entry.title,
        coverPath: entry.coverPath,
        sourceName: entry.sourceName
      }
    })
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

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Recent">
        {entries.length > 0 ? (
          <span
            data-testid="recent-count"
            className="rounded-pill bg-surface-raised px-2.5 py-0.5 text-xs font-medium text-text-subtle tabular-nums"
          >
            {entries.length} {entries.length === 1 ? 'title' : 'titles'}
          </span>
        ) : null}
      </TopBar>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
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
        ) : (
          <div className="mx-auto w-full max-w-[960px] px-6 pt-5 pb-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-muted">
                Titles you have opened, newest first. Progress stays on this device.
              </p>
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
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-3 text-xs font-medium text-text-muted transition-colors duration-[120ms] hover:bg-hover-tint hover:text-text"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  Clear history
                </button>
              </div>
            </div>

            {noMatches ? (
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
                    <ul className="mt-1 space-y-0.5">
                      {day.items.map((entry) => (
                        <RecentRow
                          key={entry.key}
                          entry={entry}
                          index={shown.indexOf(entry)}
                          removed={isRemoved(entry)}
                          loading={backfilling.has(entry.key)}
                          incognito={incognito}
                          reduceMotion={reduceMotion}
                          onOpen={open}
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
              </div>
            )}
          </div>
        )}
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
