/**
 * Novels Updates — chapters left to read on the local shelf, grouped by the day they arrived.
 *
 * Stage C's original wording ("new chapters since your last visit") needs plugin feeds, which are
 * not in this build. On a local shelf the honest equivalent is the chapters with no history row
 * (unread) or an unfinished one, newest first. It uses the same three calls the Library and
 * History screens already make, so there is no new IPC shape and no "last visit" timestamp to
 * persist and get wrong.
 *
 * Renders under the shared Novels header — no banner or ScreenHeader of its own.
 */

import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { Skeleton } from '@/components/Skeleton'
import { toast } from '@/store/toasts'
import type { NovelChapter, NovelEntry, NovelHistorySummary } from '@shared/novel'
import { groupNovelUpdatesByDay, novelUpdateRows, type NovelUpdateRow } from '@shared/novelUpdates'

import { NovelCover } from './NovelCover'

export function NovelsUpdatesScreen() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<readonly NovelUpdateRow[]>([])
  const [groupedAt, setGroupedAt] = useState<number>(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [novelsResult, historyResult] = await Promise.all([
          window.api.novelsList(),
          window.api.novelHistoryListAll()
        ])
        if (!active) return
        if (!novelsResult.ok) {
          toast.error('Your novels didn’t load', novelsResult.error.message)
          return
        }
        if (!historyResult.ok) {
          toast.error('Your history didn’t load', historyResult.error.message)
          return
        }
        const chapters = new Map<number, readonly NovelChapter[]>()
        for (const novel of novelsResult.data) {
          const result = await window.api.novelChapters(novel.id)
          if (!active) return
          if (result.ok) chapters.set(novel.id, result.data)
        }
        if (!active) return
        const now = Date.now()
        setRows(
          novelUpdateRows(
            novelsResult.data as readonly NovelEntry[],
            chapters,
            historyResult.data as readonly NovelHistorySummary[]
          )
        )
        setGroupedAt(now)
      } catch (error) {
        if (active) toast.error('Updates didn’t load', error instanceof Error ? error.message : String(error))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  if (loading) {
    return (
      <div className="pb-10" data-testid="novels-updates-loading">
        <Skeleton className="mt-6 h-16 w-full" height="auto" radius="card" />
        <Skeleton className="mt-2 h-16 w-full" height="auto" radius="card" />
      </div>
    )
  }

  const groups = groupNovelUpdatesByDay(rows, groupedAt)

  return (
    <div className="pb-10" data-testid="novels-updates">
      {rows.length === 0 ? (
        <EmptyState
          title="You're all caught up"
          description="Every chapter on your shelf has been read. New chapters will appear here."
          glyph={<RefreshCw aria-hidden="true" className="size-7" />}
        />
      ) : (
        <>
          <div className="mt-4 flex items-baseline justify-between border-b border-white/5 pb-2">
            <h2 className="text-sm font-semibold text-text">Chapters to read</h2>
            <span className="text-xs text-text-subtle tabular-nums" data-testid="novel-updates-count">
              {rows.length === 1 ? '1 chapter' : `${rows.length} chapters`}
            </span>
          </div>
          {groups.map((group) => (
            <section key={group.label} className="mt-5" data-testid="novel-updates-group">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
                {group.label}
              </h3>
              <div className="mt-1 flex flex-col">
                {group.rows.map((row) => {
                  const label = row.chapterTitle ?? `Chapter ${row.chapterNumber}`
                  return (
                    <button
                      key={`${row.novelId}-${row.chapterId}`}
                      type="button"
                      data-testid={`novel-update-${row.chapterId}`}
                      onClick={() => navigate(`/novels/read/${row.chapterId}`)}
                      className="group flex w-full cursor-pointer items-center gap-4 border-b border-white/5 px-1 py-3 text-left transition-colors hover:bg-white/5"
                    >
                      <span className="w-10 shrink-0 overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5">
                        <NovelCover
                          src={row.thumbnail}
                          title={row.novelTitle}
                          className="aspect-[2/3] w-full"
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-text">
                          {row.novelTitle}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-text-subtle">
                          {label}
                        </span>
                      </span>
                      {row.unread ? (
                        <span className="rounded-pill bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">
                          New
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}
