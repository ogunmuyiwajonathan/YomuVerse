import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Star, X } from 'lucide-react'

import { ORIGIN_LABELS, type DiscoverTitle, type SourceMatchResult } from '@shared/discover/types'
import {
  applyResult,
  checkOutcome,
  foundCandidates,
  startCheck,
  type CheckState
} from '@shared/discover/panel'

import { scoreOutOfTen } from '@/lib/score'

import { GeneratedCover } from './GeneratedCover'

/**
 * The v1 info panel (FR-DSC-16) and a design preview of the phase-2 "Where to read it" panel
 * (FR-DSC-19).
 *
 * The v1 panel is what ships: cover, title and alternate titles, AniList's score labelled
 * "via AniList", format / status / origin, genres, a synopsis with Read more, AniList's official
 * links, and **one** main button — "Find in my sources" — which opens Browse → Sources in Search
 * mode with the title prefilled (FR-DSC-17). It never claims to have searched the sources itself.
 *
 * The phase-2 block below it is deliberately labelled "Preview of a later version": it is design
 * only, driven by the same pure state machine the real panel will use, and it lives on the dev
 * route only (FR-DSC-12).
 */
export interface InfoPanelProps {
  title: DiscoverTitle
  /** `phase2` adds the later "Where to read it" preview under the v1 content. */
  mode?: 'v1' | 'phase2'
  onClose: () => void
  /** FR-DSC-17: open Sources with this title in the search box. The demo only announces it. */
  onFindInSources?: (title: DiscoverTitle) => void
  onAddSource?: () => void
}

export function InfoPanel({
  title,
  mode = 'v1',
  onClose,
  onFindInSources,
  onAddSource
}: InfoPanelProps) {
  const [expanded, setExpanded] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="discover-info-title"
        data-testid="discover-info-panel"
        className="card my-auto w-full max-w-2xl p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="discover-info-title" className="text-xl font-semibold">
            {title.title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="hit-target grid shrink-0 cursor-pointer place-items-center rounded-pill text-text-muted hover:bg-hover-tint hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>

        {title.altTitles.length > 0 ? (
          <p className="mt-1 text-xs text-text-subtle">Also known as {title.altTitles.join(' · ')}</p>
        ) : null}

        <div className="mt-4 flex gap-5">
          <GeneratedCover cover={title.cover} url={title.coverUrl ?? null} className="aspect-[2/3] w-32 shrink-0" />

          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {title.rating === null ? (
                <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                  No score on AniList
                </span>
              ) : (
                <span
                  data-testid="info-rating"
                  className="inline-flex items-center gap-1 rounded-pill bg-accent/15 px-2 py-1 font-semibold text-accent"
                >
                  <Star className="size-3" aria-hidden="true" />
                  {scoreOutOfTen(title.rating)}
                  <span className="font-normal text-text-muted">/ 10 via AniList</span>
                </span>
              )}
              <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                {title.format}
              </span>
              <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                {title.status}
              </span>
              <span className="rounded-pill border border-border px-2 py-1 text-text-muted">
                {ORIGIN_LABELS[title.origin]}
              </span>
              {title.adult ? (
                <span
                  data-testid="adult-badge"
                  className="rounded-pill bg-danger/15 px-2 py-1 font-semibold text-danger"
                >
                  18+
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {title.genres.map((genre) => (
                <span key={genre} className="rounded-pill bg-surface-raised px-2 py-1 text-text-muted">
                  {genre}
                </span>
              ))}
              {title.tags.map((tag) => (
                <span key={tag} className="rounded-pill px-2 py-1 text-text-subtle">
                  #{tag}
                </span>
              ))}
            </div>

            <p
              data-testid="info-synopsis"
              className={`text-sm leading-6 text-text-muted ${expanded ? '' : 'line-clamp-4'}`}
            >
              {title.synopsis}
            </p>
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              className="cursor-pointer text-xs font-semibold text-accent hover:underline"
            >
              {expanded ? 'Read less' : 'Read more'}
            </button>
          </div>
        </div>

        {title.links.length > 0 ? (
          <section className="mt-5 border-t border-border pt-4">
            <h3 className="text-xs font-semibold tracking-wide text-text-subtle uppercase">
              Official links
            </h3>
            <ul className="mt-2 space-y-1">
              {title.links.map((link) => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
                  >
                    {link.label}
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    <span className="text-xs font-normal text-text-subtle">(opens in your browser)</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="text-xs text-text-subtle">
            Ratings and links come from AniList. Some titles are licensed and absent from most
            sources.
          </p>
          <button
            type="button"
            data-testid="find-in-sources"
            onClick={() => onFindInSources?.(title)}
            className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
          >
            Find in my sources
          </button>
        </div>

        {mode === 'phase2' ? <WhereToReadPreview onAddSource={onAddSource} /> : null}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Phase-2 preview (design only — FR-DSC-19)
// ---------------------------------------------------------------------------

type PreviewScenario = 'checking' | 'found' | 'continue' | 'notfound' | 'more'

const PREVIEW_SCENARIOS: { id: PreviewScenario; label: string }[] = [
  { id: 'checking', label: 'Checking' },
  { id: 'found', label: 'Found (two sources)' },
  { id: 'continue', label: 'Found + Continue Ch 12' },
  { id: 'notfound', label: 'Not found' },
  { id: 'more', label: 'Add a source to check more' }
]

function found(sourceId: string, sourceName: string, progressChapter: number | null = null): SourceMatchResult {
  return {
    sourceId,
    sourceName,
    status: 'found',
    candidates: [
      {
        sourceId,
        sourceName,
        sourceMangaKey: `${sourceId}-key`,
        title: `Sample Title (${sourceName})`,
        chapterCount: 48,
        progressChapter
      }
    ]
  }
}

function missing(sourceId: string, sourceName: string): SourceMatchResult {
  return { sourceId, sourceName, status: 'not-found', candidates: [] }
}

/** The same pure machine the real panel will use, seeded with clearly fake sources. */
function previewState(scenario: PreviewScenario): CheckState {
  switch (scenario) {
    case 'checking':
      return applyResult(startCheck(['Source A', 'Source B']), found('Source A', 'Source A'))
    case 'found':
      return applyResult(
        applyResult(startCheck(['Source A', 'Source B']), found('Source A', 'Source A')),
        found('Source B', 'Source B')
      )
    case 'continue':
      return applyResult(
        applyResult(startCheck(['Source A', 'Source B']), missing('Source A', 'Source A')),
        found('Source B', 'Source B', 12)
      )
    case 'notfound':
      return applyResult(
        applyResult(startCheck(['Source A', 'Source B']), missing('Source A', 'Source A')),
        missing('Source B', 'Source B')
      )
    case 'more':
      return applyResult(
        applyResult(startCheck(['Source A', 'Source B']), found('Source A', 'Source A')),
        missing('Source B', 'Source B')
      )
  }
}

function WhereToReadPreview({ onAddSource }: { onAddSource?: () => void }) {
  const [scenario, setScenario] = useState<PreviewScenario>('checking')
  const state = previewState(scenario)
  const outcome = checkOutcome(state)
  const candidates = foundCandidates(state)

  return (
    <section
      data-testid="where-to-read-preview"
      className="mt-5 rounded-card border border-dashed border-accent/40 bg-accent/5 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Where to read it</h3>
        <span className="rounded-pill bg-accent/15 px-2 py-0.5 text-[0.625rem] font-semibold tracking-wide text-accent uppercase">
          Preview of a later version
        </span>
      </div>
      <p className="mt-1 text-xs text-text-subtle">
        Design only — it checks the sources you have installed, and cannot name extensions you have
        not installed.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {PREVIEW_SCENARIOS.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setScenario(option.id)}
            aria-pressed={scenario === option.id}
            className={`cursor-pointer rounded-pill border px-2.5 py-1 text-xs transition-colors ${
              scenario === option.id
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-border text-text-muted hover:border-accent hover:text-text'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-2" aria-live="polite">
        {outcome === 'checking' ? (
          <p className="text-sm text-text-muted">Checking your sources…</p>
        ) : null}

        {state.results.map((result) => (
          <div key={result.sourceId} className="rounded-card border border-border bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{result.sourceName}</span>
              <span className="text-xs text-text-subtle">
                {result.status === 'found'
                  ? 'Found'
                  : result.status === 'error'
                    ? 'Could not check'
                    : 'Not in this source'}
              </span>
            </div>
            {result.status === 'found'
              ? result.candidates.map((candidate) => (
                  <div
                    key={candidate.sourceMangaKey}
                    className="mt-2 flex flex-wrap items-center gap-2"
                  >
                    <button
                      type="button"
                      className="hit-target btn-primary cursor-pointer rounded-pill px-3 text-xs font-semibold"
                    >
                      Read on {candidate.sourceName}
                    </button>
                    {candidate.progressChapter !== null ? (
                      <button
                        type="button"
                        className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:border-accent hover:text-text"
                      >
                        Continue Ch {candidate.progressChapter}
                      </button>
                    ) : null}
                    <span className="rounded-pill bg-surface-raised px-2 py-0.5 text-[0.625rem] text-text-subtle">
                      In library
                    </span>
                  </div>
                ))
              : null}
          </div>
        ))}

        {outcome === 'not-found' ? (
          <p className="text-sm text-text-muted">
            None of your installed sources has this title yet. It may be licensed, or available in a
            source you have not installed.
          </p>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onAddSource}
          className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted hover:border-accent hover:text-text"
        >
          Add a source to check more
        </button>
        {candidates.length > 0 && scenario === 'more' ? (
          <span className="text-xs text-text-subtle">Still checking 1 source…</span>
        ) : null}
      </div>
    </section>
  )
}
