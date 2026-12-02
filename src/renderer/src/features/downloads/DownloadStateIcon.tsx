import { Check, Clock, Download as DownloadIcon, Pause, TriangleAlert } from 'lucide-react'

import type { DownloadChapterState } from '@shared/download'

/**
 * The state vocabulary for Downloads, in one place: a check for stored chapters, a clock for
 * queued ones, a warning for failures and a download arrow with the live percentage for work in
 * flight. Icons are decorative — the word beside them is the accessible label — and the colours
 * come from the same tokens as the rest of the app.
 */
const STATE_STYLE: Record<
  DownloadChapterState,
  { readonly label: string; readonly Icon: typeof Check | null; readonly className: string }
> = {
  downloaded: { label: 'Downloaded', Icon: Check, className: 'border-success/40 text-success' },
  queued: { label: 'Queued', Icon: Clock, className: 'border-border/70 text-text-muted' },
  paused: { label: 'Paused', Icon: Pause, className: 'border-border/70 text-text-muted' },
  downloading: {
    label: 'Downloading',
    Icon: DownloadIcon,
    className: 'border-accent/40 text-accent'
  },
  failed: { label: 'Failed', Icon: TriangleAlert, className: 'border-warning/50 text-warning' },
  available: { label: 'Available', Icon: null, className: 'border-border/70 text-text-muted' }
}

export function DownloadStateIcon({
  state,
  percent = null
}: {
  state: DownloadChapterState
  percent?: number | null
}) {
  const { label, Icon, className } = STATE_STYLE[state]
  const shown = state === 'downloading' && percent !== null ? `${percent}%` : label
  return (
    <span
      data-testid={`download-state-${state}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-pill border px-2 py-0.5 text-[11px] ${className}`}
    >
      {Icon ? <Icon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      {shown}
    </span>
  )
}

/** Compact card badges: an icon plus a count, using the same vocabulary as the chapter rows. */
export function DownloadStateCount({
  state,
  count
}: {
  state: 'downloaded' | 'queued' | 'downloading' | 'paused' | 'failed'
  count: number
}) {
  const { label, Icon, className } = STATE_STYLE[state]
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      {Icon ? <Icon aria-hidden="true" className="size-3 shrink-0" /> : null}
      {count} {label.toLowerCase().replace('downloaded', 'stored')}
    </span>
  )
}
