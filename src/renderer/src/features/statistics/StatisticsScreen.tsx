import { BarChart3 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'
import { STATISTICS_EMPTY_STATE } from '@/features/empty-states'
import { readingStats } from '@shared/readingStats'
import { useSettings } from '@/store/settings'

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-card bg-surface-raised p-4">
      <p className="text-xs text-text-subtle">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-text-muted">{hint}</p> : null}
    </div>
  )
}

/**
 * FR-STAT, local half (Stage 7 owns the full screen).
 *
 * Everything here is counted from the reading history `settings.json` already holds: finished
 * chapters, part-read chapters, titles opened and the last seven days. It says "on this device"
 * because that is the truth — no events are recorded, no time is tracked, and none of these numbers
 * is uploaded. The later statistics stage replaces this panel with per-source charts and reading
 * time; it is not extended here.
 */
export function StatisticsScreen() {
  const navigate = useNavigate()
  const reading = useSettings((state) => state.reading)
  const stats = readingStats(reading)
  const hasHistory = stats.titlesOpened > 0 || stats.chaptersFinished > 0

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Statistics" />

      <div className="min-h-0 flex-1 overflow-y-auto">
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
          <div className="mx-auto w-full max-w-3xl px-6 py-6" data-testid="statistics-panel">
            <p className="text-sm text-text-muted">
              On this device, from your reading history. Nothing is uploaded.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Stat
                label="Chapters finished"
                value={stats.chaptersFinished}
                hint="Read to the last page."
              />
              <Stat
                label="In progress"
                value={stats.chaptersInProgress}
                hint="Opened, not finished."
              />
              <Stat
                label="Titles opened"
                value={stats.titlesOpened}
                hint="One title can count on two sources."
              />
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Stat
                label="Last 7 days"
                value={`${stats.chaptersThisWeek} ${stats.chaptersThisWeek === 1 ? 'chapter' : 'chapters'}`}
                hint={`${stats.activeDaysThisWeek} reading ${stats.activeDaysThisWeek === 1 ? 'day' : 'days'}`}
              />
              <Stat
                label="Last read"
                value={
                  stats.lastReadAt === null
                    ? '—'
                    : new Date(stats.lastReadAt).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric'
                      })
                }
                hint={stats.lastReadAt === null ? undefined : 'Most recent saved position.'}
              />
            </div>

            <p className="mt-6 text-xs text-text-muted">
              Reading time, per-source charts and streaks arrive with the library. These numbers
              reset if you clear app data.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
