import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'

import { MangaCover } from '@/components/MangaCover'
import { useSettings } from '@/store/settings'
import type { LibraryEntry } from '@shared/library'
import {
  continueEntries,
  continueMeta,
  continuePercent,
  type ContinueEntry
} from '@shared/libraryContinue'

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
  const reading = useSettings((state) => state.reading)
  const incognito = useSettings((state) => state.incognito)
  const cards = useMemo(
    () => continueEntries(shelf, reading, undefined, incognito),
    [shelf, reading, incognito]
  )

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
        coverPath: row.coverPath,
        sourceName: row.sourceName ?? card.shelf.sourceName ?? undefined
      }
    })
  }

  return (
    <section aria-label="Continue reading" className="mt-8" data-testid="library-continue">
      <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text">Continue reading</h2>
        <span className="text-xs text-text-subtle">Pick up where you left off</span>
      </div>
      <div className="mt-4 flex gap-4 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {cards.map((card) => (
          <ContinueCard key={card.recent.key} card={card} onOpen={() => open(card)} />
        ))}
      </div>
    </section>
  )
}

/**
 * One continue card: the art with how far through the saved chapter the reader is, the title, and
 * the exact target ("Continue Ch 12") so the button never needs a second click to explain itself.
 */
function ContinueCard({ card, onOpen }: { card: ContinueEntry; onOpen: () => void }) {
  const percent = continuePercent(card)
  const meta = continueMeta(card)
  const label = `${card.target.label} · ${card.shelf.title}`

  return (
    <button
      type="button"
      data-testid={`library-continue-${card.shelf.id}`}
      onClick={onOpen}
      aria-label={label}
      title={label}
      className="group w-[160px] shrink-0 cursor-pointer text-left"
    >
      <span className="relative block overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5 transition duration-200 group-hover:-translate-y-1 group-hover:shadow-lg group-hover:ring-accent/40 motion-reduce:group-hover:translate-y-0">
        <MangaCover
          src={card.shelf.thumbnailUrl}
          title={card.shelf.title}
          width={320}
          className="aspect-[2/3] w-full"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent"
        />
        {/* How far through the chapter, exactly as saved — a bar, never a guessed number. */}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[3px] bg-black/40"
        >
          <span className="block h-full bg-accent" style={{ width: `${percent}%` }} />
        </span>
        <span className="absolute inset-x-2 bottom-2 flex items-center gap-1 rounded-pill bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
          <ChevronRight className="size-3" aria-hidden="true" />
          <span className="truncate">{card.target.label}</span>
        </span>
      </span>
      <span className="mt-2.5 block">
        <span className="line-clamp-2 min-h-[38.5px] text-sm font-medium leading-snug text-text">
          {card.shelf.title}
        </span>
        <span className="mt-1 block truncate text-xs text-text-subtle tabular-nums">{meta}</span>
      </span>
    </button>
  )
}
