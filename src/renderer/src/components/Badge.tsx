/**
 * The one count/dot indicator (Stage 2, FR-NAV-05).
 *
 * Two shapes, because the sidebar has two widths: a pill with the number when there is room,
 * and a dot when there is not. Both are red by default — red means "something needs you", which
 * is a different message from a destructive action, so it gets its own `notify` token rather
 * than borrowing `danger`. Ordinary activity (an active download) keeps the accent tone.
 *
 * The number is never the only signal: every shape carries an accessible name, and callers put
 * the same sentence in the row's label, so colour is never the message.
 */

export type BadgeTone = 'notify' | 'accent'

export interface BadgeProps {
  /** How many things are waiting. Zero or negative renders nothing at all. */
  count?: number
  /**
   * `count` is the expanded form. `dot` is the collapsed rail, where a number would not fit;
   * the count lives in the tooltip instead.
   */
  variant?: 'count' | 'dot'
  /** Red for "needs the user" (updates); accent for activity (downloads). */
  tone?: BadgeTone
  /**
   * What the count counts, without the number: "extension update available" or
   * "extension updates available". The accessible name is `<count> <label>`.
   */
  label: string
  /**
   * Set when the text next to the badge already says the same thing. The dot then becomes
   * decoration instead of a second announcement.
   */
  decorative?: boolean
  testId?: string
  className?: string
}

const TONE_DOT: Record<BadgeTone, string> = {
  notify: 'bg-notify',
  accent: 'bg-accent'
}

const TONE_PILL: Record<BadgeTone, string> = {
  notify: 'bg-notify/20 text-notify',
  accent: 'bg-accent/20 text-accent'
}

export function Badge({
  count = 0,
  variant = 'count',
  tone = 'notify',
  label,
  decorative = false,
  testId,
  className = ''
}: BadgeProps) {
  if (!Number.isFinite(count) || count <= 0) return null

  const name = `${count} ${label}`

  if (variant === 'dot') {
    return (
      <span
        data-testid={testId}
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : name}
        aria-hidden={decorative ? 'true' : undefined}
        className={`inline-block size-2 shrink-0 rounded-pill ring-2 ring-surface ${TONE_DOT[tone]} ${className}`}
      />
    )
  }

  return (
    <span
      data-testid={testId}
      role="status"
      aria-label={name}
      className={`inline-flex shrink-0 items-center rounded-pill px-2 py-0.5 text-[0.6875rem] leading-none font-semibold ${TONE_PILL[tone]} ${className}`}
    >
      <span aria-hidden="true">{count}</span>
    </span>
  )
}
