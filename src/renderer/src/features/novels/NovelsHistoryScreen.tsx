/**
 * Novels History — cross-novel reading history (FR-NOV-07).
 *
 * Lists every resume/read row across all novels, newest first
 * (`novel:history:list-all`). Each row links back into the reader at that
 * chapter. Renders under the shared Novels header — no banner of its own.
 */

import { Clock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { MangaCover } from '@/components/MangaCover'
import { Skeleton } from '@/components/Skeleton'
import { toast } from '@/store/toasts'
import type { NovelHistorySummary } from '@shared/novel'

export function NovelsHistoryScreen() {
  const navigate = useNavigate()
  const [rows, setRows] = useState<NovelHistorySummary[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const result = await window.api.novelHistoryListAll()
        if (!active) return
        if (result.ok) setRows([...result.data])
        else toast.error('Your history didn’t load', result.error.message)
      } catch (error) {
        if (!active) return
        toast.error('Your history didn’t load', error instanceof Error ? error.message : String(error))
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
      <div className="flex flex-col gap-3" data-testid="novels-history-loading">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 border-b border-white/5 py-3">
            <Skeleton className="w-10 shrink-0" height={60} radius="card" />
            <div className="flex-1">
              <Skeleton className="w-1/3" height={14} />
              <Skeleton className="mt-2 w-1/5" height={10} />
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div className="pb-10" data-testid="novels-history">
        <EmptyState
          title="Nothing here yet"
          description="Chapters you open in the reader show up here so you can pick them back up."
          glyph={<Clock aria-hidden="true" className="size-7" />}
        />
      </div>
    )
  }

  return (
    <div className="pb-10" data-testid="novels-history">
      <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text">Recently read</h2>
        <span className="text-xs text-text-subtle tabular-nums">
          {rows.length === 1 ? '1 entry' : `${rows.length} entries`}
        </span>
      </div>

      <div className="mt-2 flex flex-col">
        {rows.map((row) => {
          const chapterLabel =
            row.chapterTitle ??
            (row.chapterNumber !== null ? `Chapter ${row.chapterNumber}` : 'Chapter')
          const progress = row.finished
            ? 'Finished'
            : row.totalPages > 0
              ? `Page ${Math.min(row.pageIndex + 1, row.totalPages)} of ${row.totalPages}`
              : 'In progress'
          return (
            <button
              key={`${row.novelId}-${row.chapterId}`}
              type="button"
              data-testid={`novel-history-${row.chapterId}`}
              onClick={() => navigate(`/novels/read/${row.chapterId}`)}
              className="group flex w-full cursor-pointer items-center gap-4 border-b border-white/5 px-1 py-3 text-left transition-colors hover:bg-white/5"
            >
              <span className="w-10 shrink-0 overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5">
                <MangaCover
                  src={row.thumbnail}
                  title={row.novelTitle}
                  width={120}
                  className="aspect-[2/3] w-full"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-text">
                  {row.novelTitle}
                </span>
                <span className="mt-0.5 block truncate text-xs text-text-subtle">{chapterLabel}</span>
              </span>
              <span
                className={`hidden shrink-0 text-xs sm:block ${row.finished ? 'text-accent' : 'text-text-subtle'}`}
              >
                {progress}
              </span>
              <span className="hidden w-40 shrink-0 text-right text-xs text-text-subtle md:block">
                {formatWhen(row.updatedAt)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** `updatedAt` is an ISO string from SQLite; render it as a local date-time. */
function formatWhen(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}
