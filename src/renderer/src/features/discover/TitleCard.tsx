import { Info, Star } from 'lucide-react'

import type { DiscoverTitle } from '@shared/discover/types'

import { scoreOutOfTen, scoreOutOfTenLabel } from '@/lib/score'

import { GeneratedCover } from './GeneratedCover'

/**
 * The poster's own geometry, shared with the loading skeleton so a row is exactly as tall before
 * the data arrives as after it: a 140 px card, art at 210 px (`aspect-[2/3]`), then a two-line
 * title (`text-sm leading-snug`, 19.25 px a line under an 8 px margin) and one `text-xs` line
 * (16 px) — 272.5 px of card, which the skeleton reproduces line for line.
 */
export const TITLE_CARD_WIDTH_PX = 140
export const TITLE_CARD_ART_PX = 210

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
        The hover grows the *art* inside the poster's own rounded box, never the card: the rail
        clips its vertical overflow (`overflow-x: auto` forces `overflow-y: auto`), so a card that
        scaled outward lost its top edge and its rating pill. Scaling inside the box also leaves
        the title sizes identical across the row, which is what a deck of covers should do.
        The amount and the duration are the shared rail tunables (`RAIL_FEEL.hoverScale` /
        `hoverMs`, published as CSS variables on the rail). Keyboard focus gets the same zoom.
      */}
      <div className="relative overflow-hidden rounded-card ring-1 ring-transparent transition-[box-shadow,ring-color] group-hover:ring-accent/50 group-focus-visible:ring-2 group-focus-visible:ring-accent">
        <div
          className="origin-bottom transition-transform ease-out group-hover:scale-[var(--rail-hover-scale,1.05)] group-focus-visible:scale-[var(--rail-hover-scale,1.05)] motion-reduce:transform-none"
          style={{ transitionDuration: 'var(--rail-hover-ms,200ms)' }}
        >
          <GeneratedCover
            cover={title.cover}
            url={title.coverUrl ?? null}
            className="aspect-[2/3] w-full"
          />
        </div>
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
        {/*
          A scrim, not a pasted band: the old `bg-bg/90` bar read as a washed-out strip across the
          art. This fades from the poster's own shadow into nothing, so the cover stays a cover and
          the label is legible on any artwork.
        */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2 pt-8 pb-2 text-[0.6875rem] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
          style={{ transitionDuration: 'var(--rail-hover-ms,200ms)' }}
        >
          <Info className="size-3" aria-hidden="true" />
          More info
        </div>
      </div>
      {/*
        Two title lines are reserved whether the title needs them or not: a row of posters with
        different text lengths would otherwise be a row of different heights, and the row below
        would jump by a line when the covers arrive.
      */}
      <p className="mt-2 line-clamp-2 min-h-[38.5px] text-sm leading-snug font-medium">
        {title.title}
      </p>
      <p className="text-xs text-text-subtle">
        {title.format} · {title.status}
      </p>
    </button>
  )
}
