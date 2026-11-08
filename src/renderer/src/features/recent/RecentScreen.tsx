import { useQuery } from '@tanstack/react-query'
import { History } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { TopBar } from '@/components/TopBar'
import { RECENT_EMPTY_STATE } from '@/features/empty-states'
import {
  activityFeed,
  chapterPercent,
  groupActivity,
  recentEntries,
  type ActivityItem,
  type RecentEntry
} from '@shared/recent'
import { useSettings } from '@/store/settings'

/** "3 min ago", then a date once a week has passed — recent enough to be useful, never exact. */
function relativeTime(iso: string | null): string {
  if (iso === null) return 'No saved position'
  const at = Date.parse(iso)
  if (Number.isNaN(at)) return 'No saved position'

  const diff = Date.now() - at
  if (diff < 60_000) return 'Just now'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} d ago`
  return new Date(at).toLocaleDateString()
}

/** The cover chip has one line, so an unsaved row says that instead of a sentence. */
function chipTime(iso: string | null): string {
  return iso === null ? 'Unsaved' : relativeTime(iso)
}

function chapterLine(entry: Pick<RecentEntry, 'chapterNumber' | 'finished' | 'pageIndex' | 'totalPages'>): string {
  const label =
    entry.chapterNumber !== null && Number.isFinite(entry.chapterNumber)
      ? `Ch ${entry.chapterNumber}`
      : 'Chapter'
  if (entry.finished) return `${label} · Finished`
  if (entry.pageIndex !== null && entry.totalPages !== null) {
    return `${label} · Page ${entry.pageIndex} of ${entry.totalPages}`
  }
  return label
}

/**
 * One title hydrates through the **same** `['details', mangaId]` query key DetailsScreen uses, so a
 * title opened in this session renders from cache with no request at all, and the cover row and the
 * activity list share one request per title rather than one per row. A cold, offline row keeps its
 * chapter line and says so rather than inventing a title.
 */
function useRecentTitle(mangaId: number) {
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

/**
 * FR-REC: a cover card for a title in progress.
 *
 * The bar is **chapter** progress — pages read in the saved chapter out of that chapter's total.
 * The app stores nothing that supports a percentage of a whole title, and a made-up title
 * percentage would be a number nobody could check, so the card labels what the bar measures.
 */
function RecentCard({ entry }: { readonly entry: RecentEntry }) {
  const { manga, title, missing } = useRecentTitle(entry.mangaId)
  const percent = chapterPercent(entry)

  return (
    <li className="w-44 shrink-0">
      <Link
        to={`/manga/${entry.mangaId}`}
        data-testid={`recent-card-${entry.mangaId}`}
        className="group block rounded-card focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <div className="relative overflow-hidden rounded-card">
          <MangaCover
            src={manga?.thumbnailUrl ?? null}
            title={title}
            className="aspect-[2/3] w-full transition-transform duration-200 group-hover:scale-[1.02]"
            width={352}
          />
          <span className="absolute top-2 right-2 rounded-pill bg-black/70 px-2 py-0.5 text-[11px] text-white backdrop-blur-sm">
            {chipTime(entry.updatedAt)}
          </span>
        </div>
        <p className="mt-2 truncate text-sm font-medium">{title}</p>
        <p className="mt-0.5 truncate text-xs text-text-muted">{chapterLine(entry)}</p>
        <div
          className="mt-2 h-1 overflow-hidden rounded-pill bg-border"
          role="img"
          aria-label={`${percent}% of this chapter read`}
        >
          <div className="h-1 rounded-pill bg-accent" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-text-subtle">
          {entry.finished
            ? 'Chapter finished'
            : percent > 0
              ? `${percent}% of this chapter`
              : 'Not started here'}
          {missing ? ' · Not loaded — open to refresh' : ''}
        </p>
      </Link>
    </li>
  )
}

/** One saved chapter in the timeline: what was opened, where it stopped, and when. */
function ActivityRow({ item }: { readonly item: ActivityItem }) {
  const { manga, title, missing } = useRecentTitle(item.mangaId)

  return (
    <li>
      <Link
        to={`/manga/${item.mangaId}`}
        data-testid={`recent-row-${item.mangaId}`}
        className="group flex items-center gap-3 rounded-card px-2 py-2 transition-colors hover:bg-hover-tint focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <MangaCover
          src={manga?.thumbnailUrl ?? null}
          title={title}
          className="h-14 w-10 shrink-0"
          width={80}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="mt-0.5 block truncate text-xs text-text-muted">
            {chapterLine(item)}
            {missing ? ' · Not loaded — open to refresh' : ''}
          </span>
        </span>
        <span className="shrink-0 text-xs text-text-subtle">{relativeTime(item.updatedAt)}</span>
      </Link>
    </li>
  )
}

/**
 * FR-REC / FR-RDR-49: the titles the reader has opened, newest first.
 *
 * The history already exists in `settings.json` — the reader writes it for the resume position, and
 * Details reads the same entries for its Read button. Recent is a view over that data, not a second
 * store: no new schema, no new IPC, nothing to keep in sync. The screen has two parts on purpose:
 * a cover row answering "what am I in the middle of?" and an activity timeline answering "what did
 * I read today?" — both from the same records, so they can never disagree.
 */
export function RecentScreen() {
  const navigate = useNavigate()
  const reading = useSettings((state) => state.reading)
  const entries = recentEntries(reading, 30)
  const days = groupActivity(activityFeed(reading, 30))

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Recent" />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {entries.length === 0 ? (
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
          <div className="mx-auto w-full max-w-5xl px-6 py-6">
            <p className="text-sm text-text-muted">
              Titles you have opened, newest first. Reading progress stays on this device.
            </p>

            <section aria-labelledby="recent-covers-heading" className="mt-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2
                  id="recent-covers-heading"
                  className="text-xs font-semibold tracking-[0.12em] text-text-subtle uppercase"
                >
                  Recently read
                </h2>
                <span className="text-xs text-text-subtle">
                  {Math.min(6, entries.length)} of {entries.length}
                </span>
              </div>
              <ul
                className="-mx-1 mt-3 flex gap-3 overflow-x-auto px-1 pb-2"
                data-testid="recent-covers"
              >
                {entries.slice(0, 6).map((entry) => (
                  <RecentCard key={entry.key} entry={entry} />
                ))}
              </ul>
            </section>

            <section aria-labelledby="recent-activity-heading" className="mt-8">
              <h2
                id="recent-activity-heading"
                className="text-xs font-semibold tracking-[0.12em] text-text-subtle uppercase"
              >
                Activity
              </h2>
              <div data-testid="recent-list">
                {days.map((day) => (
                  <div key={day.label} className="mt-4">
                    <h3 className="text-xs text-text-subtle">{day.label}</h3>
                    <ul className="mt-1.5">
                      {day.items.map((item) => (
                        <ActivityRow key={item.key} item={item} />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
