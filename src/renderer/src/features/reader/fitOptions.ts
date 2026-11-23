import type { FitMode } from '@shared/reader/fit'

/**
 * FR-RDR-04: the three fits, phrased by what they do to the page, not by a number. They live
 * outside the menu component so the menu file exports only React (fast refresh) and so the
 * settings panel can read the same labels.
 */
export const FIT_OPTIONS: ReadonlyArray<{
  readonly value: FitMode
  readonly label: string
  readonly title: string
  readonly hint: string
}> = [
  {
    value: 'width',
    label: 'Width',
    title: 'Fit width (Ctrl+0)',
    hint: 'Fills the window left to right'
  },
  { value: 'height', label: 'Height', title: 'Fit height', hint: 'The whole page height at once' },
  {
    value: 'original',
    label: '1:1',
    title: 'Original size',
    hint: 'One image pixel per screen pixel'
  }
]

/** The label the bar shows for the current fit (`Width`, `Height`, `1:1`). */
export function fitLabel(fit: FitMode): string {
  return FIT_OPTIONS.find((option) => option.value === fit)?.label ?? '1:1'
}
