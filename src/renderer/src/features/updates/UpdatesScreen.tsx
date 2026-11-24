/**
 * Stage 6 (FR-UPD-03/09): the Updates feed.
 *
 * Each library title's chapter list comes from `discoveryDetails` (the same call Details uses,
 * which asks the engine for fresh chapters). Unread, not-downloaded chapters are grouped under
 * Today / Yesterday / Earlier by their upload date, with a cover, title, chapter label, read and
 * download actions, and a "Check now" button that refetches all titles.
 *
 * Renders under the shared app header — no banner or ScreenHeader of its own.
 */

import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { PageBanner } from '@/components/PageBanner'
import { Skeleton } from '@/components/Skeleton'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'
import type { DiscoveryChapter } from '@shared/discovery'
import { groupUpdatesByDay, unreadUpdates, type UpdateRow } from '@shared/updatesFeed'

export function UpdatesScreen() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<readonly UpdateRow[]>([])
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)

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

  if (loading) {
    return (
      <div className="pb-10" data-testid="updates-loading">
        <Skeleton className="mt-6 h-16 w-full" height="auto" radius="card" />
        <Skeleton className="mt-2 h-16 w-full" height="auto" radius="card" />
      </div>
    )
  }

  const groups = groupUpdatesByDay(rows)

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
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <div className="mt-4 flex items-baseline justify-between border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text">New chapters</h2>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-subtle tabular-nums" data-testid="updates-count">
            {rows.length === 1 ? '1 chapter' : `${rows.length} chapters`}
          </span>
          <button
            type="button"
            data-testid="updates-check-now"
            disabled={checking}
            onClick={() => void checkNow()}
            className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-wait"
          >
            <RefreshCw aria-hidden="true" className={`size-3.5 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking…' : 'Check now'}
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="New chapters from your library will appear here."
          glyph={<RefreshCw aria-hidden="true" className="size-7" />}
        />
      ) : (
        groups.map((group) => (
          <section key={group.label} className="mt-5" data-testid="updates-group">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
              {group.label}
            </h3>
            <ul className="mt-1 divide-y divide-white/5">
              {group.rows.map((row) => (
                <li key={row.chapterId}>
                  <button
                    type="button"
                    data-testid={`updates-open-${row.chapterId}`}
                    onClick={() => navigate(`/manga/${row.mangaId}?chapter=${row.chapterId}`)}
                    className="group flex w-full cursor-pointer items-center gap-4 border-b border-white/5 px-1 py-3 text-left transition-colors hover:bg-white/5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-text">
                        {row.mangaTitle}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-text-subtle">
                        {row.chapterName || (row.chapterNumber !== null ? `Chapter ${row.chapterNumber}` : 'Chapter')}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-text-subtle">Read →</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
        </div>
      </div>
    </div>
  )
}
