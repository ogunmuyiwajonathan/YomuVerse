import { ArrowLeft, ChevronDown, Maximize2, Minimize2 } from 'lucide-react'
import { useRef, type ReactNode } from 'react'

import { RailTooltip } from '@/components/RailTooltip'
import { LEFT_CLUSTER_MAX_WIDTH, titleBudgetStyle } from '@shared/reader/topBar'

import {
  CHIP_TEXT_CLASS,
  SUBTITLE_CLASS,
  TOOL_ICON_BUTTON,
  fullscreenLabelClasses
} from './toolbarClasses'

export interface ReaderBarLeftProps {
  readonly title: string
  readonly subtitle: string | null
  /** The chapter dropdown, owned by the reader and only rendered while it is open. */
  readonly chapterMenu: ReactNode
  readonly chapterMenuOpen: boolean
  readonly chapterMenuDisabled: boolean
  readonly onToggleChapterMenu: () => void
  readonly onBack: () => void
  readonly incognito: boolean
  readonly fullscreen: boolean
  readonly onToggleFullscreen: () => void
  /** FR-RDR-37: auto-hide has no fullscreen button or F key — the bar manages its own visibility. */
  readonly hideFullscreen: boolean
}

/**
 * FR-RDR-53: the bar's left cluster, and the first lane to give way.
 *
 * The right lane (fit + zoom) has its own independent threshold on the header; this cluster does
 * not wait for it. The cluster is a size container, so every collapse decision below is a query
 * against the space that is actually available — not the window width, not a JS measurement. It is
 * capped just short of the bar's centre (the page group is pinned there, D-56) and the title keeps
 * a `ch` floor, which is what forces each next step to happen in order:
 *
 * 1. the title truncates from `TITLE_MAX_CH` down to `TITLE_MIN_CH`;
 * 2. the Full screen button drops to the `F` key hint;
 * 3. the Incognito chip keeps its dot and loses its word;
 * 4. the chapter line hides (its text stays in the title's tooltip).
 */
export function ReaderBarLeft({
  title,
  subtitle,
  chapterMenu,
  chapterMenuOpen,
  chapterMenuDisabled,
  onToggleChapterMenu,
  onBack,
  incognito,
  fullscreen,
  onToggleFullscreen,
  hideFullscreen
}: ReaderBarLeftProps) {
  const titleRef = useRef<HTMLParagraphElement>(null)
  const chipRef = useRef<HTMLSpanElement>(null)
  const labels = fullscreenLabelClasses(incognito)

  return (
    <div
      data-testid="reader-left-cluster"
      data-incognito={incognito ? 'on' : 'off'}
      className="@container flex min-w-0 flex-1 items-center gap-3"
      style={{ maxWidth: LEFT_CLUSTER_MAX_WIDTH }}
    >
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to manga details"
        title="Back to manga details"
        data-tour="reader-back-title"
        className={`app-no-drag ${TOOL_ICON_BUTTON}`}
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </button>

      <div className="relative min-w-0" style={titleBudgetStyle()}>
        <p
          ref={titleRef}
          data-testid="reader-title"
          aria-label={title}
          className="min-w-0 truncate text-sm font-semibold text-text"
        >
          {title}
        </p>
        <RailTooltip triggerRef={titleRef} label={title} detail={subtitle ?? undefined} />
        {subtitle !== null && (
          <button
            type="button"
            data-testid="reader-chapter-menu-button"
            aria-haspopup="menu"
            aria-expanded={chapterMenuOpen}
            aria-label={`Chapters: ${subtitle}`}
            disabled={chapterMenuDisabled}
            onClick={onToggleChapterMenu}
            className={`app-no-drag flex max-w-full cursor-pointer items-center gap-1 rounded text-xs text-text-subtle transition-colors hover:text-text disabled:cursor-default disabled:hover:text-text-subtle ${SUBTITLE_CLASS}`}
          >
            <span className="truncate">{subtitle}</span>
            {chapterMenuDisabled ? null : (
              <ChevronDown
                className={`size-3 shrink-0 transition-transform ${chapterMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            )}
          </button>
        )}
        {chapterMenu}
      </div>

      {incognito ? (
        <span
          ref={chipRef}
          data-testid="reader-incognito-pill"
          role="status"
          tabIndex={0}
          aria-label="Incognito: history is not saved"
          className="app-no-drag inline-flex shrink-0 items-center gap-1.5 rounded-pill border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-accent uppercase focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
          <span className={CHIP_TEXT_CLASS}>Incognito</span>
        </span>
      ) : null}
      {incognito ? (
        <RailTooltip
          triggerRef={chipRef}
          label="Incognito: history is not saved"
          detail="no progress, Recent entry or statistics"
        />
      ) : null}

      {/*
        The same action as `F` — real window fullscreen with the bar hidden. Between the full
        label and the key hint the container decides, so the words are the first thing the bar
        spends (FR-RDR-53) and the accessible name never changes.
      */}
      {!hideFullscreen ? (
        <button
          type="button"
          aria-pressed={fullscreen}
          aria-label={fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
        title={fullscreen ? 'Exit full screen (F)' : 'Full screen (F)'}
        data-testid="reader-fullscreen"
        onClick={onToggleFullscreen}
        className={`app-no-drag flex shrink-0 items-center gap-1 rounded-pill border px-2.5 py-1.5 text-xs font-medium transition duration-100 ease-out active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
          fullscreen
            ? 'border-transparent nav-active text-white hover:brightness-110'
            : 'border-border bg-surface-raised/70 text-text-muted shadow-sm hover:border-accent hover:bg-hover-tint hover:text-text'
        }`}
      >
        {fullscreen ? (
          <Minimize2 className="size-3.5" aria-hidden="true" />
        ) : (
          <Maximize2 className="size-3.5" aria-hidden="true" />
        )}
        <span aria-hidden="true" className={labels.full}>
          {fullscreen ? 'Exit full screen' : 'Full screen'}
        </span>
        <span aria-hidden="true" className={`${labels.compact} font-mono`}>
          F
        </span>
      </button>
      ) : null}
    </div>
  )
}
