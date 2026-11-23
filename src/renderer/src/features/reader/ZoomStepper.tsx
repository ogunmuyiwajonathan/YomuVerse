import { MAX_ZOOM, MIN_ZOOM } from '@shared/reader/fit'

import { TOOL_STEPPER } from './toolbarClasses'

/** The disabled half of a boxed stepper; the resting recipe is `TOOL_STEPPER`. */
const STEPPER_OFF =
  'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-surface-raised/60 disabled:hover:text-text-muted disabled:active:scale-100'

/** The percentage is a button: clicking it resets, which is what its label promises. */
const READOUT =
  'flex h-7 w-14 cursor-pointer items-center justify-center rounded-md border border-border/60 font-mono text-xs tabular-nums text-text-muted transition-colors hover:bg-hover-tint hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

export interface ZoomStepperProps {
  readonly zoom: number
  readonly onZoomIn: () => void
  readonly onZoomOut: () => void
  readonly onReset: () => void
  /**
   * Base for the test ids (`<testId>`, `<testId>-group`, `<testId>-out`, `<testId>-in`). The bar
   * and the settings panel are on screen at the same time, so each mount needs its own.
   */
  readonly testId: string
}

/**
 * FR-RDR-04 / FR-RDR-53: the − percentage + stepper, in one place.
 *
 * It moves between the bar and the reader settings panel as the bar's right lane gives way, so it
 * has to be the same control in both: same labels, same range, same reset. The percentage is the
 * reset button, and the range comes from `fit.ts` rather than from the caller.
 */
export function ZoomStepper({ zoom, onZoomIn, onZoomOut, onReset, testId }: ZoomStepperProps) {
  return (
    <div
      className="app-no-drag flex items-center gap-1"
      role="group"
      aria-label="Zoom"
      data-testid={`${testId}-group`}
    >
      <button
        type="button"
        aria-label="Zoom out"
        data-testid={`${testId}-out`}
        onClick={onZoomOut}
        disabled={zoom <= MIN_ZOOM}
        className={`${TOOL_STEPPER} ${STEPPER_OFF}`}
      >
        −
      </button>
      <button
        type="button"
        data-testid={testId}
        title="Reset zoom to 100%"
        aria-label="Reset zoom to 100%"
        onClick={onReset}
        className={READOUT}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        aria-label="Zoom in"
        data-testid={`${testId}-in`}
        onClick={onZoomIn}
        disabled={zoom >= MAX_ZOOM}
        className={`${TOOL_STEPPER} ${STEPPER_OFF}`}
      >
        +
      </button>
    </div>
  )
}
