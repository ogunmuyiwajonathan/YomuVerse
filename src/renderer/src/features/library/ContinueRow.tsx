import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'

import { MangaCover } from '@/components/MangaCover'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useRailDrag } from '@/lib/useRailDrag'
import { useSettings } from '@/store/settings'
import type { LibraryEntry } from '@shared/library'
import {
  continueEntries,
  continueMeta,
  continuePercent,
  type ContinueEntry
} from '@shared/libraryContinue'
import { liveEngineUrl, relativeTime } from '@shared/recent'

/**
 * FR-LIB-12: the shelf's own "pick up where you left off".
 *
 * The row is a join of the shelf and the reading history — nothing new is stored — so it can only
 * list titles that are both shelved and opened. It hides itself when there is nothing to continue,
 * rather than printing an empty section.
 *
 * The card continues the saved position the way Recent does: same route, same state, same rule for
 * a removed source (open Details, which explains why the title cannot be read).
 */
export function ContinueRow({ shelf }: { shelf: readonly LibraryEntry[] }) {
  const navigate = useNavigate()
  const engine = useEngineStatus()
  const reading = useSettings((state) => state.reading)
  const incognito = useSettings((state) => state.incognito)
  const cards = useMemo(
    () => continueEntries(shelf, reading, undefined, incognito),
    [shelf, reading, incognito]
  )
  // Same drag, glide, snap and keyboard step as Discover's rows (`useRailDrag`).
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

  const sources = useQuery({
    queryKey: ['browse', 'sources'],
    queryFn: () => window.api.discoverySources(),
    enabled: cards.length > 0,
    staleTime: 60_000,
    retry: false
  })
  const installed = useMemo(() => {
    const view = sources.data
    if (view?.ok !== true) return null
    return new Set(view.data.map((source) => source.id))
  }, [sources.data])

  if (cards.length === 0) return null

  const open = (card: ContinueEntry): void => {
    const row = card.recent
    if (row.sourceId !== '' && installed !== null && !installed.has(row.sourceId)) {
      navigate(`/manga/${card.shelf.id}`, { state: { from: '/library' } })
      return
    }
    const sameChapter = row.chapterId === card.target.chapterId
    navigate(`/read/${row.mangaId}?chapter=${card.target.chapterId}`, {
      state: {
        sourceId: row.sourceId,
        chapterNumber: card.target.chapterNumber,
        chapterName: (sameChapter ? row.chapterName : undefined) ?? card.target.chapterLabel ?? undefined,
        mangaTitle: row.title ?? card.shelf.title,
        // The saved cover keeps the port of the launch that wrote it; re-point it at this one.
        coverPath: liveEngineUrl(row.coverPath, engine?.port ?? null) ?? undefined,
        sourceName: row.sourceName ?? card.shelf.sourceName ?? undefined
      }
    })
  }

  return (
    <section aria-label="Continue reading" className="mt-6" data-testid="library-continue">
      <div className="flex items-baseline justify-between pb-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-text-subtle">
          Continue reading
        </h2>
        <span className="text-[11px] text-text-subtle">Pick up where you left off</span>
      </div>
      <div
        ref={attach}
        role="group"
        aria-label={`Continue reading, ${cards.length} ${cards.length === 1 ? 'title' : 'titles'}`}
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
        data-testid="library-continue-rail"
        className={`flex cursor-grab gap-2.5 overflow-x-auto scroll-smooth pb-1 select-none active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x snap-mandatory focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          dragging ? '**:pointer-events-none' : ''
        }`}
      >
        {cards.map((card) => (
          <ContinueCard key={card.recent.key} card={card} onOpen={() => open(card)} />
        ))}
      </div>
    </section>
  )
}

/**
 * One compact continue card: a small cover, the title, the exact saved position, and the title's
 * category with how long ago it was read — one row, one glance. The progress bar along the card's
 * bottom edge is the saved position, never a guessed number.
 */
function ContinueCard({ card, onOpen }: { card: ContinueEntry; onOpen: () => void }) {
  const percent = continuePercent(card)
  const meta = continueMeta(card)
  const context = card.shelf.categories[0]?.name ?? card.shelf.sourceName ?? ''
  const when = relativeTime(card.recent.updatedAt)
  const label = `${card.target.label} · ${card.shelf.title}`

  return (
    <button
      type="button"
      data-testid={`library-continue-${card.shelf.id}`}
      onClick={onOpen}
      aria-label={label}
      title={label}
      className="group relative flex w-[320px] shrink-0 cursor-pointer items-stretch gap-3 overflow-hidden rounded-card bg-surface-raised p-2.5 pb-3 text-left ring-1 ring-white/5 transition duration-200 hover:bg-white/[0.06] hover:ring-accent/40"
    >
      <span className="block w-14 shrink-0 overflow-hidden rounded-[4px] bg-surface ring-1 ring-white/5">
        <MangaCover
          src={card.shelf.thumbnailUrl}
          title={card.shelf.title}
          width={200}
          className="aspect-[2/3] w-full"
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center py-0.5">
        <span className="truncate text-sm font-medium leading-tight text-text">
          {card.shelf.title}
        </span>
        <span className="mt-1 truncate text-xs leading-tight text-text-subtle tabular-nums">
          {meta}
        </span>
        <span className="mt-1.5 flex items-baseline justify-between gap-2 text-[11px] leading-none text-text-subtle/80">
          <span className="truncate">{context}</span>
          <span className="shrink-0">{when}</span>
        </span>
      </span>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-black/30">
        <span className="block h-full bg-accent" style={{ width: `${percent}%` }} />
      </span>
    </button>
  )
}
