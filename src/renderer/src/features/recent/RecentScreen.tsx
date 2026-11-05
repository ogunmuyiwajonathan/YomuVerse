import { useQuery } from '@tanstack/react-query'
import { History } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { TopBar } from '@/components/TopBar'
import { RECENT_EMPTY_STATE } from '@/features/empty-states'
import { recentEntries, type RecentEntry } from '@shared/recent'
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

function chapterLine(entry: RecentEntry): string {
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
 * One row hydrates through the **same** `['details', mangaId]` query key DetailsScreen uses, so a
 * title opened in this session renders from cache with no request at all. A cold, offline row keeps
 * its chapter line and says so rather than inventing a title.
 */
function RecentRow({ entry }: { readonly entry: RecentEntry }) {
  const api = window.api
  const details = useQuery({
    queryKey: ['details', entry.mangaId],
    queryFn: () => api.discoveryDetails(entry.mangaId),
    retry: false,
    staleTime: 60_000
  })

  const view = details.data
  const manga = view?.ok === true ? view.data.manga : null
  const title = manga?.title ?? `Manga #${entry.mangaId}`
  const missing = details.isError || (view !== undefined && view.ok !== true)

  return (
    <li>
      <Link
        to={`/manga/${entry.mangaId}`}
        data-testid={`recent-row-${entry.mangaId}`}
        className="group flex items-center gap-4 rounded-card bg-surface-raised p-3 transition-colors hover:bg-hover-tint focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      >
        <MangaCover
          src={manga?.thumbnailUrl ?? null}
          title={title}
          className="h-24 w-16"
          width={128}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{title}</span>
          <span className="mt-1 block text-xs text-text-muted">{chapterLine(entry)}</span>
          <span className="mt-0.5 block text-xs text-text-subtle">
            {relativeTime(entry.updatedAt)}
            {missing ? ' · Not loaded — open to refresh' : ''}
          </span>
        </span>
        <span
          aria-hidden="true"
          className="shrink-0 text-sm text-text-subtle transition-colors group-hover:text-accent"
        >
          Continue
        </span>
      </Link>
    </li>
  )
}

/**
 * FR-REC / FR-RDR-49: the titles the reader has opened, newest first.
 *
 * The history already exists in `settings.json` — the reader writes it for the resume position, and
 * Details reads the same entries for its Read button. Recent is a view over that data, not a second
 * store: no new schema, no new IPC, nothing to keep in sync.
 */
export function RecentScreen() {
  const navigate = useNavigate()
  const reading = useSettings((state) => state.reading)
  const entries = recentEntries(reading)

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
          <div className="mx-auto w-full max-w-3xl px-6 py-6">
            <p className="text-sm text-text-muted">
              Titles you have opened, newest first. Reading progress stays on this device.
            </p>
            <ul className="mt-4 space-y-2" data-testid="recent-list">
              {entries.map((entry) => (
                <RecentRow key={entry.key} entry={entry} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
