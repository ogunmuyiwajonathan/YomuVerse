import { ChevronDown } from 'lucide-react'
import type { RefObject } from 'react'

import type { FitMode } from '@shared/reader/fit'

import { FIT_OPTIONS, fitLabel } from './fitOptions'
import { TOOL_BUTTON, TOOL_IDLE, TOOL_SELECTED } from './toolbarClasses'

export interface ReaderFitMenuProps {
  readonly fit: FitMode
  readonly open: boolean
  readonly onToggle: () => void
  readonly onChange: (fit: FitMode) => void
  /** The reader closes the menu on any click outside this element. */
  readonly menuRef: RefObject<HTMLDivElement | null>
}

/**
 * FR-RDR-53: the bar's fit dropdown as its own component, because it now sits inside the lane
 * that leaves the bar when it is cramped (`FIT_ZOOM_LANE_CLASS`). The markup and the menu
 * behaviour are unchanged; the same three choices also live in the settings panel.
 */
export function ReaderFitMenu({ fit, open, onToggle, onChange, menuRef }: ReaderFitMenuProps) {
  return (
    <div ref={menuRef} className="app-no-drag relative" role="group" aria-label="Fit mode">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Page fit: ${fitLabel(fit)}`}
        title="Page fit"
        data-testid="reader-fit-button"
        onClick={onToggle}
        className={`${TOOL_BUTTON} flex items-center gap-1 px-2.5 py-1 text-xs ${
          open ? TOOL_SELECTED : TOOL_IDLE
        }`}
      >
        <span>{fitLabel(fit)}</span>
        <ChevronDown className="size-3" aria-hidden="true" />
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="Page fit"
          data-testid="reader-fit-menu"
          className="absolute right-0 top-9 z-30 w-60 rounded-card border border-border bg-surface-raised p-1 shadow-lg"
        >
          {FIT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={fit === option.value}
              title={option.title}
              data-testid={`reader-fit-${option.value}`}
              onClick={() => onChange(option.value)}
              className={`flex w-full flex-col items-start gap-0.5 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-hover-tint ${
                fit === option.value ? 'bg-active-tint text-text' : 'text-text-muted'
              }`}
            >
              <span className="text-xs font-medium">{option.label}</span>
              <span className="text-[11px] text-text-subtle">{option.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
