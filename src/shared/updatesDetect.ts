/**
 * Stage 6 (FR-UPD-01/02/04): the update-check snapshot rule.
 *
 * A check compares each library title's unread count with the previous snapshot. Only positive
 * increases are "new chapters"; completed titles can be skipped. The pure helper makes the rule
 * testable in Node — the main-process scheduler owns the timer and the Windows notification.
 */

export interface UnreadSnapshot {
  /** mangaId -> unread chapter count at the last successful check. */
  readonly counts: ReadonlyMap<number, number>
  /** mangaId -> completed, for FR-UPD-02 (skip completed titles). */
  readonly completed?: ReadonlySet<number>
}

export interface NewChapterEvent {
  readonly mangaId: number
  readonly newChapters: number
}

/** Titles whose unread count rose since the last snapshot, with the delta. */
export function newChapterEvents(
  before: UnreadSnapshot,
  after: ReadonlyMap<number, number>,
  titles: ReadonlyMap<number, string>
): NewChapterEvent[] {
  const events: NewChapterEvent[] = []
  for (const [id, count] of after) {
    const previous = before.counts.get(id) ?? 0
    const delta = count - previous
    if (delta <= 0) continue
    if (before.completed?.has(id)) continue
    if (!titles.has(id)) continue
    events.push({ mangaId: id, newChapters: delta })
  }
  return events.sort((a, b) => b.newChapters - a.newChapters)
}

/** FR-UPD-04: "3 new chapters: Title". A single title is named; several become a count. */
export function updateNotificationCopy(
  events: readonly NewChapterEvent[],
  titles: ReadonlyMap<number, string>
): string | null {
  if (events.length === 0) return null
  const total = events.reduce((sum, event) => sum + event.newChapters, 0)
  if (events.length === 1) {
    const name = titles.get(events[0].mangaId) ?? 'a title'
    return `${total} new ${total === 1 ? 'chapter' : 'chapters'}: ${name}`
  }
  const name = titles.get(events[0].mangaId) ?? 'several titles'
  return `${total} new chapters: ${name} +${events.length - 1} more`
}

/** The next snapshot after a check: current counts, keeping completed flags from the old one. */
export function nextSnapshot(after: ReadonlyMap<number, number>, completed?: ReadonlySet<number>): UnreadSnapshot {
  return { counts: after, ...(completed ? { completed } : {}) }
}
