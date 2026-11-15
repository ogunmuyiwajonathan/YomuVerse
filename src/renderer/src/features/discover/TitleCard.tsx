import { Star } from 'lucide-react'

import type { DiscoverTitle } from '@shared/discover/types'

import { scoreOutOfTen, scoreOutOfTenLabel } from '@/lib/score'

import { GeneratedCover } from './GeneratedCover'

/**
 * One catalogue poster (FR-DSC-03). Shared by Discover's rows and the `See all` page so a title
 * looks the same wherever it is listed, and so the card's fixes land in one place.
 *
 * Hover (and keyboard focus) lifts the card and reveals the meta strip — the same affordance
 * everywhere, never a second, richer card on one screen only.
 */
export function TitleCard({
  title,
  onOpen,
  fill = false
}: {
  title: DiscoverTitle
  onOpen: (title: DiscoverTitle) => void
  /** Grids stretch each card; rails keep the fixed poster width. */
  fill?: boolean
}) {
  /** AniList's 0–100 score shown as `8.2`; a missing score shows no pill at all. */
  const cardScore = scoreOutOfTen(title.rating)

  return (
    <button
      type="button"
      onClick={() => onOpen(title)}
      data-testid="discover-card"
      className={`group relative shrink-0 cursor-pointer snap-start rounded-card text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg ${
        fill ? 'w-full' : 'w-[140px]'
      }`}
    >
      {/*
        The lift is a scale from the shared rail tunables (`RAIL_FEEL.hoverScale` / `hoverMs`, set as
        CSS variables on the rail): transform only, so no neighbouring card moves and nothing clips
        once the strip leaves room in its padding. Keyboard focus gets the same lift plus the ring.
      */}
      <div
        className="relative origin-bottom transition-transform ease-out group-hover:scale-[var(--rail-hover-scale,1.05)] group-focus-visible:scale-[var(--rail-hover-scale,1.05)] motion-reduce:transform-none"
        style={{ transitionDuration: 'var(--rail-hover-ms,200ms)' }}
      >
        <GeneratedCover
          cover={title.cover}
          url={title.coverUrl ?? null}
          className="aspect-[2/3] w-full"
        />
        {title.adult ? (
          <span
            data-testid="adult-badge"
            className="absolute top-2 left-2 rounded-pill bg-danger/90 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white"
          >
            18+
          </span>
        ) : null}
        {cardScore !== null ? (
          <span
            data-testid="discover-card-rating"
            title={scoreOutOfTenLabel(title.rating) ?? undefined}
            className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-pill bg-black/70 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white backdrop-blur"
          >
            <Star className="size-2.5 fill-current text-warning" aria-hidden="true" />
            {cardScore}
          </span>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex translate-y-1 flex-col gap-1 overflow-hidden rounded-b-card bg-bg/90 p-2 opacity-0 transition-[transform,opacity] group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:transition-none">
          <span className="rounded-pill bg-accent/20 py-1 text-center text-xs font-semibold text-accent">
            More info
          </span>
        </div>
      </div>
      <p className="mt-2 line-clamp-2 text-sm leading-snug font-medium">{title.title}</p>
      <p className="text-xs text-text-subtle">
        {title.format} · {title.status}
      </p>
    </button>
  )
}
