import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookmarkCheck, BookmarkX } from 'lucide-react'

import { ItemContextMenu } from '@/components/ItemContextMenu'
import { MangaCover } from '@/components/MangaCover'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useRailDrag } from '@/lib/useRailDrag'
import { toast } from '@/store/toasts'
import { liveEngineUrl } from '@shared/recent'
import type { BookmarkedChapter } from '@shared/library'
import { bookmarkChapterLabel, flattenBookmarks } from '@shared/libraryBookmarks'

/**
 * FR-LIB-17: the shelf's bookmarked chapters, one card per chapter.
 *
 * The bookmark itself is the engine's per-chapter flag, toggled in the reader (FR-RDR-56); this
 * row only projects it into the Library so a saved chapter can be reopened in one click. It hides
 * itself when nothing is bookmarked — and on a failed load — rather than printing an empty
 * section, the same rule as ContinueRow above it.
 */
export function BookmarksRow() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const engine = useEngineStatus()
  const {
    attach,
    dragging,
    onScroll,
    onKeyDown,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onDragStart,
    onClickCapture
  } = useRailDrag({ snap: true })

  const bookmarked = useQuery({
    queryKey: ['library', 'bookmarked'],
    queryFn: () => window.api.libraryBookmarked(),
    retry: false
  })
  const cards = useMemo(
    () => flattenBookmarks(bookmarked.data?.ok === true ? bookmarked.data.data : []),
    [bookmarked.data]
  )

  // Engine rows carry a relative thumbnail path (`/api/v1/manga/<id>/thumbnail`); shelf rows
  // arrive already absolute. Prefix the live engine port so the cover actually loads instead of
  // falling back to the letter tile.
  const coverSrc = (record: BookmarkedChapter): string | null => {
    const url = record.thumbnailUrl
    if (url === null) return null
    const port = engine?.port ?? null
    return url.startsWith('/')
      ? port === null
        ? url
        : `http://127.0.0.1:${port}${url}`
      : liveEngineUrl(url, port)
  }

  if (cards.length === 0) return null

  const open = (record: BookmarkedChapter): void => {
    navigate(`/read/${record.mangaId}?chapter=${record.chapterId}`, {
      state: {
        from: '/library',
        mangaTitle: record.mangaTitle,
        chapterName: bookmarkChapterLabel(record),
        chapterNumber: record.chapterNumber ?? undefined,
        sourceId: record.sourceId ?? undefined
      }
    })
  }

  // Right-click pane (owner, 2026-12-11): unbookmarking writes the same engine flag the reader
  // toggles, then refreshes this row — no reload, no undo toast needed because the reader's
  // toggle re-adds it (same rule as the reader's own success toast).
  const removeBookmark = async (record: BookmarkedChapter): Promise<void> => {
    const result = await window.api.readerBookmarkSet(record.chapterId, false)
    if (!result.ok) {
      toast.error('Could not remove the bookmark', result.error.message)
      return
    }
    toast.success('Bookmark removed')
    void queryClient.invalidateQueries({ queryKey: ['library', 'bookmarked'] })
  }

  return (
    <section aria-label="Bookmarked chapters" className="mt-6" data-testid="library-bookmarks">
      <div className="flex items-baseline justify-between pb-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-text-subtle">
          Bookmarked
        </h2>
        <span className="text-[11px] text-text-subtle">Chapters you saved while reading</span>
      </div>
      <div
        ref={attach}
        role="group"
        aria-label={`Bookmarked chapters, ${cards.length} ${cards.length === 1 ? 'chapter' : 'chapters'}`}
        tabIndex={0}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onDragStart={onDragStart}
        onClickCapture={onClickCapture}
        data-dragging={dragging ? 'true' : 'false'}
        data-testid="library-bookmarks-rail"
        className={`flex cursor-grab gap-2.5 overflow-x-auto scroll-smooth pb-1 select-none active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x snap-mandatory focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          dragging ? '**:pointer-events-none' : ''
        }`}
      >
        {cards.map((record) => (
          <BookmarkCard
            key={record.chapterId}
            record={record}
            coverSrc={coverSrc(record)}
            onOpen={() => open(record)}
            onRemove={(removed) => void removeBookmark(removed)}
          />
        ))}
      </div>
    </section>
  )
}

/** One bookmarked chapter: cover, its title, the saved chapter, and the bookmark mark itself. */
function BookmarkCard({
  record,
  coverSrc,
  onOpen,
  onRemove
}: {
  record: BookmarkedChapter
  coverSrc: string | null
  onOpen: () => void
  onRemove: (record: BookmarkedChapter) => void
}): React.JSX.Element {
  const label = bookmarkChapterLabel(record)
  const ariaLabel = `${label} · ${record.mangaTitle}`
  // Right-click pane (owner, 2026-12-11): same shared menu as Recent's rows — one real action
  // (remove the bookmark), mouse at the pointer, keyboard at the card's corner.
  const [menu, setMenu] = useState<{
    point: { x: number; y: number }
    trigger: HTMLElement
  } | null>(null)
  return (
    <>
      <button
        type="button"
        data-testid={`library-bookmark-${record.chapterId}`}
        onClick={onOpen}
        onContextMenu={(event) => {
          event.preventDefault()
          setMenu({
            point: { x: event.clientX, y: event.clientY },
            trigger: event.currentTarget
          })
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          setMenu({
            point: { x: rect.left + 24, y: rect.top + 24 },
            trigger: event.currentTarget
          })
        }}
        aria-label={ariaLabel}
        title={ariaLabel}
        className="group relative flex w-[320px] shrink-0 cursor-pointer items-stretch gap-3 overflow-hidden rounded-card bg-surface-raised p-2.5 text-left ring-1 ring-white/5 transition duration-200 hover:bg-white/[0.06] hover:ring-accent/40"
      >
        <span className="block w-14 shrink-0 overflow-hidden rounded-[4px] bg-surface ring-1 ring-white/5">
          <MangaCover
            src={coverSrc}
            title={record.mangaTitle}
            width={200}
            className="aspect-[2/3] w-full"
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center py-0.5">
          <span className="truncate text-sm font-medium leading-tight text-text">
            {record.mangaTitle}
          </span>
          <span className="mt-1 truncate text-xs leading-tight text-text-subtle tabular-nums">
            {label}
          </span>
          <span className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px] leading-none text-text-subtle/80">
            <span className="inline-flex items-center gap-1 text-accent">
              <BookmarkCheck className="size-3.5 shrink-0" aria-hidden="true" />
              Bookmarked
            </span>
            {record.pageCount > 0 ? (
              <span className="shrink-0 tabular-nums">{record.pageCount} pages</span>
            ) : null}
          </span>
        </span>
      </button>
      {menu !== null ? (
        <ItemContextMenu
          title={ariaLabel}
          point={menu.point}
          trigger={menu.trigger}
          items={[
            {
              id: 'remove-bookmark',
              label: 'Remove bookmark',
              icon: <BookmarkX className="size-4" aria-hidden="true" />,
              onSelect: () => onRemove(record)
            }
          ]}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </>
  )
}
