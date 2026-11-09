import { useQuery } from '@tanstack/react-query'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Flame,
  Minus
} from 'lucide-react'
import {
  useId,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode
} from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { TopBar } from '@/components/TopBar'
import { STATISTICS_EMPTY_STATE } from '@/features/empty-states'
import { useResetScroll } from '@/lib/useResetScroll'
import { activityFeed, type ActivityItem } from '@shared/recent'
import {
  STATS_WINDOWS,
  WINDOW_LABELS,
  activitySeries,
  firstSaveAt,
  percentChange,
  readingStreak,
  topTitles,
  windowStartMs,
  windowSummary,
  type ActivitySeries,
  type StatsWindow,
  type TopTitle
} from '@shared/stats'
import { useSettings } from '@/store/settings'

/** "3 min ago", then a date once a week has passed — the same wording as Recent. */
function ago(iso: string): string {
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return 'Earlier'
  const diff = Date.now() - at
  if (diff < 60_000) return 'Just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} d ago`
  return new Date(at).toLocaleDateString()
}

function chapterName(chapterNumber: number | null): string {
  return chapterNumber !== null && Number.isFinite(chapterNumber)
    ? `Ch ${chapterNumber}`
    : 'Chapter'
}

/**
 * One title hydrates through the **same** `['details', mangaId]` query Details and Recent use, so
 * a title already open in this session costs no request and two panels share one per title.
 */
function useTitle(mangaId: number) {
  const details = useQuery({
    queryKey: ['details', mangaId],
    queryFn: () => window.api.discoveryDetails(mangaId),
    retry: false,
    staleTime: 60_000
  })
  const view = details.data
  const manga = view?.ok === true ? view.data.manga : null
  return {
    manga,
    title: manga?.title ?? `Manga #${mangaId}`,
    missing: details.isError || (view !== undefined && view.ok !== true)
  }
}

const TONES = {
  accent: 'bg-accent/10 text-accent',
  purple: 'bg-accent-purple/10 text-accent-purple',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning'
} as const

/** Up / down / flat against the equal window before this one. Never a fabricated baseline. */
function Delta({
  current,
  previous,
  windowLabel
}: {
  current: number
  previous: number | null
  windowLabel: string
}) {
  if (previous === null) {
    return <p className="mt-1 text-[11px] text-text-subtle">No earlier range to compare</p>
  }

  const change = percentChange(current, previous)
  if (change === null) {
    return (
      <p className="mt-1 text-[11px] text-text-subtle">
        {current > 0 ? 'New in this range' : `Nothing in the previous ${windowLabel}`}
      </p>
    )
  }

  if (change === 0) {
    return (
      <p className="mt-1 flex items-center gap-1 text-[11px] text-text-subtle">
        <Minus aria-hidden="true" className="size-3" />
        No change vs previous {windowLabel}
      </p>
    )
  }

  const up = change > 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <p
      className={`mt-1 flex items-center gap-1 text-[11px] ${up ? 'text-success' : 'text-text-muted'}`}
    >
      <Icon aria-hidden="true" className="size-3" />
      {up ? '+' : ''}
      {change}% vs previous {windowLabel}
    </p>
  )
}

function StatCard({
  icon,
  tone,
  label,
  value,
  hint,
  delta
}: {
  icon: ReactNode
  tone: keyof typeof TONES
  label: string
  value: string
  hint: string
  delta?: React.ReactNode
}) {
  return (
    <div className="rounded-card border border-border bg-surface-raised p-4" data-testid="stat-card">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-text-muted">{label}</p>
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-pill ${TONES[tone]}`}>
          {icon}
        </span>
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-text-muted">{hint}</p>
      {delta}
    </div>
  )
}

function WindowTabs({
  value,
  onChange
}: {
  value: StatsWindow
  onChange: (next: StatsWindow) => void
}) {
  return (
    <div
      role="group"
      aria-label="Statistics time range"
      data-testid="stats-windows"
      className="flex shrink-0 gap-1 rounded-pill border border-border bg-surface-raised p-1"
    >
      {STATS_WINDOWS.map((window) => {
        const active = value === window
        return (
          <button
            key={String(window)}
            type="button"
            aria-pressed={active}
            data-testid={`stats-window-${window}`}
            onClick={() => onChange(window)}
            className={`hit-target cursor-pointer rounded-pill px-3 text-xs font-medium transition-colors ${
              active
                ? 'bg-active-tint text-text shadow-[inset_0_0_0_1px_var(--color-accent)]'
                : 'text-text-muted hover:text-text'
            }`}
          >
            {WINDOW_LABELS[window]}
          </button>
        )
      })}
    </div>
  )
}

/**
 * A hand-rolled SVG line, no chart library (no new dependency). The label is exact about what is
 * counted: the app stores one save per chapter, so this is **chapters last saved**, not minutes
 * read. Straight segments, because a smoothed curve would invent values between days that the
 * history does not contain.
 */
function ActivityChart({ series, range }: { series: ActivitySeries; range: StatsWindow }) {
  const gradientId = useId()
  const [hover, setHover] = useState<number | null>(null)
  const width = 720
  const height = 200
  const pad = { left: 34, right: 10, top: 14, bottom: 26 }
  const plotW = width - pad.left - pad.right
  const plotH = height - pad.top - pad.bottom
  const count = series.buckets.length
  const max = Math.max(4, Math.ceil(series.peak / 4) * 4)
  const bottom = pad.top + plotH

  const xAt = (index: number): number =>
    pad.left + (count <= 1 ? plotW / 2 : (index / (count - 1)) * plotW)
  const yAt = (value: number): number => pad.top + plotH - (value / max) * plotH

  const points = series.buckets.map((bucket, index) => ({
    x: xAt(index),
    y: yAt(bucket.count),
    bucket
  }))
  const line = points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ')
  const area =
    count === 0
      ? ''
      : `${line} L ${points[count - 1]?.x.toFixed(1)} ${bottom} L ${points[0]?.x.toFixed(1)} ${bottom} Z`

  const ticks = [0, max / 2, max]
  const labelIndexes = [...new Set([0, Math.round((count - 1) / 2), count - 1])].filter(
    (index) => index >= 0 && index < count
  )
  const first = series.buckets[0]?.label ?? ''
  const last = series.buckets[count - 1]?.label ?? ''
  const unitWord = series.unit === 'day' ? 'day' : 'week'
  const best = series.buckets.reduce(
    (top, bucket) => (bucket.count > top.count ? bucket : top),
    series.buckets[0] ?? { key: '', label: '', count: 0 }
  )

  /** The pointer picks the nearest bucket; the SVG scales, so map client px into viewBox units. */
  const onMove = (event: ReactMouseEvent<SVGSVGElement>): void => {
    if (count === 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) * (width / rect.width)
    const raw = ((x - pad.left) / plotW) * (count - 1)
    setHover(Math.max(0, Math.min(count - 1, Math.round(raw))))
  }
  const hovered = hover === null ? null : points[hover]

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-[0.12em] text-text-subtle uppercase">
          Reading activity
        </h2>
        <p className="text-xs text-text-subtle">
          {series.total} {series.total === 1 ? 'chapter' : 'chapters'} last saved ·{' '}
          {WINDOW_LABELS[range].toLowerCase()}
        </p>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-3 w-full"
        role="img"
        aria-label={`Chapters last saved per ${unitWord}, ${first} to ${last}. ${series.total} in this range.`}
        data-testid="stats-chart"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yAt(tick)}
              y2={yAt(tick)}
              stroke="var(--color-border)"
              strokeWidth={1}
            />
            <text
              x={pad.left - 8}
              y={yAt(tick) + 3.5}
              textAnchor="end"
              fontSize={10}
              fill="var(--color-text-subtle)"
            >
              {tick}
            </text>
          </g>
        ))}

        {count > 0 ? (
          <>
            <path d={area} fill={`url(#${gradientId})`} />
            <path
              d={line}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {count <= 31
              ? points.map((point, index) =>
                  point.bucket.count > 0 || hover === index ? (
                    <circle
                      key={point.bucket.key}
                      cx={point.x}
                      cy={point.y}
                      r={2.6}
                      fill="var(--color-surface)"
                      stroke="var(--color-accent)"
                      strokeWidth={1.8}
                    >
                      <title>
                        {point.bucket.label}: {point.bucket.count}
                      </title>
                    </circle>
                  ) : null
                )
              : null}
          </>
        ) : null}

        {labelIndexes.map((index) => (
          <text
            key={index}
            x={xAt(index)}
            y={height - 8}
            textAnchor={index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle'}
            fontSize={10}
            fill="var(--color-text-subtle)"
          >
            {series.buckets[index]?.label}
          </text>
        ))}

        {series.total === 0 ? (
          <text
            x={pad.left + plotW / 2}
            y={pad.top + plotH / 2}
            textAnchor="middle"
            fontSize={12}
            fill="var(--color-text-subtle)"
          >
            No chapters saved in this range
          </text>
        ) : null}

        {hovered ? (
          <g pointerEvents="none" data-testid="stats-chart-hover">
            <line
              x1={hovered.x}
              x2={hovered.x}
              y1={pad.top}
              y2={bottom}
              stroke="var(--color-accent)"
              strokeOpacity={0.3}
              strokeDasharray="3 3"
            />
            <circle
              cx={hovered.x}
              cy={hovered.y}
              r={4.5}
              fill="var(--color-accent)"
              stroke="var(--color-surface)"
              strokeWidth={2}
            />
            <g
              transform={`translate(${Math.min(
                Math.max(hovered.x, pad.left + 56),
                width - pad.right - 56
              )}, ${Math.max(pad.top + 18, hovered.y - 22)})`}
            >
              <rect
                x={-56}
                y={-16}
                width={112}
                height={32}
                rx={7}
                fill="var(--color-surface)"
                stroke="var(--color-border)"
              />
              <text
                textAnchor="middle"
                y={-3}
                fontSize={10}
                fill="var(--color-text-subtle)"
              >
                {hovered.bucket.label}
              </text>
              <text
                textAnchor="middle"
                y={11}
                fontSize={11}
                fontWeight={600}
                fill="var(--color-text)"
              >
                {hovered.bucket.count} {hovered.bucket.count === 1 ? 'chapter' : 'chapters'}
              </text>
            </g>
          </g>
        ) : null}
      </svg>

      {series.total > 0 ? (
        <p className="mt-2 text-xs text-text-subtle">
          Busiest {unitWord}:{' '}
          <span className="font-medium text-text-muted">
            {best.label} · {best.count} {best.count === 1 ? 'chapter' : 'chapters'}
          </span>
        </p>
      ) : null}
    </div>
  )
}

function TopTitleRow({ title: row, rank }: { title: TopTitle; rank: number }) {
  const { manga, title, missing } = useTitle(row.mangaId)

  return (
    <li>
      <Link
        to={`/manga/${row.mangaId}`}
        data-testid={`stats-top-${row.mangaId}`}
        className="group flex items-center gap-3 rounded-card px-2 py-2 transition-colors hover:bg-hover-tint focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <span
          aria-hidden="true"
          className="w-4 shrink-0 text-right text-xs tabular-nums text-text-subtle"
        >
          {rank}
        </span>
        <MangaCover
          src={manga?.thumbnailUrl ?? null}
          title={title}
          className="h-12 w-8 shrink-0"
          width={64}
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-medium">{title}</span>
            <span className="shrink-0 text-xs text-text-muted">
              {chapterName(row.chapterNumber)}
            </span>
          </span>
          <span
            className="mt-1.5 block h-1 overflow-hidden rounded-pill bg-border"
            role="img"
            aria-label={`${row.percent}% of this chapter read`}
          >
            <span
              className="block h-1 rounded-pill bg-accent"
              style={{ width: `${row.percent}%` }}
            />
          </span>
          <span className="mt-1 block truncate text-[11px] text-text-subtle">
            {row.percent}% of this chapter · {row.saves} {row.saves === 1 ? 'save' : 'saves'}
            {missing ? ' · Not loaded — open to refresh' : ''}
          </span>
        </span>
      </Link>
    </li>
  )
}

function ActivityLine({ item }: { item: ActivityItem }) {
  const { manga, title, missing } = useTitle(item.mangaId)
  const action = item.finished ? 'Finished' : 'Read'

  return (
    <li>
      <Link
        to={`/manga/${item.mangaId}`}
        data-testid={`stats-activity-${item.mangaId}`}
        className="group flex items-center gap-3 rounded-card px-2 py-1.5 transition-colors hover:bg-hover-tint focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <MangaCover
          src={manga?.thumbnailUrl ?? null}
          title={title}
          className="h-10 w-7 shrink-0"
          width={56}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs">
            {action} <span className="font-medium">{title}</span> ·{' '}
            {chapterName(item.chapterNumber)}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-text-subtle">
            {missing ? 'Not loaded — open to refresh' : ago(item.updatedAt)}
          </span>
        </span>
      </Link>
    </li>
  )
}

/**
 * FR-STAT, local half — the full screen the placeholder promised.
 *
 * Every number is counted from the reading history `settings.json` already holds, so the screen
 * needs no new storage, no IPC and no network. That also bounds what it may claim: reading time is
 * absent because no session clock exists (the reader only records the latest save per chapter), a
 * rating is absent because D-17 chose none, and genres are absent because the catalogue is not
 * stored. The chart says "chapters last saved" for the same reason. Selecting a window only
 * filters the existing rows; nothing extra is written.
 */
export function StatisticsScreen() {
  const navigate = useNavigate()
  const reading = useSettings((state) => state.reading)
  const [range, setRange] = useState<StatsWindow>(30)
  const scrollRef = useResetScroll<HTMLDivElement>()

  const streak = readingStreak(reading)
  const summary = windowSummary(reading, range)
  const series = activitySeries(reading, range)
  const top = topTitles(reading, range, new Date(), 5)
  const start = windowStartMs(range)
  const activity = activityFeed(reading, 40)
    .filter((item) => {
      const at = Date.parse(item.updatedAt)
      return !Number.isNaN(at) && at >= start
    })
    .slice(0, 5)

  const hasHistory =
    Object.keys(reading.chapters).length > 0 || Object.keys(reading.lastByManga).length > 0
  const windowLabel = WINDOW_LABELS[range].toLowerCase()
  const since = firstSaveAt(reading)

  const dayWord = (value: number): string => (value === 1 ? 'day' : 'days')

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Statistics" />

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {!hasHistory ? (
          <EmptyState
            title={STATISTICS_EMPTY_STATE.title}
            description={STATISTICS_EMPTY_STATE.description}
            glyph={<BarChart3 aria-hidden="true" className="size-7" />}
            action={
              <button
                type="button"
                onClick={() => navigate(STATISTICS_EMPTY_STATE.actionTo)}
                className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
              >
                {STATISTICS_EMPTY_STATE.actionLabel}
              </button>
            }
          />
        ) : (
          <div className="mx-auto w-full max-w-6xl px-6 py-6" data-testid="statistics-panel">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <p className="max-w-md text-sm text-text-muted">
                Your reading, counted from this device&apos;s saved progress. Nothing is uploaded.
              </p>
              <WindowTabs value={range} onChange={setRange} />
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                icon={<BookOpen aria-hidden="true" className="size-4" />}
                tone="accent"
                label="Chapters read"
                value={String(summary.chapters)}
                hint={summary.finished > 0 ? `${summary.finished} finished` : 'None finished yet'}
                delta={
                  <Delta
                    current={summary.chapters}
                    previous={summary.previous?.chapters ?? null}
                    windowLabel={windowLabel}
                  />
                }
              />
              <StatCard
                icon={<BarChart3 aria-hidden="true" className="size-4" />}
                tone="purple"
                label="Titles read"
                value={String(summary.titles)}
                hint={
                  summary.activeDays > 0
                    ? `${summary.chaptersPerActiveDay.toFixed(1)} chapters per reading day`
                    : 'No reading in this range'
                }
                delta={
                  <Delta
                    current={summary.titles}
                    previous={summary.previous?.titles ?? null}
                    windowLabel={windowLabel}
                  />
                }
              />
              <StatCard
                icon={<CalendarDays aria-hidden="true" className="size-4" />}
                tone="success"
                label="Active days"
                value={String(summary.activeDays)}
                hint={
                  range === 'all'
                    ? since === null
                      ? 'No saved reads yet'
                      : `Since ${new Date(since).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric'
                        })}`
                    : `of ${range} days`
                }
                delta={
                  <Delta
                    current={summary.activeDays}
                    previous={summary.previous?.activeDays ?? null}
                    windowLabel={windowLabel}
                  />
                }
              />
              <StatCard
                icon={<Flame aria-hidden="true" className="size-4" />}
                tone="warning"
                label="Reading streak"
                value={`${streak.current} ${dayWord(streak.current)}`}
                hint={`Longest: ${streak.longest} ${dayWord(streak.longest)}`}
              />
            </div>

            <section className="mt-3 rounded-card border border-border bg-surface-raised p-5">
              <ActivityChart series={series} range={range} />
            </section>

            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <section
                aria-labelledby="stats-top-heading"
                className="rounded-card border border-border bg-surface-raised p-5"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h2
                    id="stats-top-heading"
                    className="text-xs font-semibold tracking-[0.12em] text-text-subtle uppercase"
                  >
                    Top manga
                  </h2>
                  <span className="text-xs text-text-subtle">by chapter saves</span>
                </div>
                {top.length === 0 ? (
                  <p className="mt-4 text-sm text-text-muted">No chapters saved in this range.</p>
                ) : (
                  <ul className="mt-2" data-testid="stats-top-list">
                    {top.map((row, index) => (
                      <TopTitleRow key={row.key} title={row} rank={index + 1} />
                    ))}
                  </ul>
                )}
              </section>

              <section
                aria-labelledby="stats-activity-heading"
                className="rounded-card border border-border bg-surface-raised p-5"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h2
                    id="stats-activity-heading"
                    className="text-xs font-semibold tracking-[0.12em] text-text-subtle uppercase"
                  >
                    Recent activity
                  </h2>
                  <Link
                    to="/recent"
                    data-testid="stats-activity-view-all"
                    className="flex items-center gap-1 rounded-pill px-1 text-xs font-medium text-accent underline-offset-2 transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    View all in Recent
                    <ArrowRight aria-hidden="true" className="size-3" />
                  </Link>
                </div>
                {activity.length === 0 ? (
                  <p className="mt-4 text-sm text-text-muted">No chapters saved in this range.</p>
                ) : (
                  <ul className="mt-2" data-testid="stats-activity-list">
                    {activity.map((item) => (
                      <ActivityLine key={item.key} item={item} />
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <p className="mt-5 text-xs text-text-subtle">
              Chapters are counted once each, from the last saved page in each chapter. The app
              does not record reading time, and these numbers reset if you clear app data.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
